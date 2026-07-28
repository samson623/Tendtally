import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the TendTally account experience", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.match(
    response.headers.get("content-security-policy") ?? "",
    /frame-ancestors 'none'/,
  );

  const html = await response.text();
  assert.match(
    html,
    /<title>TendTally — Care work, clearly accounted for · TendTally<\/title>/i,
  );
  assert.match(
    html,
    /Everything you carry, in one trusted record\.|Checking your secure session/,
  );
  if (!html.includes("Checking your secure session")) {
    assert.match(html, /Explore the sample workspace/);
    assert.match(html, /Private by design\. No ads\. No medical advice\./);
  }
  assert.doesNotMatch(html, /Your site is taking shape|Building your site/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton/i);
});

test("ships the local OCR runtime and guarded database schema", async () => {
  const requiredAssets = [
    "../public/ocr/tesseract.esm.min.js",
    "../public/ocr/worker.min.js",
    "../public/ocr/lang/eng.traineddata.gz",
    "../public/ocr/core/tesseract-core-relaxedsimd-lstm.wasm.js",
  ];
  await Promise.all(
    requiredAssets.map((asset) => access(new URL(asset, import.meta.url))),
  );

  const [schema, client, app, accountFunction, dataLayer] = await Promise.all([
    readFile(new URL("../supabase/schema.sql", import.meta.url), "utf8"),
    readFile(new URL("../lib/supabase.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/tendtally-app.tsx", import.meta.url), "utf8"),
    readFile(
      new URL(
        "../supabase/functions/delete-account/index.ts",
        import.meta.url,
      ),
      "utf8",
    ),
    readFile(new URL("../lib/tendtally-data.ts", import.meta.url), "utf8"),
  ]);

  for (const table of [
    "profiles",
    "care_circles",
    "circle_members",
    "care_recipients",
    "activities",
    "expenses",
    "contributions",
    "help_requests",
    "circle_invitations",
  ]) {
    assert.match(
      schema,
      new RegExp(`alter table public\\.${table} enable row level security`, "i"),
    );
  }

  assert.match(schema, /public\.accept_circle_invitation/);
  assert.match(schema, /odometer_start numeric/);
  assert.match(schema, /reimbursed_amount numeric/);
  assert.match(schema, /expenses_reimbursement_valid/);
  assert.match(schema, /private\.user_is_circle_member/);
  assert.match(
    schema,
    /owner_id = \(select auth\.uid\(\)\)\s+or private\.is_circle_member\(id\)/i,
  );
  assert.match(
    schema,
    /to_jsonb\(new\) -> identity_column[\s\S]*to_jsonb\(old\) -> identity_column/i,
  );
  assert.doesNotMatch(
    schema,
    /tg_table_name = 'contributions' and new\.recorded_by/i,
  );
  assert.match(schema, /public\.service_delete_account_data/);
  assert.match(
    schema,
    /grant execute on function public\.service_delete_account_data\(uuid\) to service_role/i,
  );
  assert.match(
    schema,
    /revoke all on function public\.service_delete_account_data\(uuid\) from anon/i,
  );
  assert.match(schema, /activities_created_by_idx/);
  assert.match(schema, /expenses_paid_by_idx/);
  assert.match(schema, /revoke all on public\.care_circles from anon/i);
  assert.match(schema, /public = false/);
  assert.doesNotMatch(client, /service[_-]?role/i);
  assert.match(client, /sb_publishable_/);
  assert.doesNotMatch(dataLayer, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(app, /image\/jpeg/);
  assert.match(app, /10 \* 1024 \* 1024/);
  assert.match(app, /Save changes/);
  assert.match(app, /View private receipt/);
  assert.match(app, /id: item\.id,\s+circle_id: workspace\.circleId/g);
  assert.match(app, /receiptPath: savedExpense\.receiptPath/);
  assert.match(app, /alreadyPersisted: true, id: savedExpense\.id/);
  assert.match(app, /Delete my account/);
  assert.match(dataLayer, /exportWorkspaceData/);
  assert.match(accountFunction, /admin\.storage/);
  assert.match(accountFunction, /Origin not allowed/);
  assert.match(accountFunction, /folderOffset/);
  assert.match(accountFunction, /service_delete_account_data/);
  assert.match(accountFunction, /admin\.auth\.admin\.deleteUser/);
  assert.match(client, /isTrustedSupabaseUrl/);
  assert.match(app, /The receipt link could not be verified/);
});

test("receipt parser distinguishes TOTAL from SUBTOTAL", async () => {
  const { parseReceiptText } = await import("../lib/receipt-ai.ts");
  const receipt = parseReceiptText(`
    FRESH MARKET
    07/27/2026
    GROCERIES 78.95
    SUBTOTAL 81.44
    TAX 2.82
    TOTAL $84.26
  `);

  assert.equal(receipt.merchant, "FRESH MARKET");
  assert.equal(receipt.date, "07/27/2026");
  assert.equal(receipt.total, "84.26");
  assert.equal(receipt.category, "Groceries");
  assert.equal(receipt.confidence, 92);
});

test("receipt parser tolerates OCR spacing and rejects a garbage merchant", async () => {
  const { parseReceiptText } = await import("../lib/receipt-ai.ts");
  const receipt = parseReceiptText(`
    Es Foor He ERE ER RE 3
    07/28/2026
    CHICKEN BREAST 12. 48
    SUBTOTAL 32. 04
    TAX 2. 24
    TOTAI $34. 28
    VISA 34.28
  `);

  assert.equal(receipt.merchant, "");
  assert.equal(receipt.date, "07/28/2026");
  assert.equal(receipt.total, "34.28");
});

test("voice parser creates time, mileage, and expense records from one update", async () => {
  const { parseVoiceEntry } = await import("../lib/voice-ai.ts");
  const records = parseVoiceEntry(
    "I took Mom to the cardiologist today. We left at 9:30, got back at 12:15, drove 24 miles and I paid $18 for parking.",
    new Date("2026-07-27T12:00:00-05:00"),
  );

  assert.deepEqual(
    records.map((record) => record.kind),
    ["Care session", "Mileage", "Expense"],
  );
  assert.equal(records[0].title, "Appointment");
  assert.equal(records[0].durationMinutes, 165);
  assert.equal(
    new Date(records[0].endedAt).getTime() -
      new Date(records[0].startedAt).getTime(),
    165 * 60_000,
  );
  assert.equal(records[1].miles, 24);
  assert.equal(records[2].amount, 18);
  assert.equal(records[2].category, "Parking & tolls");
  assert.equal(records[2].recordDate, "2026-07-27");
});
