import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "./supabase";

export type ActivityKind =
  | "Care session"
  | "Expense"
  | "Mileage"
  | "Contribution"
  | "Help request";

export type TimelineItem = {
  id: string;
  kind: ActivityKind;
  title: string;
  detail: string;
  time: string;
  amount?: number;
  durationMinutes?: number;
  miles?: number;
  odometerStart?: number;
  odometerEnd?: number;
  recordDate?: string;
  startedAt?: string;
  endedAt?: string;
  requestedFor?: string;
  notes?: string;
  category?: string;
  receiptAttached?: boolean;
  expenseStatus?: "unreimbursed" | "partially_reimbursed" | "settled";
  reimbursedAmount?: number;
  source?: "manual" | "timer" | "voice";
  person?: string;
  createdBy?: string;
  receiptPath?: string;
  status?: "complete" | "open" | "pending";
};

export type Member = {
  id: string;
  name: string;
  initials: string;
  role: "Owner" | "Contributor" | "Viewer";
  contributed: number;
  color: string;
};

export type Workspace = {
  circleId: string;
  circleName: string;
  recipientId: string | null;
  recipientName: string;
  profileName: string;
  currentRole: Member["role"];
  timeline: TimelineItem[];
  members: Member[];
};

type CircleRow = {
  id: string;
  name: string;
  owner_id: string;
};

type RecipientRow = {
  id: string;
  display_name: string;
};

type MemberRow = {
  user_id: string;
  role: "owner" | "contributor" | "viewer";
  profiles: { full_name: string } | Array<{ full_name: string }> | null;
};

type ActivityRow = {
  id: string;
  activity_type: string;
  duration_minutes: number | null;
  miles: number | string | null;
  odometer_start: number | string | null;
  odometer_end: number | string | null;
  source: string;
  notes: string | null;
  created_by: string;
  started_at: string;
  ended_at: string | null;
  created_at: string;
};

type ExpenseRow = {
  id: string;
  merchant: string;
  amount: number | string;
  category: string;
  receipt_path: string | null;
  status: "unreimbursed" | "partially_reimbursed" | "settled";
  reimbursed_amount: number | string;
  created_by: string;
  paid_by: string | null;
  notes: string | null;
  expense_date: string;
  created_at: string;
};

type ContributionRow = {
  id: string;
  amount: number | string;
  note: string | null;
  contributor_id: string | null;
  recorded_by: string;
  contribution_date: string;
  created_at: string;
};

type HelpRequestRow = {
  id: string;
  task: string;
  requested_for: string | null;
  details: string | null;
  created_by: string;
  status: "open" | "accepted" | "completed" | "cancelled";
  created_at: string;
};

const memberColors = ["sage", "clay", "blue", "gold"];

function initials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "FM"
  );
}

function displayTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Recently";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function profileFromJoin(
  value: MemberRow["profiles"],
  fallback: string,
) {
  if (Array.isArray(value)) return value[0]?.full_name || fallback;
  return value?.full_name || fallback;
}

function requireClient(): SupabaseClient {
  const client = getSupabaseBrowserClient();
  if (!client) throw new Error("The TendTally beta database is not configured.");
  return client;
}

async function firstCircle(client: SupabaseClient) {
  const { data, error } = await client
    .from("care_circles")
    .select("id,name,owner_id")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data as CircleRow | null;
}

