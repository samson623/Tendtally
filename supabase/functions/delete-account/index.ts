import { createClient } from "npm:@supabase/supabase-js@2.110.9";

const defaultOrigins = [
  "https://tendtally-care-beta.samson623.chatgpt.site",
  "https://tendtally.com",
  "https://www.tendtally.com",
];

function allowedOrigins() {
  const configuredOrigins = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  return new Set([...defaultOrigins, ...configuredOrigins]);
}

function corsHeaders(request: Request) {
  const origin = request.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": allowedOrigins().has(origin)
      ? origin
      : defaultOrigins[0],
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

function json(request: Request, body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(request),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }
  if (request.method !== "POST") {
    return json(request, { error: "Method not allowed" }, 405);
  }
  const origin = request.headers.get("origin") ?? "";
  if (!allowedOrigins().has(origin)) {
    return json(request, { error: "Origin not allowed" }, 403);
  }

  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return json(request, { error: "Authentication required" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json(request, { error: "Account service is not configured" }, 503);
  }

  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await caller.auth.getUser();
  const user = userData.user;
  if (userError || !user) {
    return json(request, { error: "Your session is no longer valid" }, 401);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: ownedCircles, error: circlesError } = await admin
    .from("care_circles")
    .select("id")
    .eq("owner_id", user.id);
  if (circlesError) return json(request, { error: "Account cleanup failed" }, 500);

  const [{ data: authoredExpenses, error: authoredError }, ownedExpensesResult] =
    await Promise.all([
      admin
        .from("expenses")
        .select("receipt_path")
        .eq("created_by", user.id)
        .not("receipt_path", "is", null),
      ownedCircles?.length
        ? admin
            .from("expenses")
            .select("receipt_path")
            .in(
              "circle_id",
              ownedCircles.map((circle) => circle.id),
            )
            .not("receipt_path", "is", null)
        : Promise.resolve({ data: [], error: null }),
    ]);
  if (authoredError || ownedExpensesResult.error) {
    return json(request, { error: "Receipt cleanup failed" }, 500);
  }

  const receiptPaths = Array.from(
    new Set(
      [...(authoredExpenses ?? []), ...(ownedExpensesResult.data ?? [])]
        .map((expense) => expense.receipt_path)
        .filter((path): path is string => Boolean(path)),
    ),
  );

  // Include caller-owned orphan files, such as uploads whose record insert failed.
  let folderOffset = 0;
  while (true) {
    const { data: folders, error: folderError } = await admin.storage
      .from("receipts")
      .list(user.id, { limit: 100, offset: folderOffset });
    if (folderError) {
      return json(request, { error: "Receipt cleanup failed" }, 500);
    }
    for (const folder of folders ?? []) {
      let fileOffset = 0;
      while (true) {
        const folderPath = `${user.id}/${folder.name}`;
        const { data: files, error: fileError } = await admin.storage
          .from("receipts")
          .list(folderPath, { limit: 100, offset: fileOffset });
        if (fileError) {
          return json(request, { error: "Receipt cleanup failed" }, 500);
        }
        for (const file of files ?? []) {
          if (file.id) receiptPaths.push(`${folderPath}/${file.name}`);
        }
        if (!files || files.length < 100) break;
        fileOffset += files.length;
      }
    }
    if (!folders || folders.length < 100) break;
    folderOffset += folders.length;
  }

  const uniqueReceiptPaths = Array.from(new Set(receiptPaths));
  for (let index = 0; index < uniqueReceiptPaths.length; index += 100) {
    const { error } = await admin.storage
      .from("receipts")
      .remove(uniqueReceiptPaths.slice(index, index + 100));
    if (error) return json(request, { error: "Receipt cleanup failed" }, 500);
  }

  const { error: dataError } = await admin.rpc(
    "service_delete_account_data",
    { target_user_id: user.id },
  );
  if (dataError) return json(request, { error: "Account cleanup failed" }, 500);

  const { error: deleteUserError } = await admin.auth.admin.deleteUser(user.id);
  if (deleteUserError) {
    return json(request, { error: "Account deletion could not be completed" }, 500);
  }

  return json(request, { deleted: true }, 200);
});