export async function loadWorkspace(session: Session): Promise<Workspace | null> {
  const client = requireClient();
  const circle = await firstCircle(client);
  if (!circle) return null;
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const monthStartIso = monthStart.toISOString();
  const nextMonthIso = nextMonth.toISOString();
  const monthStartDate = monthStartIso.slice(0, 10);
  const nextMonthDate = nextMonthIso.slice(0, 10);

  const [
    profileResult,
    recipientResult,
    membersResult,
    activitiesResult,
    expensesResult,
    contributionsResult,
    helpResult,
  ] = await Promise.all([
    client
      .from("profiles")
      .select("full_name")
      .eq("id", session.user.id)
      .maybeSingle(),
    client
      .from("care_recipients")
      .select("id,display_name")
      .eq("circle_id", circle.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
    client
      .from("circle_members")
      .select("user_id,role,profiles!circle_members_user_id_fkey(full_name)")
      .eq("circle_id", circle.id)
      .order("joined_at", { ascending: true }),
    client
      .from("activities")
      .select(
        "id,activity_type,duration_minutes,miles,odometer_start,odometer_end,source,created_by,started_at,ended_at,notes,created_at",
      )
      .eq("circle_id", circle.id)
      .gte("started_at", monthStartIso)
      .lt("started_at", nextMonthIso)
      .order("started_at", { ascending: false })
      .limit(250),
    client
      .from("expenses")
      .select(
        "id,merchant,amount,category,receipt_path,status,reimbursed_amount,created_by,paid_by,expense_date,notes,created_at",
      )
      .eq("circle_id", circle.id)
      .gte("expense_date", monthStartDate)
      .lt("expense_date", nextMonthDate)
      .order("expense_date", { ascending: false })
      .limit(250),
    client
      .from("contributions")
      .select(
        "id,amount,note,contributor_id,recorded_by,contribution_date,created_at",
      )
      .eq("circle_id", circle.id)
      .gte("contribution_date", monthStartDate)
      .lt("contribution_date", nextMonthDate)
      .order("contribution_date", { ascending: false })
      .limit(250),
    client
      .from("help_requests")
      .select("id,task,requested_for,created_by,status,details,created_at")
      .eq("circle_id", circle.id)
      .gte("created_at", monthStartIso)
      .lt("created_at", nextMonthIso)
      .order("created_at", { ascending: false })
      .limit(250),
  ]);

  const firstError = [
    profileResult.error,
    recipientResult.error,
    membersResult.error,
    activitiesResult.error,
    expensesResult.error,
    contributionsResult.error,
    helpResult.error,
  ].find(Boolean);
  if (firstError) throw firstError;

  const recipient = recipientResult.data as RecipientRow | null;
  const memberRows = (membersResult.data ?? []) as MemberRow[];
  const activityRows = (activitiesResult.data ?? []) as ActivityRow[];
  const expenseRows = (expensesResult.data ?? []) as ExpenseRow[];
  const contributionRows = (contributionsResult.data ?? []) as ContributionRow[];
  const helpRows = (helpResult.data ?? []) as HelpRequestRow[];

  const names = new Map<string, string>();
  memberRows.forEach((member, index) => {
    names.set(
      member.user_id,
      profileFromJoin(member.profiles, `Family member ${index + 1}`),
    );
  });
  const currentProfile =
    (profileResult.data as { full_name?: string } | null)?.full_name ||
    session.user.email?.split("@")[0] ||
    "Caregiver";
  names.set(session.user.id, currentProfile);

  const paidTotals = new Map<string, number>();
  expenseRows.forEach((expense) => {
    const payer = expense.paid_by ?? expense.created_by;
    paidTotals.set(payer, (paidTotals.get(payer) ?? 0) + Number(expense.amount));
  });
  contributionRows.forEach((contribution) => {
    if (!contribution.contributor_id) return;
    paidTotals.set(
      contribution.contributor_id,
      (paidTotals.get(contribution.contributor_id) ?? 0) +
        Number(contribution.amount),
    );
  });

  const members: Member[] = memberRows.map((member, index) => {
    const name = names.get(member.user_id) ?? "Family member";
    const role =
      member.role === "owner"
        ? "Owner"
        : member.role === "contributor"
          ? "Contributor"
          : "Viewer";
    return {
      id: member.user_id,
      name,
      initials: initials(name),
      role,
      contributed: paidTotals.get(member.user_id) ?? 0,
      color: memberColors[index % memberColors.length],
    };
  });

  const timeline: Array<TimelineItem & { sortDate: string }> = [
    ...activityRows.map((activity) => {
      const isMileage =
        Number(activity.miles ?? 0) > 0 && !activity.duration_minutes;
      const duration = activity.duration_minutes ?? undefined;
      const miles = activity.miles === null ? undefined : Number(activity.miles);
      const odometerStart =
        activity.odometer_start === null
          ? undefined
          : Number(activity.odometer_start);
      const odometerEnd =
        activity.odometer_end === null
          ? undefined
          : Number(activity.odometer_end);
      const details = [
        duration ? `${duration} minutes` : "",
        miles ? `${miles.toFixed(1)} miles` : "",
        odometerStart !== undefined && odometerEnd !== undefined
          ? `Odometer ${odometerStart.toFixed(1)}–${odometerEnd.toFixed(1)}`
          : "",
        activity.source === "voice" ? "AI-assisted entry" : "",
      ].filter(Boolean);
      return {
        id: activity.id,
        kind: isMileage ? ("Mileage" as const) : ("Care session" as const),
        title: activity.activity_type,
        detail: details.join(" · ") || "Care record",
        time: displayTime(activity.started_at),
        durationMinutes: duration,
        miles,
        odometerStart,
        odometerEnd,
        recordDate: activity.started_at.slice(0, 10),
        startedAt: activity.started_at,
        endedAt: activity.ended_at ?? undefined,
        source:
          activity.source === "voice"
            ? ("voice" as const)
            : activity.source === "timer"
              ? ("timer" as const)
              : ("manual" as const),
        person: names.get(activity.created_by) ?? "Family member",
        notes: activity.notes ?? undefined,
        createdBy: activity.created_by,
        status: "complete" as const,
        sortDate: activity.started_at,
      };
    }),
    ...expenseRows.map((expense) => ({
      id: expense.id,
      kind: "Expense" as const,
      title: expense.merchant,
      detail: `${expense.category}${expense.receipt_path ? " · Receipt attached" : ""}`,
      time: displayTime(expense.created_at),
      amount: Number(expense.amount),
      recordDate: expense.expense_date,
      category: expense.category,
      receiptAttached: Boolean(expense.receipt_path),
      receiptPath: expense.receipt_path ?? undefined,
      expenseStatus: expense.status,
      reimbursedAmount: Number(expense.reimbursed_amount),
      notes: expense.notes ?? undefined,
      person: names.get(expense.paid_by ?? expense.created_by) ?? "Family member",
      createdBy: expense.created_by,
      status: "complete" as const,
      sortDate: expense.created_at,
    })),
    ...contributionRows.map((contribution) => ({
      id: contribution.id,
      kind: "Contribution" as const,
      title: `${names.get(contribution.contributor_id ?? "") ?? "Family member"} contributed`,
      detail: contribution.note || "Family contribution",
      notes: contribution.note ?? undefined,
      time: displayTime(contribution.created_at),
      amount: Number(contribution.amount),
      recordDate: contribution.contribution_date,
      person: names.get(contribution.contributor_id ?? "") ?? "Family member",
      createdBy: contribution.recorded_by,
      status: "complete" as const,
      sortDate: contribution.created_at,
    })),
    ...helpRows.map((request) => ({
      id: request.id,
      kind: "Help request" as const,
      title: request.task,
      detail: request.requested_for
        ? `Requested for ${displayTime(request.requested_for)}`
        : "Shared with the family",
      time: displayTime(request.created_at),
      recordDate: (request.requested_for ?? request.created_at).slice(0, 10),
      requestedFor: request.requested_for ?? undefined,
      notes: request.details ?? undefined,
      person: names.get(request.created_by) ?? "Family member",
      createdBy: request.created_by,
      status:
        request.status === "open" || request.status === "accepted"
          ? ("open" as const)
          : ("complete" as const),
      sortDate: request.created_at,
    })),
  ];

  timeline.sort(
    (left, right) =>
      new Date(right.sortDate).getTime() - new Date(left.sortDate).getTime(),
  );

  return {
    circleId: circle.id,
    circleName: circle.name,
    recipientId: recipient?.id ?? null,
    recipientName: recipient?.display_name ?? "Care recipient",
    profileName: currentProfile,
    currentRole:
      members.find((member) => member.id === session.user.id)?.role ??
      "Viewer",
    timeline: timeline.map(({ sortDate, ...item }) => {
      void sortDate;
      return item;
    }),
    members,
  };
}

export async function createWorkspace(
  session: Session,
  values: {
    circleName: string;
    recipientName: string;
    relationship: string;
  },
) {
  const client = requireClient();
  const { data: circle, error: circleError } = await client
    .from("care_circles")
    .insert({
      name: values.circleName.trim(),
      owner_id: session.user.id,
    })
    .select("id")
    .single();
  if (circleError) throw circleError;

  const { error: recipientError } = await client.from("care_recipients").insert({
    circle_id: circle.id,
    display_name: values.recipientName.trim(),
    relationship: values.relationship.trim() || null,
    created_by: session.user.id,
  });
  if (recipientError) throw recipientError;
  return circle.id as string;
}

export async function acceptInvitation(inviteToken: string) {
  const client = requireClient();
  const { data, error } = await client.rpc("accept_circle_invitation", {
    invite_token: inviteToken,
  });
  if (error) throw error;
  return data as string;
}

function base64Url(bytes: Uint8Array) {
  let binary = "";
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

export async function createInvitation(
  session: Session,
  circleId: string,
  email: string,
  role: "contributor" | "viewer",
) {
  const client = requireClient();
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = base64Url(bytes);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  const tokenHash = Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const { error } = await client.from("circle_invitations").insert({
    circle_id: circleId,
    email: email.trim().toLowerCase(),
    role,
    invited_by: session.user.id,
    token_hash: tokenHash,
    expires_at: expiresAt.toISOString(),
  });
  if (error) throw error;

  return `${window.location.origin}/?invite=${encodeURIComponent(token)}`;
}

export async function exportWorkspaceData(
  session: Session,
  circleId: string,
) {
  const client = requireClient();
  const [
    profile,
    circle,
    members,
    recipients,
    activities,
    expenses,
    contributions,
    helpRequests,
    invitations,
  ] = await Promise.all([
    client.from("profiles").select("full_name,created_at,updated_at").eq("id", session.user.id).maybeSingle(),
    client.from("care_circles").select("id,name,owner_id,created_at,updated_at").eq("id", circleId).maybeSingle(),
    client.from("circle_members").select("user_id,role,joined_at").eq("circle_id", circleId),
    client.from("care_recipients").select("id,display_name,relationship,created_by,created_at,updated_at").eq("circle_id", circleId),
    client.from("activities").select("id,recipient_id,created_by,activity_type,started_at,ended_at,duration_minutes,miles,odometer_start,odometer_end,notes,source,created_at,updated_at").eq("circle_id", circleId),
    client.from("expenses").select("id,recipient_id,created_by,expense_date,merchant,amount,category,paid_by,receipt_path,notes,status,reimbursed_amount,created_at,updated_at").eq("circle_id", circleId),
    client.from("contributions").select("id,contributor_id,recorded_by,amount,contribution_date,note,created_at").eq("circle_id", circleId),
    client.from("help_requests").select("id,created_by,task,requested_for,details,status,accepted_by,created_at,updated_at").eq("circle_id", circleId),
    client.from("circle_invitations").select("id,email,role,expires_at,accepted_at,created_at").eq("circle_id", circleId),
  ]);

  const results = [
    profile,
    circle,
    members,
    recipients,
    activities,
    expenses,
    contributions,
    helpRequests,
    invitations,
  ];
  const firstError = results.map((result) => result.error).find(Boolean);
  if (firstError) throw firstError;

  return {
    format: "TendTally care-circle export",
    version: 1,
    exportedAt: new Date().toISOString(),
    account: {
      id: session.user.id,
      email: session.user.email ?? null,
      profile: profile.data,
    },
    circle: circle.data,
    members: members.data ?? [],
    recipients: recipients.data ?? [],
    activities: activities.data ?? [],
    expenses: expenses.data ?? [],
    contributions: contributions.data ?? [],
    helpRequests: helpRequests.data ?? [],
    invitations: invitations.data ?? [],
    note:
      "Receipt images remain private files. Their storage paths are included with expense records; use TendTally to access the images while the account is active.",
  };
}

export async function deleteCurrentAccount() {
  const client = requireClient();
  const { error } = await client.functions.invoke("delete-account", {
    method: "POST",
  });
  if (error) throw error;
}
