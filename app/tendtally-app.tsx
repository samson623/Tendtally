"use client";

import {
  ArrowRight,
  Bell,
  CalendarDays,
  Camera,
  CarFront,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  Download,
  Eye,
  EyeOff,
  FileImage,
  FileText,
  HandCoins,
  HeartHandshake,
  LayoutDashboard,
  LoaderCircle,
  Lock,
  Mail,
  Menu,
  Mic2,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Receipt,
  ScanLine,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  TriangleAlert,
  Upload,
  UserPlus,
  UsersRound,
  X,
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { extractReceipt, type ReceiptExtraction } from "@/lib/receipt-ai";
import { parseVoiceEntry } from "@/lib/voice-ai";
import {
  getSupabaseBrowserClient,
  isSupabaseConfigured,
  isTrustedSupabaseUrl,
} from "@/lib/supabase";
import {
  acceptInvitation,
  createInvitation,
  createWorkspace,
  deleteCurrentAccount,
  exportWorkspaceData,
  loadWorkspace,
  type ActivityKind,
  type Member,
  type TimelineItem,
  type Workspace,
} from "@/lib/tendtally-data";

type View = "home" | "activity" | "expenses" | "family" | "reports";
type Sheet =
  | "timer"
  | "expense"
  | "mileage"
  | "voice"
  | "help"
  | "invite"
  | "contribution"
  | "settings"
  | null;

const seededTimeline: TimelineItem[] = [
  {
    id: "a1",
    kind: "Expense",
    title: "Fresh Market",
    detail: "Groceries · Receipt attached",
    time: "Today, 11:42 AM",
    amount: 84.26,
    recordDate: "2026-07-27",
    category: "Groceries",
    receiptAttached: true,
    expenseStatus: "unreimbursed",
    reimbursedAmount: 0,
    person: "Angela",
    status: "complete",
  },
  {
    id: "a2",
    kind: "Care session",
    title: "Appointment & transportation",
    detail: "2 hr 15 min · Added by Angela",
    time: "Today, 10:30 AM",
    durationMinutes: 135,
    recordDate: "2026-07-27",
    startedAt: "2026-07-27T10:30:00-05:00",
    source: "timer",
    person: "Angela",
    status: "complete",
  },
  {
    id: "a3",
    kind: "Mileage",
    title: "Round trip to Lakeside Clinic",
    detail: "18.4 miles · Personal vehicle",
    time: "Today, 10:28 AM",
    miles: 18.4,
    odometerStart: 48211.3,
    odometerEnd: 48229.7,
    recordDate: "2026-07-27",
    source: "manual",
    person: "Angela",
    status: "complete",
  },
  {
    id: "a4",
    kind: "Contribution",
    title: "Marcus contributed",
    detail: "For July groceries",
    time: "Yesterday, 6:14 PM",
    amount: 75,
    recordDate: "2026-07-26",
    person: "Marcus",
    status: "complete",
  },
  {
    id: "a5",
    kind: "Help request",
    title: "Saturday afternoon coverage",
    detail: "Sent to Marcus and Nina",
    time: "Yesterday, 2:20 PM",
    person: "Angela",
    status: "open",
  },
];

const seededMembers: Member[] = [
  {
    id: "m1",
    name: "Angela",
    initials: "AR",
    role: "Owner",
    contributed: 486.72,
    color: "sage",
  },
  {
    id: "m2",
    name: "Marcus",
    initials: "MR",
    role: "Contributor",
    contributed: 150,
    color: "clay",
  },
  {
    id: "m3",
    name: "Nina",
    initials: "NC",
    role: "Viewer",
    contributed: 0,
    color: "blue",
  },
];

const navigation = [
  { id: "home" as const, label: "Overview", icon: LayoutDashboard },
  { id: "activity" as const, label: "Care log", icon: Clock3 },
  { id: "expenses" as const, label: "Expenses", icon: Receipt },
  { id: "family" as const, label: "Family", icon: UsersRound },
  { id: "reports" as const, label: "Reports", icon: FileText },
];

const quickActions = [
  {
    id: "timer" as const,
    label: "Start care",
    detail: "Track time as it happens",
    icon: Play,
  },
  {
    id: "expense" as const,
    label: "Scan receipt",
    detail: "Let AI fill in the details",
    icon: ScanLine,
  },
  {
    id: "voice" as const,
    label: "Speak update",
    detail: "Turn a sentence into a record",
    icon: Mic2,
  },
  {
    id: "mileage" as const,
    label: "Add mileage",
    detail: "Record a caregiving trip",
    icon: CarFront,
  },
];

const activityCategories = [
  "Transportation",
  "Appointment",
  "Personal care",
  "Meal preparation",
  "Shopping",
  "Medication pickup",
  "Home maintenance",
  "Administrative work",
  "Other care",
];

const expenseCategories = [
  "Groceries",
  "Transportation",
  "Parking & tolls",
  "Medication & equipment",
  "Personal care",
  "Paid respite care",
  "Home modification",
  "Household",
  "Utilities",
  "Meals",
  "Other",
];

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

const displayDate = new Date();
const currentMonthName = new Intl.DateTimeFormat("en-US", {
  month: "long",
}).format(displayDate);
const currentMonthYear = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
}).format(displayDate);
const currentDateLabel = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
}).format(displayDate);
const currentPeriodLabel = `${currentMonthName} 1–${displayDate.getDate()}`;
const reportFileStem = `tendtally-${currentMonthName.toLowerCase()}-${displayDate.getFullYear()}`;

function uid() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function formatDuration(totalMinutes: number) {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (!hours) return `${minutes} min`;
  if (!minutes) return `${hours} hr`;
  return `${hours} hr ${minutes} min`;
}

function itemIcon(kind: ActivityKind) {
  switch (kind) {
    case "Care session":
      return Clock3;
    case "Expense":
      return Receipt;
    case "Mileage":
      return CarFront;
    case "Contribution":
      return HandCoins;
    default:
      return HeartHandshake;
  }
}

function expenseStatusLabel(item: TimelineItem) {
  if (item.expenseStatus === "settled") return "Settled";
  if (item.expenseStatus === "partially_reimbursed") return "Partly reimbursed";
  return "Unreimbursed";
}

function remainingExpense(item: TimelineItem) {
  if (item.kind !== "Expense" || item.expenseStatus === "settled") return 0;
  return Math.max(
    (item.amount ?? 0) - (item.reimbursedAmount ?? 0),
    0,
  );
}

function unsettledTotal(timeline: TimelineItem[], isDemo: boolean) {
  const demoBaseUnsettled = isDemo ? 252.46 : 0;
  return (
    demoBaseUnsettled +
    timeline
      .filter((item) => item.kind === "Expense")
      .reduce((sum, item) => sum + remainingExpense(item), 0)
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand ${compact ? "brand--compact" : ""}`}>
      <span className="brand__mark" aria-hidden="true">
        <HeartHandshake size={compact ? 18 : 22} strokeWidth={2.2} />
      </span>
      <span className="brand__name">
        Tend<span>Tally</span>
      </span>
    </div>
  );
}

function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      {children}
      {hint ? <span className="field__hint">{hint}</span> : null}
    </label>
  );
}

function LegalDialog({
  kind,
  onClose,
}: {
  kind: "terms" | "privacy";
  onClose: () => void;
}) {
  const isPrivacy = kind === "privacy";
  const dialogRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusFrame = window.requestAnimationFrame(() => {
      dialogRef.current?.querySelector<HTMLElement>("button")?.focus();
    });
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(
          "button:not(:disabled), a[href]",
        ) ?? [],
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, [onClose]);

  return (
    <div
      className="legal-layer"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialogRef}
        className="legal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="legal-title"
      >
        <header>
          <div>
            <p className="eyebrow">TendTally beta</p>
            <h2 id="legal-title">{isPrivacy ? "Privacy Notice" : "Terms of Use"}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </header>
        {isPrivacy ? (
          <div className="legal-dialog__body">
            <p>
              TendTally stores account details and the family records you choose
              to add. Receipt text is read in your browser; confirmed receipts
              may be uploaded to private storage for your care circle.
            </p>
            <p>
              We do not sell personal information, show ads, or request medical
              diagnoses. Only signed-in members you invite can access a private
              circle. Beta records may be deleted at your request.
            </p>
            <p>
              This concise beta notice must be replaced with counsel-reviewed
              launch terms before commercial release.
            </p>
          </div>
        ) : (
          <div className="legal-dialog__body">
            <p>
              TendTally organizes family care records. It does not provide
              medical, legal, tax, employment, or financial advice, and it does
              not determine whether money is legally owed.
            </p>
            <p>
              You are responsible for accurate entries, appropriate invitations,
              and avoiding unnecessary sensitive information. Do not use the
              beta for emergencies or as the only copy of a critical record.
            </p>
            <p>
              Payments are disabled during beta. Access may change while the
              product is tested and improved.
            </p>
          </div>
        )}
        <button className="button button--primary button--full" onClick={onClose}>
          Done
        </button>
      </section>
    </div>
  );
}

function AuthScreen({
  onEnterDemo,
  onAuthenticated,
}: {
  onEnterDemo: () => void;
  onAuthenticated: (session: Session) => void;
}) {
  const configured = isSupabaseConfigured();
  const [mode, setMode] = useState<"signin" | "signup">("signup");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [legal, setLegal] = useState<"terms" | "privacy" | null>(null);

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    if (!configured) {
      setMessage(
        "Account services are waiting for the private beta database. You can explore the complete sample workspace now.",
      );
      return;
    }

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim().toLowerCase();
    const password = String(form.get("password") ?? "");
    const fullName = String(form.get("fullName") ?? "").trim();
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    setBusy(true);
    try {
      if (mode === "signup") {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName },
            emailRedirectTo: `${window.location.origin}/`,
          },
        });
        if (signUpError) throw signUpError;
        if (data.session) {
          onAuthenticated(data.session);
        } else {
          setMessage("Check your inbox to confirm your email, then sign in.");
          setMode("signin");
        }
      } else {
        const { data, error: signInError } =
          await supabase.auth.signInWithPassword({ email, password });
        if (signInError) throw signInError;
        if (data.session) onAuthenticated(data.session);
      }
    } catch (authError) {
      setError(
        authError instanceof Error
          ? authError.message
          : "We couldn’t complete that request.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword() {
    const emailInput = document.querySelector<HTMLInputElement>(
      'input[name="email"]',
    );
    const email = emailInput?.value.trim().toLowerCase();
    if (!email) {
      setError("Enter your email first, then choose reset password.");
      return;
    }
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setMessage("Password reset will activate with the private beta database.");
      return;
    }
    setBusy(true);
    const { error: resetError } =
      await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/`,
      });
    setBusy(false);
    if (resetError) setError(resetError.message);
    else setMessage("Check your inbox for a secure password-reset link.");
  }

  return (
    <main className="auth-shell">
      <section className="auth-story" aria-label="About TendTally">
        <div className="auth-story__inner">
          <Brand />
          <div className="auth-story__copy">
            <p className="eyebrow">Care work, clearly accounted for</p>
            <h1>Everything you carry, in one trusted record.</h1>
            <p>
              Track time, miles, receipts, and family contributions without
              adding another burden to your day.
            </p>
          </div>
          <div className="auth-story__proof">
            <div className="proof-line">
              <span>{currentMonthName} care record</span>
              <strong>72 hours</strong>
            </div>
            <div className="proof-line">
              <span>Personal spending</span>
              <strong>$486.72</strong>
            </div>
            <div className="proof-line">
              <span>Documented receipts</span>
              <strong>14</strong>
            </div>
            <div className="proof-note">
              <CheckCircle2 size={18} />
              <span>Ready to share with the family</span>
            </div>
          </div>
          <p className="auth-story__foot">
            Private by design. No ads. No medical advice.
          </p>
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-panel__mobile-brand">
          <Brand />
        </div>
        <div className="auth-card">
          <p className="eyebrow">{mode === "signup" ? "Create your circle" : "Welcome back"}</p>
          <h2>{mode === "signup" ? "Start a care record" : "Sign in to TendTally"}</h2>
          <p className="auth-card__intro">
            {mode === "signup"
              ? "Begin with one person you care for. Invite family when you’re ready."
              : "Your family ledger is private to the people you invite."}
          </p>

          <form onSubmit={handleAuth} className="auth-form">
            {mode === "signup" ? (
              <Field label="Your name">
                <div className="input-with-icon">
                  <UsersRound size={18} />
                  <input
                    name="fullName"
                    autoComplete="name"
                    placeholder="Angela Rivera"
                    required
                    minLength={2}
                    maxLength={80}
                  />
                </div>
              </Field>
            ) : null}
            <Field label="Email address">
              <div className="input-with-icon">
                <Mail size={18} />
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  required
                  maxLength={254}
                />
              </div>
            </Field>
            <Field
              label="Password"
              hint={mode === "signup" ? "Use at least 10 characters." : undefined}
            >
              <div className="input-with-icon">
                <Lock size={18} />
                <input
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  placeholder="Your password"
                  required
                  minLength={10}
                  maxLength={128}
                />
                <button
                  className="input-icon-button"
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </Field>

            {error ? <p className="form-message form-message--error">{error}</p> : null}
            {message ? <p className="form-message">{message}</p> : null}

            <button className="button button--primary button--full" disabled={busy}>
              {busy ? <LoaderCircle className="spin" size={18} /> : null}
              {mode === "signup" ? "Create account" : "Sign in"}
              {!busy ? <ArrowRight size={18} /> : null}
            </button>
          </form>

          {mode === "signin" ? (
            <button className="text-button" type="button" onClick={resetPassword}>
              Forgot your password?
            </button>
          ) : null}

          <div className="auth-switch">
            <span>{mode === "signup" ? "Already have an account?" : "New to TendTally?"}</span>
            <button
              type="button"
              onClick={() => {
                setMode(mode === "signup" ? "signin" : "signup");
                setError("");
                setMessage("");
              }}
            >
              {mode === "signup" ? "Sign in" : "Create account"}
            </button>
          </div>

          <div className="auth-divider">
            <span>or</span>
          </div>

          <button className="button button--quiet button--full" type="button" onClick={onEnterDemo}>
            Explore the sample workspace
            <ChevronRight size={18} />
          </button>

          <p className="legal-copy">
            By continuing, you agree to TendTally’s{" "}
            <button type="button" onClick={() => setLegal("terms")}>Terms</button>{" "}
            and{" "}
            <button type="button" onClick={() => setLegal("privacy")}>Privacy Notice</button>.
            TendTally organizes records and does not provide medical, legal, or
            tax advice.
          </p>
        </div>
      </section>
      {legal ? <LegalDialog kind={legal} onClose={() => setLegal(null)} /> : null}
    </main>
  );
}

function LoadingScreen({
  message = "Opening your private care circle…",
}: {
  message?: string;
}) {
  return (
    <main className="loading-screen" aria-live="polite" aria-busy="true">
      <Brand />
      <LoaderCircle className="spin" size={28} />
      <p>{message}</p>
    </main>
  );
}

function OnboardingScreen({
  session,
  onComplete,
  onSignOut,
}: {
  session: Session;
  onComplete: () => Promise<void>;
  onSignOut: () => Promise<void>;
}) {
  const defaultName =
    String(session.user.user_metadata?.full_name ?? "").trim() ||
    session.user.email?.split("@")[0] ||
    "Caregiver";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await createWorkspace(session, {
        circleName: String(data.get("circleName") ?? "").trim(),
        recipientName: String(data.get("recipientName") ?? "").trim(),
        relationship: String(data.get("relationship") ?? "").trim(),
      });
      await onComplete();
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : "We couldn’t create your care circle.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="onboarding-shell">
      <section className="onboarding-card">
        <Brand />
        <div>
          <p className="eyebrow">Welcome, {defaultName}</p>
          <h1>Name the care circle.</h1>
          <p>
            Start with the person you’re helping. You can invite family after
            the private record is ready.
          </p>
        </div>
        <form className="auth-form" onSubmit={submit}>
          <Field label="Care circle name">
            <input
              name="circleName"
              defaultValue="Our family care"
              minLength={1}
              maxLength={80}
              required
            />
          </Field>
          <Field label="Who are you caring for?">
            <input
              name="recipientName"
              placeholder="First name or nickname"
              minLength={1}
              maxLength={80}
              required
            />
          </Field>
          <Field label="Your relationship (optional)">
            <input
              name="relationship"
              placeholder="Parent, spouse, grandparent…"
              maxLength={80}
            />
          </Field>
          {error ? <p className="form-message form-message--error">{error}</p> : null}
          <button
            className="button button--primary button--full"
            type="submit"
            disabled={busy}
          >
            {busy ? (
              <LoaderCircle className="spin" size={18} />
            ) : (
              <ArrowRight size={18} />
            )}
            Create private care circle
          </button>
        </form>
        <button
          className="text-button"
          type="button"
          onClick={() => void onSignOut()}
        >
          Sign out
        </button>
      </section>
    </main>
  );
}

function PasswordRecoveryScreen({
  onComplete,
  onSignOut,
}: {
  onComplete: () => void;
  onSignOut: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = String(data.get("password") ?? "");
    const confirmation = String(data.get("confirmation") ?? "");
    if (password !== confirmation) {
      setError("The passwords do not match.");
      return;
    }
    const client = getSupabaseBrowserClient();
    if (!client) return;
    setBusy(true);
    setError("");
    const { error: updateError } = await client.auth.updateUser({ password });
    setBusy(false);
    if (updateError) setError(updateError.message);
    else onComplete();
  }

  return (
    <main className="onboarding-shell">
      <section className="onboarding-card">
        <Brand />
        <div>
          <p className="eyebrow">Secure account recovery</p>
          <h1>Choose a new password.</h1>
          <p>Use at least 10 characters and keep it unique to TendTally.</p>
        </div>
        <form className="auth-form" onSubmit={updatePassword}>
          <Field label="New password">
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={10}
              maxLength={128}
              required
            />
          </Field>
          <Field label="Confirm new password">
            <input
              name="confirmation"
              type="password"
              autoComplete="new-password"
              minLength={10}
              maxLength={128}
              required
            />
          </Field>
          {error ? <p className="form-message form-message--error">{error}</p> : null}
          <button className="button button--primary button--full" disabled={busy}>
            {busy ? <LoaderCircle className="spin" size={18} /> : <Lock size={18} />}
            Update password
          </button>
        </form>
        <button className="text-button" type="button" onClick={() => void onSignOut()}>
          Cancel and sign out
        </button>
      </section>
    </main>
  );
}

function AppSidebar({
  active,
  onNavigate,
  onClose,
  circleName,
  recipientName,
  onSettings,
}: {
  active: View;
  onNavigate: (view: View) => void;
  onClose?: () => void;
  circleName: string;
  recipientName: string;
  onSettings: () => void;
}) {
  return (
    <aside className="sidebar">
      <div className="sidebar__brand-row">
        <Brand compact />
        {onClose ? (
          <button className="icon-button sidebar__close" onClick={onClose} aria-label="Close menu">
            <X size={19} />
          </button>
        ) : null}
      </div>
      <div className="circle-picker">
        <span className="avatar avatar--sage">ER</span>
        <span>
          <small>Care circle</small>
          <strong>{circleName}</strong>
        </span>
        <small className="circle-picker__recipient">{recipientName}</small>
      </div>

      <nav className="sidebar__nav" aria-label="Primary navigation">
        {navigation.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className={active === id ? "nav-item nav-item--active" : "nav-item"}
            onClick={() => {
              onNavigate(id);
              onClose?.();
            }}
          >
            <Icon size={19} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar__bottom">
        <button className="nav-item" onClick={onSettings}>
          <Settings size={19} />
          <span>Settings</span>
        </button>
        <div className="privacy-note">
          <ShieldCheck size={17} />
          <span>
            <strong>Private family circle</strong>
            Only invited members can view it.
          </span>
        </div>
      </div>
    </aside>
  );
}

function AppHeader({
  isDemo,
  onMenu,
  onSignOut,
  circleName,
  profileName,
}: {
  isDemo: boolean;
  onMenu: () => void;
  onSignOut: () => void;
  circleName: string;
  profileName: string;
}) {
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const actionsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!profileOpen && !notificationsOpen) return;
    const dismiss = (event: Event) => {
      if (
        event.type === "keydown" &&
        (event as KeyboardEvent).key !== "Escape"
      ) {
        return;
      }
      if (
        event.type === "pointerdown" &&
        actionsRef.current?.contains(event.target as Node)
      ) {
        return;
      }
      setProfileOpen(false);
      setNotificationsOpen(false);
    };
    document.addEventListener("keydown", dismiss);
    document.addEventListener("pointerdown", dismiss);
    return () => {
      document.removeEventListener("keydown", dismiss);
      document.removeEventListener("pointerdown", dismiss);
    };
  }, [notificationsOpen, profileOpen]);
  const profileInitials =
    profileName
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "FM";
  return (
    <header className="app-header">
      <button className="icon-button app-header__menu" onClick={onMenu} aria-label="Open menu">
        <Menu size={21} />
      </button>
      <div className="app-header__context">
        <span className="mobile-context">{circleName}</span>
        {isDemo ? <span className="preview-badge">Sample workspace</span> : null}
      </div>
      <div className="app-header__actions" ref={actionsRef}>
        <div className="profile-menu">
          <button
            className="icon-button notification-button"
            aria-label="Notifications"
            aria-expanded={notificationsOpen}
            aria-haspopup="true"
            onClick={() => {
              setNotificationsOpen((value) => !value);
              setProfileOpen(false);
            }}
          >
            <Bell size={19} />
            <span aria-hidden="true" />
          </button>
          {notificationsOpen ? (
            <div className="profile-popover notification-popover">
              <p>
                <strong>Care circle updates</strong>
                <span>No urgent updates. Your records are current.</span>
              </p>
            </div>
          ) : null}
        </div>
        <div className="profile-menu">
          <button
            className="profile-button"
            onClick={() => {
              setProfileOpen((value) => !value);
              setNotificationsOpen(false);
            }}
            aria-expanded={profileOpen}
            aria-haspopup="menu"
          >
            <span className="avatar avatar--clay">{profileInitials}</span>
            <span className="profile-button__name">{profileName}</span>
            <ChevronDown size={15} />
          </button>
          {profileOpen ? (
            <div className="profile-popover">
              <p>
                <strong>{profileName}</strong>
                <span>{isDemo ? "Sample caregiver" : "Account owner"}</span>
              </p>
              <button onClick={onSignOut}>
                {isDemo ? "Exit preview" : "Sign out"}
                <ArrowRight size={16} />
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}

function Overview({
  timeline,
  members,
  onOpenSheet,
  onNavigate,
  onSelect,
  profileName,
  isDemo,
}: {
  timeline: TimelineItem[];
  members: Member[];
  onOpenSheet: (sheet: Sheet) => void;
  onNavigate: (view: View) => void;
  onSelect: (item: TimelineItem) => void;
  profileName: string;
  isDemo: boolean;
}) {
  const hours =
    (isDemo ? 72 - 135 / 60 : 0) +
    timeline.reduce((sum, item) => sum + (item.durationMinutes ?? 0), 0) / 60;
  const miles =
    (isDemo ? 314 - 18.4 : 0) +
    timeline.reduce((sum, item) => sum + (item.miles ?? 0), 0);
  const expenses =
    (isDemo ? 486.72 - 84.26 : 0) +
    timeline
      .filter((item) => item.kind === "Expense")
      .reduce((sum, item) => sum + (item.amount ?? 0), 0);
  return (
    <div className="page page--overview">
      <section className="welcome-row stagger-in">
        <div>
          <p className="eyebrow">{currentDateLabel}</p>
          <h1>Good afternoon, {profileName.split(/\s+/)[0]}.</h1>
          <p>Here’s what the family care record shows this month.</p>
        </div>
        <button className="button button--primary desktop-add" onClick={() => onOpenSheet("timer")}>
          <Plus size={18} />
          Add care
        </button>
      </section>

      <section className="month-totals stagger-in" aria-labelledby="month-summary">
        <div className="section-heading">
          <div>
            <p className="eyebrow">{currentPeriodLabel}</p>
            <h2 id="month-summary">This month</h2>
          </div>
          <button className="text-button" onClick={() => onNavigate("reports")}>
            View report <ArrowRight size={16} />
          </button>
        </div>
        <div className="metric-row">
          <div className="metric">
            <span className="metric__icon"><Clock3 size={19} /></span>
            <div>
              <strong>{hours.toFixed(1)}</strong>
              <span>care hours</span>
            </div>
          </div>
          <div className="metric">
            <span className="metric__icon"><CarFront size={19} /></span>
            <div>
              <strong>{miles.toFixed(1)}</strong>
              <span>care miles</span>
            </div>
          </div>
          <div className="metric">
            <span className="metric__icon"><CircleDollarSign size={19} /></span>
            <div>
              <strong>{currency.format(expenses)}</strong>
              <span>you spent</span>
            </div>
          </div>
          <div className="metric metric--accent">
            <span className="metric__icon"><HandCoins size={19} /></span>
            <div>
              <strong>{currency.format(unsettledTotal(timeline, isDemo))}</strong>
              <span>unreimbursed</span>
            </div>
          </div>
        </div>
      </section>

      <section className="quick-section stagger-in" aria-labelledby="quick-actions">
        <div className="section-heading">
          <div>
            <p className="eyebrow">One tap to begin</p>
            <h2 id="quick-actions">What are you doing?</h2>
          </div>
        </div>
        <div className="quick-grid">
          {quickActions.map(({ id, label, detail, icon: Icon }) => (
            <button key={id} className="quick-action" onClick={() => onOpenSheet(id)}>
              <span className="quick-action__icon"><Icon size={22} /></span>
              <span>
                <strong>{label}</strong>
                <small>{detail}</small>
              </span>
              <ChevronRight className="quick-action__arrow" size={18} />
            </button>
          ))}
        </div>
      </section>

      <section className="insight-strip stagger-in">
        <span className="insight-strip__icon"><Sparkles size={20} /></span>
        <div>
          <p className="eyebrow">TendTally insight</p>
          <strong>
            {isDemo
              ? "You’ve covered 78% of the family’s documented care this month."
              : `${timeline.length} family care records are ready to review.`}
          </strong>
          <span>
            {isDemo
              ? `Sharing the ${currentMonthName} report may make the workload easier to discuss.`
              : "A shared record can make the workload easier to discuss."}
          </span>
        </div>
        <button className="button button--light" onClick={() => onNavigate("reports")}>
          Review report
        </button>
      </section>

      <div className="overview-columns">
        <section className="activity-section stagger-in" aria-labelledby="recent-activity">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Latest records</p>
              <h2 id="recent-activity">Recent activity</h2>
            </div>
            <button className="text-button" onClick={() => onNavigate("activity")}>
              See all <ArrowRight size={16} />
            </button>
          </div>
          <TimelineList items={timeline.slice(0, 5)} onSelect={onSelect} />
        </section>

        <section className="family-snapshot stagger-in" aria-labelledby="family-contributions">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Shared effort</p>
              <h2 id="family-contributions">Family financial support</h2>
            </div>
            <button
              className="icon-button"
              aria-label="View family"
              onClick={() => onNavigate("family")}
            >
              <MoreHorizontal size={19} />
            </button>
          </div>
          <div className="member-list">
            {members.map((member) => (
              <div className="member-row" key={member.id}>
                <span className={`avatar avatar--${member.color}`}>{member.initials}</span>
                <span className="member-row__name">
                  <strong>{member.name}</strong>
                  <small>{member.role}</small>
                </span>
                <strong>{currency.format(member.contributed)}</strong>
              </div>
            ))}
          </div>
          <div className="family-snapshot__total">
            <span>Family total</span>
            <strong>{currency.format(members.reduce((sum, member) => sum + member.contributed, 0))}</strong>
          </div>
          <button className="button button--quiet button--full" onClick={() => onOpenSheet("help")}>
            <HeartHandshake size={18} />
            Ask family for help
          </button>
        </section>
      </div>
    </div>
  );
}

function TimelineList({
  items,
  onSelect,
}: {
  items: TimelineItem[];
  onSelect?: (item: TimelineItem) => void;
}) {
  if (!items.length) {
    return (
      <div className="empty-state">
        <Clock3 size={28} />
        <strong>No records yet</strong>
        <span>Your first care entry will appear here.</span>
      </div>
    );
  }
  return (
    <div className="timeline-list">
      {items.map((item) => {
        const Icon = itemIcon(item.kind);
        return (
          <article className="timeline-row" key={item.id}>
            <span className={`timeline-row__icon timeline-row__icon--${item.kind.toLowerCase().replace(" ", "-")}`}>
              <Icon size={18} />
            </span>
            <div className="timeline-row__body">
              <strong>{item.title}</strong>
              <span>{item.detail}</span>
              <small>{item.time}</small>
            </div>
            <div className="timeline-row__value">
              {item.amount !== undefined ? <strong>{currency.format(item.amount)}</strong> : null}
              {item.durationMinutes ? <strong>{formatDuration(item.durationMinutes)}</strong> : null}
              {item.miles ? <strong>{item.miles.toFixed(1)} mi</strong> : null}
              {item.status === "open" ? <span className="status status--open">Open</span> : null}
              {onSelect ? (
                <button
                  className="icon-button icon-button--small"
                  type="button"
                  onClick={() => onSelect(item)}
                  aria-label={`Review ${item.title}`}
                >
                  <MoreHorizontal size={18} />
                </button>
              ) : null}
            </div>
          </article>
        );
      })}
    </div>
  );
}

function CareLog({
  timeline,
  onAdd,
  onSelect,
}: {
  timeline: TimelineItem[];
  onAdd: () => void;
  onSelect: (item: TimelineItem) => void;
}) {
  const [query, setQuery] = useState("");
  const filtered = timeline.filter((item) =>
    `${item.title} ${item.detail} ${item.kind}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <div className="page">
      <PageTitle
        eyebrow="Chronological record"
        title="Care log"
        description="Every documented hour, trip, purchase, and family action."
        action={<button className="button button--primary" onClick={onAdd}><Plus size={18} /> Add record</button>}
      />
      <div className="toolbar">
        <div className="search-field">
          <Search size={18} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search the care log"
            aria-label="Search the care log"
          />
        </div>
        <div className="button button--quiet date-display" aria-label="Current report month">
          <CalendarDays size={18} />
          {currentMonthYear}
        </div>
      </div>
      <section className="ledger-section">
        <div className="ledger-date">
          <span>Today</span>
          <small>{currentDateLabel}</small>
        </div>
        <TimelineList items={filtered} onSelect={onSelect} />
      </section>
    </div>
  );
}

function Expenses({
  timeline,
  onScan,
  onSelect,
  isDemo,
}: {
  timeline: TimelineItem[];
  onScan: () => void;
  onSelect: (item: TimelineItem) => void;
  isDemo: boolean;
}) {
  const expenses = timeline.filter((item) => item.kind === "Expense");
  const total =
    (isDemo ? 486.72 - 84.26 : 0) +
    expenses.reduce((sum, item) => sum + (item.amount ?? 0), 0);
  const reimbursements =
    (isDemo ? 150 - 75 : 0) +
    timeline
      .filter((item) => item.kind === "Contribution")
      .reduce((sum, item) => sum + (item.amount ?? 0), 0);
  const recordCount = (isDemo ? 13 : 0) + expenses.length;
  return (
    <div className="page">
      <PageTitle
        eyebrow="Receipts & purchases"
        title="Expenses"
        description="A reviewable record of what was purchased, who paid, and what remains unsettled."
        action={<button className="button button--primary" onClick={onScan}><ScanLine size={18} /> Scan receipt</button>}
      />
      <div className="expense-summary">
        <div><span>Personal spending</span><strong>{currency.format(total)}</strong></div>
        <div><span>Family reimbursements</span><strong>{currency.format(reimbursements)}</strong></div>
        <div className="expense-summary__accent"><span>Still unreimbursed</span><strong>{currency.format(unsettledTotal(timeline, isDemo))}</strong></div>
      </div>
      <div className="table-shell">
        <div className="table-heading">
          <strong>{currentMonthName} expenses</strong>
          <span>{recordCount} {recordCount === 1 ? "record" : "records"}</span>
        </div>
        <div className="expense-table">
          <div className="expense-table__head">
            <span>Purchase</span><span>Paid by</span><span>Status</span><span>Amount</span><span className="sr-only">Actions</span>
          </div>
          {expenses.map((item) => (
            <div className="expense-table__row" key={item.id}>
              <span className="expense-table__purchase">
                <span className="receipt-thumb"><Receipt size={17} /></span>
                <span><strong>{item.title}</strong><small>{item.detail}</small></span>
              </span>
              <span>{item.person ?? "Angela"}</span>
              <span>
                <span
                  className={
                    item.expenseStatus === "settled"
                      ? "status status--complete"
                      : "status status--open"
                  }
                >
                  {expenseStatusLabel(item)}
                </span>
              </span>
              <strong>{currency.format(item.amount ?? 0)}</strong>
              <button
                className="icon-button icon-button--small"
                type="button"
                onClick={() => onSelect(item)}
                aria-label={`Review ${item.title}`}
              >
                <MoreHorizontal size={18} />
              </button>
            </div>
          ))}
          {!expenses.length ? (
            <div className="empty-state">
              <Receipt size={28} />
              <strong>No recent expenses</strong>
              <span>Your next confirmed receipt will appear here.</span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Family({
  members,
  onInvite,
  onHelp,
  onContribution,
  circleName,
  timeline,
  isDemo,
}: {
  members: Member[];
  onInvite: () => void;
  onHelp: () => void;
  onContribution: () => void;
  circleName: string;
  timeline: TimelineItem[];
  isDemo: boolean;
}) {
  const careMinutes = new Map<string, number>();
  timeline.forEach((item) => {
    if (!item.person || !item.durationMinutes) return;
    careMinutes.set(
      item.person,
      (careMinutes.get(item.person) ?? 0) + item.durationMinutes,
    );
  });
  const totalMinutes = Array.from(careMinutes.values()).reduce(
    (sum, minutes) => sum + minutes,
    0,
  );
  const workload = members.map((member, index) => {
    const demoPercent = [78, 17, 5][index] ?? 0;
    const percent = isDemo
      ? demoPercent
      : totalMinutes === 0
        ? 0
        : Math.round(
            ((careMinutes.get(member.name) ?? 0) / totalMinutes) * 100,
          );
    return { ...member, percent };
  });
  const workloadLabel = workload
    .map((member) => `${member.name} ${member.percent} percent`)
    .join(", ");
  const workloadClasses = [
    "workload-bar__angela",
    "workload-bar__marcus",
    "workload-bar__nina",
  ];
  const legendClasses = [
    "legend-dot--sage",
    "legend-dot--clay",
    "legend-dot--blue",
  ];
  const documentedSpending =
    (isDemo ? 486.72 - 84.26 : 0) +
    timeline
      .filter((item) => item.kind === "Expense")
      .reduce((sum, item) => sum + (item.amount ?? 0), 0);
  const familyReimbursements =
    (isDemo ? 150 - 75 : 0) +
    timeline
      .filter((item) => item.kind === "Contribution")
      .reduce((sum, item) => sum + (item.amount ?? 0), 0);
  const unsettledBalance = unsettledTotal(timeline, isDemo);

  return (
    <div className="page">
      <PageTitle
        eyebrow={circleName}
        title="Family"
        description="Make the work visible, ask clearly, and keep each person’s access appropriate."
        action={
          <div className="button-group">
            <button className="button button--quiet" onClick={onContribution}>
              <HandCoins size={18} /> Record contribution
            </button>
            <button className="button button--primary" onClick={onInvite}>
              <UserPlus size={18} /> Invite family
            </button>
          </div>
        }
      />
      <section className="workload-section">
        <div className="section-heading">
          <div><p className="eyebrow">{currentMonthName} workload</p><h2>Documented care by person</h2></div>
        </div>
        <div className="workload-bar" aria-label={workloadLabel}>
          {workload.map((member, index) => (
            <span
              key={member.id}
              className={workloadClasses[index % workloadClasses.length]}
              style={{ width: `${member.percent}%` }}
            />
          ))}
        </div>
        <div className="workload-legend">
          {workload.map((member, index) => (
            <span key={member.id}>
              <i className={`legend-dot ${legendClasses[index % legendClasses.length]}`} />
              {member.name} <strong>{member.percent}%</strong>
            </span>
          ))}
        </div>
      </section>
      <section className="settlement-section" aria-labelledby="settlement-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Family ledger</p>
            <h2 id="settlement-heading">Settlement snapshot</h2>
          </div>
          <button className="text-button" onClick={onContribution}>
            Record reimbursement <ArrowRight size={16} />
          </button>
        </div>
        <div className="settlement-metrics">
          <div><span>Documented spending</span><strong>{currency.format(documentedSpending)}</strong></div>
          <div><span>Family reimbursements</span><strong>{currency.format(familyReimbursements)}</strong></div>
          <div><span>Still unsettled</span><strong>{currency.format(unsettledBalance)}</strong></div>
        </div>
        <p>
          This is a factual family ledger, not a legal determination of who owes money.
        </p>
      </section>
      <section className="family-directory">
        <div className="section-heading">
          <div><p className="eyebrow">{members.length} {members.length === 1 ? "person" : "people"}</p><h2>Circle members</h2></div>
        </div>
        {members.map((member) => (
          <article className="family-person" key={member.id}>
            <span className={`avatar avatar--large avatar--${member.color}`}>{member.initials}</span>
            <div className="family-person__identity">
              <strong>{member.name}</strong>
              <span>{member.role} · {member.name === "Angela" ? "Primary caregiver" : "Family member"}</span>
            </div>
            <div className="family-person__numbers">
              <span>{currentMonthName} documented</span>
              <strong>{currency.format(member.contributed)}</strong>
            </div>
          </article>
        ))}
      </section>
      <section className="help-callout">
        <span><HeartHandshake size={24} /></span>
        <div><strong>You don’t have to carry the whole week.</strong><p>Send one specific request with a date, time, and task.</p></div>
        <button className="button button--light" onClick={onHelp}>Request help</button>
      </section>
    </div>
  );
}

function Reports({
  timeline,
  recipientName,
  circleName,
  profileName,
  members,
  isDemo,
}: {
  timeline: TimelineItem[];
  recipientName: string;
  circleName: string;
  profileName: string;
  members: Member[];
  isDemo: boolean;
}) {
  const [shareStatus, setShareStatus] = useState("");
  const expenses = timeline.filter((item) => item.kind === "Expense");
  const totalHours =
    (isDemo ? 72 - 135 / 60 : 0) +
    timeline.reduce((sum, item) => sum + (item.durationMinutes ?? 0), 0) / 60;
  const totalMiles =
    (isDemo ? 314 - 18.4 : 0) +
    timeline.reduce((sum, item) => sum + (item.miles ?? 0), 0);
  const totalExpenses =
    (isDemo ? 486.72 - 84.26 : 0) +
    expenses.reduce((sum, item) => sum + (item.amount ?? 0), 0);
  const totalContributions =
    (isDemo ? 150 - 75 : 0) +
    timeline
      .filter((item) => item.kind === "Contribution")
      .reduce((sum, item) => sum + (item.amount ?? 0), 0);
  const categoryMinutes = new Map<string, number>();
  timeline.forEach((item) => {
    if (!item.durationMinutes) return;
    categoryMinutes.set(
      item.title,
      (categoryMinutes.get(item.title) ?? 0) + item.durationMinutes,
    );
  });
  const timeCategories = isDemo
    ? [
        ["Appointments & transportation", "24.5 hr"],
        ["Meal preparation & shopping", "19.0 hr"],
        ["Personal care", "16.5 hr"],
        ["Administrative work", "12.0 hr"],
      ]
    : Array.from(categoryMinutes.entries())
        .sort((left, right) => right[1] - left[1])
        .slice(0, 4)
        .map(([label, minutes]) => [label, formatDuration(minutes)]);
  const expenseCategoryTotals = new Map<string, number>(
    isDemo
      ? [
          ["Groceries", 130.22],
          ["Transportation", 92.4],
          ["Personal care", 106.84],
          ["Household", 73],
        ]
      : [],
  );
  expenses.forEach((item) => {
    const category = item.category ?? item.detail.split(" · ")[0] ?? "Other";
    expenseCategoryTotals.set(
      category,
      (expenseCategoryTotals.get(category) ?? 0) + (item.amount ?? 0),
    );
  });
  const expenseCategories: Array<[string, number]> = Array.from(
    expenseCategoryTotals.entries(),
  ).sort((left, right) => right[1] - left[1]);
  const receiptCount =
    (isDemo ? 13 : 0) +
    expenses.filter((item) => item.receiptAttached).length;
  const expenseRecordCount = (isDemo ? 13 : 0) + expenses.length;
  const documentedRecordCount = (isDemo ? 28 : 0) + timeline.length;
  const openRequestCount = timeline.filter(
    (item) => item.kind === "Help request" && item.status === "open",
  ).length;
  const outstanding = unsettledTotal(timeline, isDemo);

  async function shareReport() {
    const text = [
      `${currentMonthYear} care record for ${recipientName}`,
      `${totalHours.toFixed(1)} care hours`,
      `${totalMiles.toFixed(1)} caregiving miles`,
      `${currency.format(totalExpenses)} documented spending`,
      `${currency.format(totalContributions)} family contributions`,
      `${currency.format(outstanding)} still unreimbursed`,
      "Prepared with TendTally. Records are for family review, not medical, legal, or tax advice.",
    ].join("\n");
    try {
      if (navigator.share) {
        setShareStatus("Opening your share menu…");
        await navigator.share({
          title: `${currentMonthYear} TendTally report`,
          text,
        });
        setShareStatus("Report shared.");
      } else {
        setShareStatus("Copying the report summary…");
        await navigator.clipboard.writeText(text);
        setShareStatus("Report summary copied.");
      }
    } catch (shareError) {
      if (shareError instanceof DOMException && shareError.name === "AbortError") {
        return;
      }
      setShareStatus("Sharing was unavailable. Save the PDF or CSV instead.");
    }
  }

  function downloadCsv() {
    const safeCell = (value: string) => {
      const protectedValue = /^[=+\-@]/.test(value) ? `'${value}` : value;
      return `"${protectedValue.replaceAll('"', '""')}"`;
    };
    const rows = [
      [
        "Type",
        "Description",
        "Category",
        "Date",
        "Amount",
        "Reimbursed",
        "Outstanding",
        "Miles",
        "Duration",
        "Person",
        "Receipt",
        "Status",
        "Notes",
      ],
      ...timeline.map((item) => [
        item.kind,
        item.title,
        item.category ?? "",
        item.recordDate ?? item.time,
        item.amount?.toFixed(2) ?? "",
        item.kind === "Expense"
          ? (item.reimbursedAmount ?? 0).toFixed(2)
          : "",
        item.kind === "Expense"
          ? remainingExpense(item).toFixed(2)
          : "",
        item.miles?.toString() ?? "",
        item.durationMinutes?.toString() ?? "",
        item.person ?? "",
        item.receiptAttached ? "Attached" : "",
        item.expenseStatus ?? item.status ?? "",
        item.notes ?? item.detail,
      ]),
    ];
    const csv = rows.map((row) => row.map((value) => safeCell(String(value))).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${reportFileStem}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="page">
      <PageTitle
        eyebrow="Ready to share"
        title="Monthly report"
        description="A neutral summary of documented care—useful for a family conversation or professional review."
        action={
          <div className="button-group">
            <button className="button button--quiet" onClick={() => void shareReport()}><Share2 size={18} /> Share</button>
            <button className="button button--quiet" onClick={downloadCsv}><Download size={18} /> CSV</button>
            <button className="button button--primary" onClick={() => window.print()}><FileText size={18} /> Save as PDF</button>
          </div>
        }
      />
      {shareStatus ? <p className="share-status" role="status">{shareStatus}</p> : null}
      <article className="report-paper">
        <header className="report-paper__header">
          <Brand compact />
          <div><span>Monthly care record</span><strong>{currentMonthYear}</strong></div>
        </header>
        <div className="report-paper__title">
          <p className="eyebrow">Care recipient</p>
          <h2>{recipientName}</h2>
          <span>Prepared for {circleName}</span>
        </div>
        <div className="report-metrics">
          <div><strong>{totalHours.toFixed(1)}</strong><span>care hours</span></div>
          <div><strong>{totalMiles.toFixed(1)}</strong><span>miles driven</span></div>
          <div><strong>{currency.format(totalExpenses)}</strong><span>personal spending</span></div>
          <div><strong>{currency.format(outstanding)}</strong><span>unreimbursed</span></div>
        </div>
        <div className="report-grid">
          <section>
            <p className="eyebrow">Time by category</p>
            <div className="report-lines">
              {timeCategories.length ? (
                timeCategories.map(([label, value]) => (
                  <div key={label}><span>{label}</span><strong>{value}</strong></div>
                ))
              ) : (
                <div><span>No care time recorded yet</span><strong>—</strong></div>
              )}
            </div>
          </section>
          <section>
            <p className="eyebrow">Documented by family</p>
            <div className="report-lines">
              {members.map((member) => (
                <div key={member.id}>
                  <span>{member.name}</span>
                  <strong>{currency.format(member.contributed)}</strong>
                </div>
              ))}
            </div>
          </section>
          <section>
            <p className="eyebrow">Expenses by category</p>
            <div className="report-lines">
              {expenseCategories.length ? (
                expenseCategories.map(([label, value]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <strong>{currency.format(value)}</strong>
                  </div>
                ))
              ) : (
                <div><span>No expenses recorded yet</span><strong>—</strong></div>
              )}
            </div>
          </section>
          <section>
            <p className="eyebrow">Supporting evidence</p>
            <div className="report-lines">
              <div><span>Documented records</span><strong>{documentedRecordCount}</strong></div>
              <div><span>Expense records</span><strong>{expenseRecordCount}</strong></div>
              <div><span>Receipts attached</span><strong>{receiptCount}</strong></div>
              <div><span>Open help requests</span><strong>{openRequestCount}</strong></div>
            </div>
          </section>
        </div>
        <section className="report-record-index">
          <p className="eyebrow">Recent supporting records</p>
          <div className="report-record-index__list">
            {timeline.slice(0, 6).map((item) => (
              <div key={item.id}>
                <span>
                  <strong>{item.title}</strong>
                  <small>{item.detail}</small>
                </span>
                <span>
                  <small>{item.recordDate ?? item.time}</small>
                  <strong>
                    {item.amount !== undefined
                      ? currency.format(item.amount)
                      : item.miles !== undefined
                        ? `${item.miles.toFixed(1)} mi`
                        : item.durationMinutes
                          ? formatDuration(item.durationMinutes)
                          : item.status === "open"
                            ? "Open"
                            : "Documented"}
                  </strong>
                </span>
              </div>
            ))}
          </div>
        </section>
        <div className="report-summary">
          <Sparkles size={19} />
          <p>
            {profileName.split(/\s+/)[0]} prepared this summary from{" "}
            {documentedRecordCount} documented family records. Amounts are recorded
            as family documentation, not a legal determination of money owed.
          </p>
        </div>
        <footer className="report-paper__footer">
          <span>Generated by TendTally</span>
          <span>Records organized for family review—not medical, legal, or tax advice.</span>
        </footer>
      </article>
    </div>
  );
}

function PageTitle({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action: React.ReactNode;
}) {
  return (
    <header className="page-title">
      <div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p>{description}</p></div>
      {action}
    </header>
  );
}

function RecordSheet({
  item,
  canManage,
  members,
  onClose,
  onSave,
  onDelete,
  onViewReceipt,
}: {
  item: TimelineItem | null;
  canManage: boolean;
  members: Member[];
  onClose: () => void;
  onSave: (
    item: TimelineItem,
    nextItem: TimelineItem,
  ) => Promise<void>;
  onDelete: (item: TimelineItem) => Promise<void>;
  onViewReceipt: (item: TimelineItem) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [expenseStatusDraft, setExpenseStatusDraft] = useState<
    NonNullable<TimelineItem["expenseStatus"]>
  >(item?.expenseStatus ?? "unreimbursed");

  useEffect(() => {
    if (!item) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusFrame = window.requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(".record-sheet button, .record-sheet input")
        ?.focus();
    });
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(
        document.querySelectorAll<HTMLElement>(
          ".record-sheet button:not(:disabled), .record-sheet input:not(:disabled), .record-sheet select:not(:disabled), .record-sheet textarea:not(:disabled)",
        ),
      ).filter((element) => element.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, [item, onClose]);

  if (!item) return null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!item || !canManage) return;
    const data = new FormData(event.currentTarget);
    const date =
      String(data.get("date") ?? item.recordDate ?? "") ||
      new Date().toISOString().slice(0, 10);
    let nextItem: TimelineItem = { ...item, recordDate: date };

    if (item.kind === "Care session") {
      const title = String(data.get("title") ?? "").trim();
      const durationMinutes = Number(data.get("duration") ?? 0);
      const notes = String(data.get("notes") ?? "").trim();
      const startedAt = dateAtExistingTime(date, item.startedAt);
      nextItem = {
        ...nextItem,
        title,
        durationMinutes,
        notes,
        startedAt,
        endedAt: new Date(
          new Date(startedAt).getTime() + durationMinutes * 60_000,
        ).toISOString(),
        detail: `${formatDuration(durationMinutes)} · ${notes || "Care session"}`,
      };
    } else if (item.kind === "Mileage") {
      const title = String(data.get("title") ?? "").trim();
      const miles = Number(data.get("miles") ?? 0);
      const odometerStartValue = String(data.get("odometerStart") ?? "");
      const odometerEndValue = String(data.get("odometerEnd") ?? "");
      const odometerStart = odometerStartValue
        ? Number(odometerStartValue)
        : undefined;
      const odometerEnd = odometerEndValue
        ? Number(odometerEndValue)
        : undefined;
      const notes = String(data.get("notes") ?? "").trim();
      if (
        (odometerStart === undefined) !== (odometerEnd === undefined) ||
        (odometerStart !== undefined &&
          odometerEnd !== undefined &&
          odometerEnd < odometerStart)
      ) {
        setError(
          "Enter both odometer readings, with the ending reading at or above the starting reading.",
        );
        return;
      }
      nextItem = {
        ...nextItem,
        title,
        miles,
        odometerStart,
        odometerEnd,
        notes,
        startedAt: dateAtExistingTime(date, item.startedAt),
        detail: [
          `${miles.toFixed(1)} miles`,
          odometerStart !== undefined && odometerEnd !== undefined
            ? `Odometer ${odometerStart.toFixed(1)}–${odometerEnd.toFixed(1)}`
            : "",
          notes,
        ]
          .filter(Boolean)
          .join(" · "),
      };
    } else if (item.kind === "Expense") {
      const title = String(data.get("title") ?? "").trim();
      const amount = Number(data.get("amount") ?? 0);
      const category = String(data.get("category") ?? "Other");
      const person = String(data.get("person") ?? item.person ?? "");
      const expenseStatus = String(
        data.get("expenseStatus") ?? "unreimbursed",
      ) as TimelineItem["expenseStatus"];
      const reimbursedAmount =
        expenseStatus === "settled"
          ? amount
          : expenseStatus === "partially_reimbursed"
            ? Number(data.get("reimbursedAmount") ?? 0)
            : 0;
      if (
        expenseStatus === "partially_reimbursed" &&
        (reimbursedAmount <= 0 || reimbursedAmount >= amount)
      ) {
        setError(
          "A partial reimbursement must be greater than $0 and less than the expense amount.",
        );
        return;
      }
      const notes = String(data.get("notes") ?? "").trim();
      nextItem = {
        ...nextItem,
        title,
        amount,
        category,
        person,
        expenseStatus,
        reimbursedAmount,
        notes,
        detail: `${category}${item.receiptAttached ? " · Receipt attached" : ""}${notes ? ` · ${notes}` : ""}`,
      };
    } else if (item.kind === "Contribution") {
      const amount = Number(data.get("amount") ?? 0);
      const person = String(data.get("person") ?? item.person ?? "");
      const notes = String(data.get("notes") ?? "").trim();
      nextItem = {
        ...nextItem,
        title: `${person} contributed`,
        amount,
        person,
        notes,
        detail: notes || "Family contribution",
      };
    } else {
      const title = String(data.get("title") ?? "").trim();
      const notes = String(data.get("notes") ?? "").trim();
      const status = String(data.get("status") ?? "open") as TimelineItem["status"];
      nextItem = {
        ...nextItem,
        title,
        notes,
        status,
        requestedFor: dateAtExistingTime(date, item.requestedFor),
        detail: notes || "Shared with the family",
      };
    }

    setBusy(true);
    setError("");
    try {
      await onSave(item, nextItem);
      onClose();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "We couldn’t update that record.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!item || !canManage) return;
    setBusy(true);
    setError("");
    try {
      await onDelete(item);
      onClose();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "We couldn’t delete that record.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="sheet-layer"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="action-sheet record-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="record-sheet-title"
      >
        <header className="action-sheet__header">
          <div>
            <p className="eyebrow">{item.kind}</p>
            <h2 id="record-sheet-title">Review record</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close record">
            <X size={20} />
          </button>
        </header>
        <form className="sheet-body" onSubmit={submit}>
          {!canManage ? (
            <div className="review-note" role="note">
              <Eye size={17} />
              <span>You can review this record. Only its creator or the care-circle owner can change it.</span>
            </div>
          ) : null}

          {(item.kind === "Care session" || item.kind === "Mileage" || item.kind === "Help request") ? (
            <Field label={item.kind === "Help request" ? "Request" : "Title"}>
              <input name="title" defaultValue={item.title} maxLength={item.kind === "Help request" ? 120 : 80} required disabled={!canManage} />
            </Field>
          ) : null}
          {item.kind === "Expense" ? (
            <Field label="Merchant">
              <input name="title" defaultValue={item.title} maxLength={80} required disabled={!canManage} />
            </Field>
          ) : null}

          <div className="field-grid">
            <Field label="Date">
              <input name="date" type="date" defaultValue={item.recordDate ?? new Date().toISOString().slice(0, 10)} required disabled={!canManage} />
            </Field>
            {item.kind === "Care session" ? (
              <Field label="Duration in minutes">
                <input name="duration" type="number" min="1" max="1440" defaultValue={item.durationMinutes ?? 30} required disabled={!canManage} />
              </Field>
            ) : null}
            {item.kind === "Mileage" ? (
              <Field label="Distance">
                <div className="input-suffix">
                  <input name="miles" type="number" min="0.1" max="5000" step="0.1" defaultValue={item.miles ?? ""} required disabled={!canManage} />
                  <span>miles</span>
                </div>
              </Field>
            ) : null}
            {item.kind === "Expense" || item.kind === "Contribution" ? (
              <Field label="Amount">
                <div className="input-prefix">
                  <span>$</span>
                  <input name="amount" type="number" min="0.01" max="999999.99" step="0.01" defaultValue={item.amount ?? ""} required disabled={!canManage} />
                </div>
              </Field>
            ) : null}
          </div>

          {item.kind === "Mileage" ? (
            <div className="field-grid">
              <Field label="Starting odometer">
                <input name="odometerStart" type="number" min="0" max="99999999" step="0.1" defaultValue={item.odometerStart ?? ""} disabled={!canManage} />
              </Field>
              <Field label="Ending odometer">
                <input name="odometerEnd" type="number" min="0" max="99999999" step="0.1" defaultValue={item.odometerEnd ?? ""} disabled={!canManage} />
              </Field>
            </div>
          ) : null}

          {item.kind === "Expense" ? (
            <>
              <div className="field-grid">
                <Field label="Category">
                  <select name="category" defaultValue={item.category ?? "Other"} disabled={!canManage}>
                    {expenseCategories.map((category) => <option key={category}>{category}</option>)}
                  </select>
                </Field>
                <Field label="Paid by">
                  <select name="person" defaultValue={item.person} disabled={!canManage}>
                    {members.map((member) => <option key={member.id}>{member.name}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="Reimbursement status">
                <select
                  name="expenseStatus"
                  value={expenseStatusDraft}
                  onChange={(event) =>
                    setExpenseStatusDraft(
                      event.target
                        .value as NonNullable<TimelineItem["expenseStatus"]>,
                    )
                  }
                  disabled={!canManage}
                >
                  <option value="unreimbursed">Unreimbursed</option>
                  <option value="partially_reimbursed">Partly reimbursed</option>
                  <option value="settled">Settled</option>
                </select>
              </Field>
              {expenseStatusDraft === "partially_reimbursed" ? (
                <Field label="Amount reimbursed">
                  <div className="input-prefix">
                    <span>$</span>
                    <input
                      name="reimbursedAmount"
                      type="number"
                      min="0.01"
                      max="999999.98"
                      step="0.01"
                      defaultValue={
                        item.expenseStatus === "partially_reimbursed"
                          ? item.reimbursedAmount
                          : ""
                      }
                      placeholder="0.00"
                      required
                      disabled={!canManage}
                    />
                  </div>
                </Field>
              ) : (
                <p className="muted-note">
                  {expenseStatusDraft === "settled"
                    ? "Settled expenses no longer count toward the outstanding balance."
                    : "No reimbursement has been recorded for this expense."}
                </p>
              )}
              {item.receiptAttached ? (
                <button
                  className="button button--quiet button--full"
                  type="button"
                  onClick={async () => {
                    setError("");
                    try {
                      await onViewReceipt(item);
                    } catch (receiptError) {
                      setError(
                        receiptError instanceof Error
                          ? receiptError.message
                          : "We couldn’t open that receipt.",
                      );
                    }
                  }}
                >
                  <FileImage size={18} /> View private receipt
                </button>
              ) : null}
            </>
          ) : null}

          {item.kind === "Contribution" ? (
            <Field label="Contributor">
              <select name="person" defaultValue={item.person} disabled={!canManage}>
                {members.map((member) => <option key={member.id}>{member.name}</option>)}
              </select>
            </Field>
          ) : null}

          {item.kind === "Help request" ? (
            <Field label="Status">
              <select name="status" defaultValue={item.status ?? "open"} disabled={!canManage}>
                <option value="open">Open</option>
                <option value="complete">Completed</option>
              </select>
            </Field>
          ) : null}

          <Field label={item.kind === "Contribution" ? "What was it for?" : "Notes"}>
            <textarea name="notes" rows={3} maxLength={item.kind === "Contribution" ? 500 : 1000} defaultValue={item.notes ?? ""} disabled={!canManage} />
          </Field>

          {error ? <p className="form-error" role="alert">{error}</p> : null}
          {canManage ? (
            <>
              <button className="button button--primary button--full" type="submit" disabled={busy}>
                {busy ? <LoaderCircle className="spin" size={18} /> : <Pencil size={18} />}
                Save changes
              </button>
              {!confirmDelete ? (
                <button className="button button--danger-text button--full" type="button" onClick={() => setConfirmDelete(true)} disabled={busy}>
                  <Trash2 size={18} /> Delete record
                </button>
              ) : (
                <div className="danger-confirm" role="alert">
                  <strong>Delete this record permanently?</strong>
                  <span>{item.receiptAttached ? "The attached receipt image will also be deleted." : "This cannot be undone."}</span>
                  <div>
                    <button className="button button--quiet" type="button" onClick={() => setConfirmDelete(false)}>Keep it</button>
                    <button className="button button--danger" type="button" onClick={() => void remove()} disabled={busy}>
                      {busy ? <LoaderCircle className="spin" size={18} /> : <Trash2 size={18} />} Delete permanently
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : null}
        </form>
      </section>
    </div>
  );
}

function ActionSheet({
  sheet,
  onClose,
  onAddTimeline,
  onPersistItem,
  onExportData,
  onDeleteAccount,
  session,
  isDemo,
  circleId,
  recipientId,
  recipientName,
  profileName,
  members,
  timeline,
}: {
  sheet: Sheet;
  onClose: () => void;
  onAddTimeline: (item: TimelineItem) => void;
  onPersistItem: (item: TimelineItem) => Promise<void>;
  onExportData: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
  session: Session | null;
  isDemo: boolean;
  circleId: string | null;
  recipientId: string | null;
  recipientName: string;
  profileName: string;
  members: Member[];
  timeline: TimelineItem[];
}) {
  const [timerStarted, setTimerStarted] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState("");
  const [scanProgress, setScanProgress] = useState(0);
  const [scanStatus, setScanStatus] = useState<"idle" | "scanning" | "done" | "error">("idle");
  const [extraction, setExtraction] = useState<ReceiptExtraction | null>(null);
  const [voiceText, setVoiceText] = useState("");
  const [listening, setListening] = useState(false);
  const [actionError, setActionError] = useState("");
  const [inviteLink, setInviteLink] = useState("");
  const [duplicateWarning, setDuplicateWarning] = useState("");
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [deletePhrase, setDeletePhrase] = useState("");
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const voiceRecords = useMemo(() => parseVoiceEntry(voiceText), [voiceText]);
  const recordPersonName =
    members.find(
      (member) =>
        member.name === profileName ||
        profileName.startsWith(`${member.name} `),
    )?.name ?? profileName;

  useEffect(() => {
    if (!timerStarted) return;
    const interval = window.setInterval(
      () => setElapsed(Math.floor((Date.now() - timerStarted) / 1000)),
      1000,
    );
    return () => window.clearInterval(interval);
  }, [timerStarted]);

  useEffect(() => {
    return () => {
      if (receiptPreview) URL.revokeObjectURL(receiptPreview);
    };
  }, [receiptPreview]);

  useEffect(() => {
    if (!sheet) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusFrame = window.requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(
          ".action-sheet button, .action-sheet input, .action-sheet select, .action-sheet textarea",
        )
        ?.focus();
    });
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setReceiptFile(null);
        setReceiptPreview("");
        setExtraction(null);
        setScanStatus("idle");
        setActionError("");
        setInviteLink("");
        setDuplicateWarning("");
        setDeleteAccountOpen(false);
        setDeletePhrase("");
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(
        document.querySelectorAll<HTMLElement>(
          ".action-sheet button:not(:disabled), .action-sheet input:not(:disabled), .action-sheet select:not(:disabled), .action-sheet textarea:not(:disabled), .action-sheet a[href]",
        ),
      ).filter((element) => element.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, [onClose, sheet]);

  if (!sheet) return null;

  const close = () => {
    setReceiptFile(null);
    setReceiptPreview("");
    setExtraction(null);
    setScanStatus("idle");
    setActionError("");
    setInviteLink("");
    setDuplicateWarning("");
    setDeleteAccountOpen(false);
    setDeletePhrase("");
    onClose();
  };

  async function addItem(
    item: Omit<TimelineItem, "id" | "time">,
    options?: { alreadyPersisted?: boolean; id?: string },
  ) {
    await addItems([item], options);
  }

  async function addItems(
    items: Array<Omit<TimelineItem, "id" | "time">>,
    options?: { alreadyPersisted?: boolean; id?: string },
  ) {
    const completeItems: TimelineItem[] = items.map((item, index) => ({
      ...item,
      id: index === 0 && options?.id ? options.id : uid(),
      time: "Just now",
    }));
    setActionError("");
    setBusy(true);
    try {
      if (!isDemo && !options?.alreadyPersisted) {
        for (const item of completeItems) {
          await onPersistItem(item);
        }
      }
      completeItems.forEach(onAddTimeline);
      close();
    } catch (saveError) {
      setActionError(
        saveError instanceof Error
          ? saveError.message
          : "We couldn’t save that record.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function persistExpense(
    values: {
      merchant: string;
      amount: number;
      category: string;
      date: string;
      notes: string;
      paidById: string;
    },
  ): Promise<{ id: string; receiptPath: string | null }> {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !session || !circleId) {
      throw new Error("Open a care circle before saving an expense.");
    }

    let receiptPath: string | null = null;
    if (receiptFile) {
      const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
      if (!allowedTypes.has(receiptFile.type) || receiptFile.size > 10 * 1024 * 1024) {
        throw new Error("Receipt must be a JPG, PNG, or WebP under 10 MB.");
      }
      const extension = receiptFile.type.split("/")[1].replace("jpeg", "jpg");
      receiptPath = `${session.user.id}/${circleId}/${uid()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from("receipts")
        .upload(receiptPath, receiptFile, {
          contentType: receiptFile.type,
          upsert: false,
        });
      if (uploadError) throw uploadError;
    }

    const { data: expense, error: insertError } = await supabase
      .from("expenses")
      .insert({
        circle_id: circleId,
        created_by: session.user.id,
        recipient_id: recipientId,
        merchant: values.merchant,
        amount: values.amount,
        category: values.category,
        expense_date: values.date,
        paid_by: values.paidById || session.user.id,
        notes: values.notes || null,
        receipt_path: receiptPath,
        status: "unreimbursed",
        reimbursed_amount: 0,
      })
      .select("id")
      .single();
    if (insertError) {
      if (receiptPath) {
        await supabase.storage.from("receipts").remove([receiptPath]);
      }
      throw insertError;
    }
    return { id: expense.id as string, receiptPath };
  }

  async function handleReceipt(file: File) {
    const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
    if (!allowedTypes.has(file.type) || file.size > 10 * 1024 * 1024) {
      setScanStatus("error");
      return;
    }
    if (receiptPreview) URL.revokeObjectURL(receiptPreview);
    setReceiptFile(file);
    setReceiptPreview(URL.createObjectURL(file));
    setScanStatus("scanning");
    setScanProgress(1);
    try {
      const result = await extractReceipt(file, setScanProgress);
      setExtraction(result);
      setScanStatus("done");
    } catch {
      setScanStatus("error");
      setExtraction({
        merchant: "",
        date: new Date().toISOString().slice(0, 10),
        total: "",
        category: "Other",
        rawText: "",
        confidence: 0,
      });
    }
  }

  function chooseReceipt() {
    if (!fileInputRef.current) return;
    fileInputRef.current.value = "";
    fileInputRef.current.click();
  }

  function startVoiceCapture() {
    type SpeechRecognitionCtor = new () => {
      lang: string;
      interimResults: boolean;
      continuous: boolean;
      start: () => void;
      onresult: ((event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
      onend: (() => void) | null;
      onerror: (() => void) | null;
    };
    const speechWindow = window as typeof window & {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Recognition =
      speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceText("Voice capture is not supported in this browser. Type your update here.");
      return;
    }
    const recognition = new Recognition();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      setVoiceText(event.results[0][0].transcript);
      setListening(false);
    };
    recognition.onend = () => setListening(false);
    recognition.onerror = () => setListening(false);
    setListening(true);
    recognition.start();
  }

  return (
    <div className="sheet-layer" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) close();
    }}>
      <section className="action-sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <header className="action-sheet__header">
          <div>
            <p className="eyebrow">
              {sheet === "settings"
                  ? "Account & privacy"
                  : sheet === "invite" ||
                      sheet === "help" ||
                      sheet === "contribution"
                    ? "Care circle"
                    : `For ${recipientName}`}
            </p>
            <h2 id="sheet-title">
              {sheet === "timer" && "Track a care session"}
              {sheet === "expense" && "Scan a receipt"}
              {sheet === "mileage" && "Record mileage"}
              {sheet === "voice" && "Speak an update"}
              {sheet === "help" && "Ask family for help"}
              {sheet === "invite" && "Invite a family member"}
              {sheet === "contribution" && "Record a family contribution"}
              {sheet === "settings" && "TendTally settings"}
            </h2>
          </div>
          <button className="icon-button" onClick={close} aria-label="Close">
            <X size={20} />
          </button>
        </header>
        {actionError ? (
          <p className="sheet-error" role="alert">
            {actionError}
          </p>
        ) : null}

        {sheet === "timer" ? (
          <div className="sheet-body">
            <div className={timerStarted ? "care-timer care-timer--active" : "care-timer"}>
              <span className="care-timer__pulse" />
              <strong>
                {String(Math.floor(elapsed / 3600)).padStart(2, "0")}:
                {String(Math.floor((elapsed % 3600) / 60)).padStart(2, "0")}:
                {String(elapsed % 60).padStart(2, "0")}
              </strong>
              <span>{timerStarted ? "Care session in progress" : "Ready when you are"}</span>
            </div>
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                const category = String(data.get("category") ?? "Other care");
                const notes = String(data.get("notes") ?? "").trim();
                const recordDate = String(
                  data.get("date") ?? new Date().toISOString().slice(0, 10),
                );
                const startTime = String(data.get("startTime") ?? "");
                const endTime = String(data.get("endTime") ?? "");
                if (!timerStarted && Boolean(startTime) !== Boolean(endTime)) {
                  setActionError("Enter both a start and end time, or leave both blank.");
                  return;
                }
                let minutes = Number(data.get("minutes") ?? 30);
                let startedAt = timerStarted
                  ? new Date(timerStarted).toISOString()
                  : undefined;
                let endedAt = timerStarted ? new Date().toISOString() : undefined;
                if (!timerStarted && startTime && endTime) {
                  const [startHour, startMinute] = startTime.split(":").map(Number);
                  const [endHour, endMinute] = endTime.split(":").map(Number);
                  let difference =
                    endHour * 60 + endMinute - (startHour * 60 + startMinute);
                  if (difference <= 0) difference += 24 * 60;
                  minutes = difference;
                  startedAt = new Date(`${recordDate}T${startTime}`).toISOString();
                  endedAt = new Date(
                    new Date(startedAt).getTime() + minutes * 60_000,
                  ).toISOString();
                }
                minutes = Math.max(
                  1,
                  timerStarted ? Math.ceil(elapsed / 60) : minutes,
                );
                await addItem({
                  kind: "Care session",
                  title: category,
                  detail: `${formatDuration(minutes)} · Added by ${recordPersonName}`,
                  durationMinutes: minutes,
                  recordDate,
                  startedAt,
                  endedAt,
                  notes,
                  source: timerStarted ? "timer" : "manual",
                  person: recordPersonName,
                  status: "complete",
                });
              }}
            >
              <Field label="Type of care">
                <select name="category" defaultValue="Personal care">
                  {activityCategories.map((category) => <option key={category}>{category}</option>)}
                </select>
              </Field>
              {!timerStarted ? (
                <>
                  <Field label="Date">
                    <input
                      name="date"
                      type="date"
                      defaultValue={new Date().toISOString().slice(0, 10)}
                      required
                    />
                  </Field>
                  <div className="field-grid">
                    <Field label="Start time">
                      <input name="startTime" type="time" />
                    </Field>
                    <Field label="End time">
                      <input name="endTime" type="time" />
                    </Field>
                  </div>
                  <Field
                    label="Duration"
                    hint="Use start and end times above, or enter the total here."
                  >
                    <div className="input-suffix">
                      <input
                        name="minutes"
                        type="number"
                        min="1"
                        max="1440"
                        defaultValue="30"
                      />
                      <span>minutes</span>
                    </div>
                  </Field>
                </>
              ) : null}
              <Field label="Optional note">
                <textarea name="notes" rows={3} maxLength={500} placeholder="A brief, non-medical note" />
              </Field>
              <div className="sheet-actions">
                {!timerStarted ? (
                  <button
                    className="button button--primary button--full"
                    type="button"
                    onClick={(event) => {
                      event.preventDefault();
                      setTimerStarted(Date.now());
                    }}
                  >
                    <Play size={18} /> Start care session
                  </button>
                ) : (
                  <button className="button button--primary button--full" type="submit"><Square size={16} /> Stop and save</button>
                )}
                {!timerStarted ? <button className="button button--quiet button--full" type="submit">Save manual entry</button> : null}
              </div>
            </form>
          </div>
        ) : null}

        {sheet === "expense" ? (
          <div className="sheet-body">
            {!receiptFile ? (
              <button className="receipt-drop" type="button" onClick={chooseReceipt}>
                <span className="receipt-drop__icon"><Camera size={28} /></span>
                <strong>Photograph or upload a receipt</strong>
                <span>JPG, PNG, or WebP · Up to 10 MB</span>
                <span className="button button--quiet"><Upload size={17} /> Choose receipt</span>
                <small className="receipt-drop__tip">
                  Fill the frame with the entire receipt. If scanning from a screen,
                  zoom in first and avoid browser bars or glare.
                </small>
              </button>
            ) : (
              <div className="receipt-workspace">
                <div className="receipt-preview">
                  {/* Object URLs are created only from locally selected, allowlisted image files. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={receiptPreview} alt="Receipt selected for scanning" />
                  <button className="icon-button" type="button" onClick={chooseReceipt} aria-label="Replace receipt"><Camera size={18} /></button>
                </div>
                <div className="scan-state">
                  {scanStatus === "scanning" ? (
                    <>
                      <span><LoaderCircle className="spin" size={18} /> Reading receipt…</span>
                      <div className="progress-track"><span style={{ width: `${Math.max(scanProgress, 8)}%` }} /></div>
                      <small>AI is identifying the merchant, date, total, and category.</small>
                    </>
                  ) : null}
                  {scanStatus === "done" && (extraction?.confidence ?? 0) >= 70 ? (
                    <span className="scan-success"><CheckCircle2 size={18} /> Receipt read · {extraction?.confidence}% confidence</span>
                  ) : null}
                  {scanStatus === "done" && (extraction?.confidence ?? 0) < 70 ? (
                    <div className="scan-review" role="status">
                      <span className="scan-warning">
                        <TriangleAlert size={18} /> Needs review · {extraction?.confidence}% confidence
                      </span>
                      <small>
                        The image was enhanced, but some fields are uncertain.
                        Retake it closer with the whole receipt filling the frame.
                      </small>
                      <button className="button button--quiet" type="button" onClick={chooseReceipt}>
                        <Camera size={16} /> Retake photo
                      </button>
                    </div>
                  ) : null}
                  {scanStatus === "error" ? (
                    <div className="scan-review" role="alert">
                      <span className="scan-warning">
                        <TriangleAlert size={18} /> Receipt could not be read
                      </span>
                      <small>
                        Retake it in even light with all four edges visible.
                      </small>
                      <button className="button button--quiet" type="button" onClick={chooseReceipt}>
                        <Camera size={16} /> Try another photo
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            )}
            <input
              ref={fileInputRef}
              className="sr-only"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void handleReceipt(file);
              }}
            />
            {extraction ? (
              <form
                className="receipt-form"
                onChange={() => {
                  if (!duplicateWarning) return;
                  setDuplicateWarning("");
                  setActionError("");
                }}
                onSubmit={async (event) => {
                  event.preventDefault();
                  const data = new FormData(event.currentTarget);
                  const merchant = String(data.get("merchant") ?? "").trim();
                  const amount = Number(data.get("amount") ?? 0);
                  const category = String(data.get("category") ?? "Other");
                  const date = String(data.get("date") ?? new Date().toISOString().slice(0, 10));
                  const notes = String(data.get("notes") ?? "").trim();
                  const paidById = String(
                    data.get("paidById") ??
                      members.find((member) => member.name === profileName)?.id ??
                      session?.user.id ??
                      "",
                  );
                  const payerName =
                    members.find((member) => member.id === paidById)?.name ??
                    profileName;
                  const duplicate = timeline.find(
                    (item) =>
                      item.kind === "Expense" &&
                      item.title.trim().toLowerCase() ===
                        merchant.toLowerCase() &&
                      Math.abs((item.amount ?? 0) - amount) < 0.01 &&
                      item.recordDate === date,
                  );
                  const allowDuplicate = data.get("allowDuplicate") === "on";
                  if (duplicate && !allowDuplicate) {
                    setDuplicateWarning(
                      `${merchant} · ${currency.format(amount)} · ${date}`,
                    );
                    setActionError(
                      "This looks like an expense already in the care record. Review it before saving another copy.",
                    );
                    return;
                  }
                  try {
                    const savedExpense = await persistExpense({
                      merchant,
                      amount,
                      category,
                      date,
                      notes,
                      paidById,
                    });
                    await addItem({
                      kind: "Expense",
                      title: merchant || "Care expense",
                      detail: `${category} · Receipt attached`,
                      amount,
                      recordDate: date,
                      category,
                      receiptAttached: true,
                      receiptPath: savedExpense.receiptPath ?? undefined,
                      expenseStatus: "unreimbursed",
                      reimbursedAmount: 0,
                      notes,
                      person: payerName,
                      status: "complete",
                    }, { alreadyPersisted: true, id: savedExpense.id });
                  } catch (saveError) {
                    setScanStatus("error");
                    setActionError(
                      saveError instanceof Error
                        ? saveError.message
                        : "We couldn’t save that expense.",
                    );
                  }
                }}
              >
                <div className="field-grid">
                  <Field label="Merchant"><input name="merchant" defaultValue={extraction.merchant} required maxLength={80} /></Field>
                  <Field label="Date"><input name="date" type="date" defaultValue={normalizeReceiptDate(extraction.date)} required /></Field>
                </div>
                <div className="field-grid">
                  <Field label="Total"><div className="input-prefix"><span>$</span><input name="amount" type="number" min="0" step="0.01" defaultValue={extraction.total} required /></div></Field>
                  <Field label="Category"><select name="category" defaultValue={extraction.category}>{expenseCategories.map((category) => <option key={category}>{category}</option>)}</select></Field>
                </div>
                <Field label="Paid by">
                  <select
                    name="paidById"
                    defaultValue={
                      members.find((member) => member.name === profileName)?.id ??
                      members[0]?.id
                    }
                  >
                    {members.map((member) => (
                      <option key={member.id} value={member.id}>{member.name}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Optional note"><textarea name="notes" rows={2} maxLength={500} placeholder="What was this purchase for?" /></Field>
                {duplicateWarning ? (
                  <label className="duplicate-confirm">
                    <input name="allowDuplicate" type="checkbox" required />
                    <span>
                      <strong>Save this possible duplicate</strong>
                      <small>{duplicateWarning}</small>
                    </span>
                  </label>
                ) : null}
                <div className="review-note"><Check size={16} /><span>Review the AI-filled fields before saving.</span></div>
                <button className="button button--primary button--full" type="submit">Confirm expense <ArrowRight size={18} /></button>
              </form>
            ) : null}
          </div>
        ) : null}

        {sheet === "mileage" ? (
          <form className="sheet-body" onSubmit={async (event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const manualMiles = Number(data.get("miles") ?? 0);
            const odometerStart = Number(data.get("odometerStart") ?? 0);
            const odometerEnd = Number(data.get("odometerEnd") ?? 0);
            const hasOdometer = odometerStart > 0 || odometerEnd > 0;
            if (
              hasOdometer &&
              (!(odometerStart > 0) || odometerEnd < odometerStart)
            ) {
              setActionError(
                "Enter both odometer readings and make sure the ending reading is higher.",
              );
              return;
            }
            const miles =
              manualMiles > 0 ? manualMiles : odometerEnd - odometerStart;
            if (!(miles > 0 && miles <= 5000)) {
              setActionError(
                "Enter the trip distance or both starting and ending odometer readings.",
              );
              return;
            }
            const template = String(
              data.get("template") ?? "Caregiving trip",
            );
            const destination =
              String(data.get("destination") ?? "").trim() || template;
            const recordDate = String(data.get("date") ?? "");
            const notes = String(data.get("notes") ?? "").trim();
            const odometerDetail = hasOdometer
              ? ` · Odometer ${odometerStart.toFixed(1)}–${odometerEnd.toFixed(1)}`
              : "";
            await addItem({
              kind: "Mileage",
              title: destination,
              detail: `${miles.toFixed(1)} miles · Personal vehicle${odometerDetail}`,
              miles,
              odometerStart: hasOdometer ? odometerStart : undefined,
              odometerEnd: hasOdometer ? odometerEnd : undefined,
              recordDate,
              notes,
              source: "manual",
              person: recordPersonName,
              status: "complete",
            });
          }}>
            <Field label="Common trip">
              <select name="template" defaultValue="Medical appointment round trip">
                <option>Medical appointment round trip</option>
                <option>Grocery store round trip</option>
                <option>Pharmacy round trip</option>
                <option>Family errand</option>
                <option>Caregiving trip</option>
              </select>
            </Field>
            <Field label="Custom destination or purpose">
              <input name="destination" maxLength={100} placeholder="Optional custom description" />
            </Field>
            <Field label="Trip distance" hint="Enter distance directly, or use the odometer readings below.">
              <div className="input-suffix"><input name="miles" type="number" min="0.1" max="5000" step="0.1" placeholder="0.0" /><span>miles</span></div>
            </Field>
            <div className="field-grid">
              <Field label="Starting odometer">
                <input name="odometerStart" type="number" min="0" max="9999999" step="0.1" placeholder="48,211.3" />
              </Field>
              <Field label="Ending odometer">
                <input name="odometerEnd" type="number" min="0" max="9999999" step="0.1" placeholder="48,229.7" />
              </Field>
            </div>
            <Field label="Date"><input name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required /></Field>
            <Field label="Optional note">
              <textarea name="notes" rows={2} maxLength={500} placeholder="Parking, tolls, or trip context" />
            </Field>
            <button className="button button--primary button--full" type="submit">Save mileage <ArrowRight size={18} /></button>
          </form>
        ) : null}

        {sheet === "voice" ? (
          <form className="sheet-body" onSubmit={async (event) => {
            event.preventDefault();
            if (!voiceRecords.length) return;
            await addItems(
              voiceRecords.map((record) => ({
                ...record,
                person: recordPersonName,
                status: "complete",
              })),
            );
          }}>
            <div className={listening ? "voice-orb voice-orb--listening" : "voice-orb"}>
              <button type="button" onClick={startVoiceCapture} aria-label={listening ? "Listening" : "Start voice capture"}>
                <Mic2 size={28} />
              </button>
              <strong>{listening ? "Listening…" : "Tap to speak"}</strong>
              <span>Try: “I took Mom to the cardiologist, drove 24 miles, and paid $18 for parking.”</span>
            </div>
            <Field label="Your update"><textarea value={voiceText} onChange={(event) => setVoiceText(event.target.value)} rows={5} maxLength={1000} placeholder="Your spoken update will appear here. You can edit it before saving." required /></Field>
            {voiceText.trim() ? (
              <div className="voice-preview" aria-live="polite">
                <div className="voice-preview__heading">
                  <Sparkles size={17} />
                  <strong>
                    {voiceRecords.length} {voiceRecords.length === 1 ? "record" : "records"} ready
                  </strong>
                </div>
                {voiceRecords.map((record, index) => {
                  const Icon = itemIcon(record.kind);
                  const value =
                    record.amount !== undefined
                      ? currency.format(record.amount)
                      : record.miles !== undefined
                        ? `${record.miles.toFixed(1)} mi`
                        : record.durationMinutes
                          ? formatDuration(record.durationMinutes)
                          : "Review";
                  return (
                    <div className="voice-preview__record" key={`${record.kind}-${index}`}>
                      <span><Icon size={16} /></span>
                      <div>
                        <strong>{record.title}</strong>
                        <small>{record.kind}</small>
                      </div>
                      <strong>{value}</strong>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="review-note"><Sparkles size={16} /><span>TendTally can organize time, mileage, and an expense from one update.</span></div>
            )}
            <button className="button button--primary button--full" type="submit" disabled={!voiceRecords.length || busy}>
              Save {voiceRecords.length || ""} {voiceRecords.length === 1 ? "record" : "records"} <ArrowRight size={18} />
            </button>
          </form>
        ) : null}

        {sheet === "help" ? (
          <form className="sheet-body" onSubmit={async (event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const task = String(data.get("task") ?? "").trim();
            const date = String(data.get("date") ?? "");
            const time = String(data.get("time") ?? "");
            const notes = String(data.get("details") ?? "").trim();
            const requestedFor =
              date && time ? new Date(`${date}T${time}`).toISOString() : undefined;
            await addItem({
              kind: "Help request",
              title: task,
              detail: `Requested for ${date || "upcoming date"}${time ? ` at ${time}` : ""} · Sent to family`,
              requestedFor,
              notes,
              person: recordPersonName,
              status: "open",
            });
          }}>
            <Field label="What would help?"><input name="task" required maxLength={120} placeholder="Saturday afternoon coverage" /></Field>
            <div className="field-grid">
              <Field label="Date"><input name="date" type="date" required /></Field>
              <Field label="Time"><input name="time" type="time" required /></Field>
            </div>
            <Field label="Send to"><select name="recipient"><option>Marcus and Nina</option><option>Marcus</option><option>Nina</option></select></Field>
            <Field label="Add context"><textarea name="details" rows={3} maxLength={500} placeholder="A short, specific request is easier to answer." /></Field>
            <button className="button button--primary button--full" type="submit">Send request <HeartHandshake size={18} /></button>
          </form>
        ) : null}

        {sheet === "invite" ? (
          inviteLink ? (
            <div className="sheet-body">
              <div className="invite-success">
                <CheckCircle2 size={24} />
                <div>
                  <strong>Secure invitation ready</strong>
                  <span>
                    The link expires in seven days and only works for the
                    invited email address.
                  </span>
                </div>
              </div>
              <Field label="Invitation link">
                <input value={inviteLink} readOnly onFocus={(event) => event.currentTarget.select()} />
              </Field>
              <div className="sheet-actions">
                <button
                  className="button button--primary button--full"
                  type="button"
                  onClick={() => void navigator.clipboard.writeText(inviteLink)}
                >
                  <Check size={18} /> Copy link
                </button>
                <a
                  className="button button--quiet button--full"
                  href={`mailto:?subject=${encodeURIComponent("Join my TendTally care circle")}&body=${encodeURIComponent(`Use this private invitation to join my TendTally care circle:\n\n${inviteLink}`)}`}
                >
                  <Mail size={18} /> Open email
                </a>
              </div>
            </div>
          ) : (
            <form
              className="sheet-body"
              onSubmit={async (event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                const email = String(data.get("email") ?? "").trim();
                const role =
                  String(data.get("role") ?? "Contributor") === "Viewer"
                    ? "viewer"
                    : "contributor";
                setBusy(true);
                setActionError("");
                try {
                  const link =
                    isDemo || !session || !circleId
                      ? `${window.location.origin}/?invite=sample-preview`
                      : await createInvitation(session, circleId, email, role);
                  setInviteLink(link);
                  try {
                    await navigator.clipboard.writeText(link);
                  } catch {
                    // Clipboard access can be blocked; the link stays selectable.
                  }
                } catch (inviteError) {
                  setActionError(
                    inviteError instanceof Error
                      ? inviteError.message
                      : "We couldn’t create that invitation.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Field label="Email address"><input name="email" type="email" autoComplete="email" required placeholder="family@example.com" /></Field>
              <Field label="Permission level">
                <select name="role" defaultValue="Contributor">
                  <option>Contributor</option><option>Viewer</option>
                </select>
              </Field>
              <div className="permission-explainer">
                <ShieldCheck size={18} />
                <p><strong>Contributor access</strong><span>Can add care records and expenses, but cannot manage members or delete the circle.</span></p>
              </div>
              <button className="button button--primary button--full" type="submit" disabled={busy}>
                {busy ? <LoaderCircle className="spin" size={18} /> : <Mail size={18} />}
                Create invitation
              </button>
            </form>
          )
        ) : null}

        {sheet === "contribution" ? (
          <form
            className="sheet-body"
            onSubmit={async (event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const person = String(data.get("person") ?? profileName);
              const amount = Number(data.get("amount") ?? 0);
              const recordDate = String(data.get("date") ?? "");
              const contributionType = String(
                data.get("contributionType") ?? "Family contribution",
              );
              const note = String(data.get("note") ?? "").trim();
              await addItem({
                kind: "Contribution",
                title: `${person} contributed`,
                detail: note
                  ? `${contributionType} · ${note}`
                  : contributionType,
                amount,
                recordDate,
                person,
                status: "complete",
              });
            }}
          >
            <Field label="Who contributed?">
              <select
                name="person"
                defaultValue={
                  members.find((member) => member.name === profileName)?.name ??
                  members[0]?.name
                }
              >
                {members.map((member) => (
                  <option key={member.id} value={member.name}>{member.name}</option>
                ))}
              </select>
            </Field>
            <div className="field-grid">
              <Field label="Amount">
                <div className="input-prefix">
                  <span>$</span>
                  <input name="amount" type="number" min="0.01" max="999999.99" step="0.01" required />
                </div>
              </Field>
              <Field label="Date">
                <input name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required />
              </Field>
            </div>
            <Field label="Contribution type">
              <select name="contributionType" defaultValue="Reimbursement">
                <option>Reimbursement</option>
                <option>Shared family contribution</option>
                <option>Direct care purchase</option>
                <option>Other support</option>
              </select>
            </Field>
            <Field label="What was it for?">
              <input name="note" maxLength={500} placeholder="Groceries, respite care, or shared costs" />
            </Field>
            <button className="button button--primary button--full" type="submit" disabled={busy}>
              {busy ? <LoaderCircle className="spin" size={18} /> : <HandCoins size={18} />}
              Save contribution
            </button>
          </form>
        ) : null}

        {sheet === "settings" ? (
          <div className="sheet-body">
            <section className="settings-card">
              <ShieldCheck size={22} />
              <div>
                <strong>Privacy-first beta</strong>
                <p>
                  Receipts are read in your browser. Private records and receipt
                  images are only available to authenticated members of this
                  care circle.
                </p>
              </div>
            </section>
            <section className="settings-list">
              <div><span>Medical data</span><strong>Not requested</strong></div>
              <div><span>Advertising</span><strong>None</strong></div>
              <div><span>Payments</span><strong>Off for beta</strong></div>
              <div><span>AI receipt reading</span><strong>On-device</strong></div>
            </section>
            <section className="account-controls" aria-labelledby="account-data-heading">
              <div>
                <strong id="account-data-heading">Your data</strong>
                <p>
                  Download a portable JSON copy of this care circle, including
                  its records and private receipt references.
                </p>
              </div>
              <button
                className="button button--quiet button--full"
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setActionError("");
                  try {
                    await onExportData();
                  } catch (exportError) {
                    setActionError(
                      exportError instanceof Error
                        ? exportError.message
                        : "We couldn’t export your data.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? <LoaderCircle className="spin" size={18} /> : <Download size={18} />}
                Download data
              </button>
            </section>
            {!isDemo ? (
              <section className="account-controls account-controls--danger">
                <div>
                  <strong>Delete account</strong>
                  <p>
                    Permanently removes your account, records you created,
                    owned care circles, and associated receipt files.
                  </p>
                </div>
                {!deleteAccountOpen ? (
                  <button
                    className="button button--danger-text button--full"
                    type="button"
                    onClick={() => setDeleteAccountOpen(true)}
                  >
                    <Trash2 size={18} /> Delete my account
                  </button>
                ) : (
                  <div className="danger-confirm">
                    <strong>This cannot be undone</strong>
                    <span>Type DELETE to confirm permanent account deletion.</span>
                    <input
                      value={deletePhrase}
                      onChange={(event) => setDeletePhrase(event.target.value)}
                      aria-label="Type DELETE to confirm"
                      autoComplete="off"
                    />
                    <div>
                      <button className="button button--quiet" type="button" onClick={() => {
                        setDeleteAccountOpen(false);
                        setDeletePhrase("");
                      }}>Cancel</button>
                      <button
                        className="button button--danger"
                        type="button"
                        disabled={busy || deletePhrase !== "DELETE"}
                        onClick={async () => {
                          setBusy(true);
                          setActionError("");
                          try {
                            await onDeleteAccount();
                          } catch (deleteError) {
                            setActionError(
                              deleteError instanceof Error
                                ? deleteError.message
                                : "We couldn’t delete your account.",
                            );
                            setBusy(false);
                          }
                        }}
                      >
                        {busy ? <LoaderCircle className="spin" size={18} /> : <Trash2 size={18} />}
                        Delete permanently
                      </button>
                    </div>
                  </div>
                )}
              </section>
            ) : (
              <p className="muted-note">This is a sample workspace, so no account data is stored.</p>
            )}
            {actionError ? <p className="form-error" role="alert">{actionError}</p> : null}
            <p className="legal-copy">
              TendTally is a family documentation tool. It is not a medical
              record system and does not provide medical, legal, or tax advice.
            </p>
          </div>
        ) : null}
      </section>
    </div>
  );
}

function normalizeReceiptDate(value: string) {
  if (!value) return new Date().toISOString().slice(0, 10);
  const match = value.match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/);
  if (!match) return new Date().toISOString().slice(0, 10);
  const year = match[3].length === 2 ? `20${match[3]}` : match[3];
  return `${year}-${match[1].padStart(2, "0")}-${match[2].padStart(2, "0")}`;
}

function dateAtExistingTime(date: string, existing?: string) {
  const parsed = existing ? new Date(existing) : new Date();
  const hours = Number.isNaN(parsed.getTime()) ? 12 : parsed.getHours();
  const minutes = Number.isNaN(parsed.getTime()) ? 0 : parsed.getMinutes();
  const next = new Date(`${date}T00:00:00`);
  next.setHours(hours, minutes, 0, 0);
  return next.toISOString();
}

export function TendTallyApp() {
  const [session, setSession] = useState<Session | null>(null);
  const [isDemo, setIsDemo] = useState(false);
  const [authResolved, setAuthResolved] = useState(!isSupabaseConfigured());
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [workspaceChecked, setWorkspaceChecked] = useState(false);
  const [appError, setAppError] = useState("");
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [activeView, setActiveView] = useState<View>("home");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [selectedItem, setSelectedItem] = useState<TimelineItem | null>(null);
  const [timeline, setTimeline] = useState<TimelineItem[]>(seededTimeline);
  const [members, setMembers] = useState<Member[]>(seededMembers);
  const configured = isSupabaseConfigured();
  const inviteHandled = useRef(false);

  useEffect(() => {
    if (!mobileMenu) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusFrame = window.requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>(".mobile-drawer--open button")
        ?.focus();
    });
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileMenu(false);
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(
        document.querySelectorAll<HTMLElement>(
          ".mobile-drawer--open button:not(:disabled), .mobile-drawer--open a[href]",
        ),
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, [mobileMenu]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthResolved(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      setAuthResolved(true);
      if (event === "PASSWORD_RECOVERY") setPasswordRecovery(true);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  const refreshWorkspace = async (activeSession = session) => {
    if (!activeSession) return;
    setWorkspaceLoading(true);
    setAppError("");
    try {
      if (!inviteHandled.current) {
        inviteHandled.current = true;
        const inviteToken = new URLSearchParams(window.location.search).get("invite");
        if (inviteToken && inviteToken !== "sample-preview") {
          await acceptInvitation(inviteToken);
          window.history.replaceState({}, "", window.location.pathname);
        }
      }
      const nextWorkspace = await loadWorkspace(activeSession);
      setWorkspace(nextWorkspace);
      if (nextWorkspace) {
        setTimeline(nextWorkspace.timeline);
        setMembers(nextWorkspace.members);
      } else {
        setTimeline([]);
        setMembers([]);
      }
    } catch (loadError) {
      setAppError(
        loadError instanceof Error
          ? loadError.message
          : "We couldn’t open your care circle.",
      );
    } finally {
      setWorkspaceChecked(true);
      setWorkspaceLoading(false);
    }
  };

  useEffect(() => {
    if (!session || isDemo) return;
    void Promise.resolve().then(() => refreshWorkspace(session));
    // A new session is the only trigger; mutations update the local view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, isDemo]);

  const authenticated = isDemo || Boolean(session);
  const circleName = isDemo
    ? "Mom’s care"
    : workspace?.circleName ?? "Your care circle";
  const recipientName = isDemo
    ? "Evelyn R."
    : workspace?.recipientName ?? "Care recipient";
  const profileName = isDemo
    ? "Angela Rivera"
    : workspace?.profileName ||
      String(session?.user.user_metadata?.full_name ?? "").trim() ||
      session?.user.email?.split("@")[0] ||
      "Caregiver";

  async function signOut() {
    if (!isDemo) {
      await getSupabaseBrowserClient()?.auth.signOut();
    }
    setSession(null);
    setIsDemo(false);
    setActiveView("home");
    setTimeline(seededTimeline);
    setMembers(seededMembers);
    setWorkspace(null);
    setWorkspaceChecked(false);
    setAppError("");
    setPasswordRecovery(false);
    inviteHandled.current = false;
  }

  async function persistItem(item: TimelineItem) {
    if (isDemo) return;
    if (!session || !workspace?.circleId) {
      throw new Error("Open a care circle before adding a record.");
    }
    const client = getSupabaseBrowserClient();
    if (!client) throw new Error("The TendTally beta database is not configured.");

    if (item.kind === "Care session" || item.kind === "Mileage") {
      const startedAt =
        item.startedAt ??
        (item.recordDate
          ? new Date(`${item.recordDate}T12:00:00`).toISOString()
          : new Date().toISOString());
      const { error } = await client.from("activities").insert({
        id: item.id,
        circle_id: workspace.circleId,
        recipient_id: workspace.recipientId,
        created_by: session.user.id,
        activity_type: item.title,
        started_at: startedAt,
        ended_at: item.endedAt ?? null,
        duration_minutes: item.durationMinutes ?? null,
        miles: item.miles ?? null,
        odometer_start: item.odometerStart ?? null,
        odometer_end: item.odometerEnd ?? null,
        notes: item.notes || item.detail,
        source: item.source ?? "manual",
      });
      if (error) throw error;
      return;
    }

    if (item.kind === "Expense") {
      const { error } = await client.from("expenses").insert({
        id: item.id,
        circle_id: workspace.circleId,
        recipient_id: workspace.recipientId,
        created_by: session.user.id,
        merchant: item.title,
        expense_date:
          item.recordDate || new Date().toISOString().slice(0, 10),
        amount: item.amount ?? 0,
        category: item.category ?? "Other",
        paid_by: session.user.id,
        notes: item.notes || item.detail,
        receipt_path: null,
        status: item.expenseStatus ?? "unreimbursed",
        reimbursed_amount: item.reimbursedAmount ?? 0,
      });
      if (error) throw error;
      return;
    }

    if (item.kind === "Help request") {
      const { error } = await client.from("help_requests").insert({
        id: item.id,
        circle_id: workspace.circleId,
        created_by: session.user.id,
        task: item.title,
        details: item.notes || item.detail,
        requested_for: item.requestedFor ?? null,
        status: "open",
      });
      if (error) throw error;
      return;
    }

    if (item.kind === "Contribution") {
      const contributor = members.find((member) => member.name === item.person);
      const { error } = await client.from("contributions").insert({
        id: item.id,
        circle_id: workspace.circleId,
        contributor_id: contributor?.id ?? session.user.id,
        recorded_by: session.user.id,
        amount: item.amount ?? 0,
        contribution_date:
          item.recordDate || new Date().toISOString().slice(0, 10),
        note: item.detail,
      });
      if (error) throw error;
    }
  }

  function adjustMemberTotals(
    previous: TimelineItem,
    next?: TimelineItem,
  ) {
    const tracked = new Set<ActivityKind>(["Expense", "Contribution"]);
    if (!tracked.has(previous.kind) && (!next || !tracked.has(next.kind))) return;
    setMembers((currentMembers) =>
      currentMembers.map((member) => {
        const removed =
          tracked.has(previous.kind) && previous.person === member.name
            ? previous.amount ?? 0
            : 0;
        const added =
          next && tracked.has(next.kind) && next.person === member.name
            ? next.amount ?? 0
            : 0;
        return {
          ...member,
          contributed:
            Math.round(
              Math.max(member.contributed - removed + added, 0) * 100,
            ) / 100,
        };
      }),
    );
  }

  async function updateItem(
    previous: TimelineItem,
    next: TimelineItem,
  ) {
    if (!isDemo) {
      if (!session || !workspace?.circleId) {
        throw new Error("Open a care circle before updating a record.");
      }
      const client = getSupabaseBrowserClient();
      if (!client) throw new Error("The TendTally beta database is not configured.");
      let error: { message: string } | null = null;
      if (previous.kind === "Care session" || previous.kind === "Mileage") {
        ({ error } = await client
          .from("activities")
          .update({
            activity_type: next.title,
            started_at: next.startedAt,
            ended_at: next.endedAt ?? null,
            duration_minutes: next.durationMinutes ?? null,
            miles: next.miles ?? null,
            odometer_start: next.odometerStart ?? null,
            odometer_end: next.odometerEnd ?? null,
            notes: next.notes || null,
          })
          .eq("id", previous.id)
          .eq("circle_id", workspace.circleId));
      } else if (previous.kind === "Expense") {
        const payer =
          members.find((member) => member.name === next.person)?.id ??
          session.user.id;
        ({ error } = await client
          .from("expenses")
          .update({
            merchant: next.title,
            expense_date: next.recordDate,
            amount: next.amount,
            category: next.category,
            paid_by: payer,
            notes: next.notes || null,
            status: next.expenseStatus,
            reimbursed_amount: next.reimbursedAmount ?? 0,
          })
          .eq("id", previous.id)
          .eq("circle_id", workspace.circleId));
      } else if (previous.kind === "Contribution") {
        const contributor =
          members.find((member) => member.name === next.person)?.id ??
          session.user.id;
        ({ error } = await client
          .from("contributions")
          .update({
            contributor_id: contributor,
            amount: next.amount,
            contribution_date: next.recordDate,
            note: next.notes || null,
          })
          .eq("id", previous.id)
          .eq("circle_id", workspace.circleId));
      } else {
        ({ error } = await client
          .from("help_requests")
          .update({
            task: next.title,
            details: next.notes || null,
            requested_for: next.requestedFor ?? null,
            status: next.status === "complete" ? "completed" : "open",
          })
          .eq("id", previous.id)
          .eq("circle_id", workspace.circleId));
      }
      if (error) throw new Error(error.message);
    }
    adjustMemberTotals(previous, next);
    setTimeline((items) =>
      items.map((item) => (item.id === previous.id ? next : item)),
    );
  }

  async function deleteItem(item: TimelineItem) {
    if (!isDemo) {
      if (!workspace?.circleId) {
        throw new Error("Open a care circle before deleting a record.");
      }
      const client = getSupabaseBrowserClient();
      if (!client) throw new Error("The TendTally beta database is not configured.");
      const table =
        item.kind === "Expense"
          ? "expenses"
          : item.kind === "Contribution"
            ? "contributions"
            : item.kind === "Help request"
              ? "help_requests"
              : "activities";
      const { data: deletedRecord, error } = await client
        .from(table)
        .delete()
        .eq("id", item.id)
        .eq("circle_id", workspace.circleId)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!deletedRecord) {
        throw new Error("This record could not be deleted. Refresh and try again.");
      }
      if (item.kind === "Expense" && item.receiptPath) {
        const { error: receiptError } = await client.storage
          .from("receipts")
          .remove([item.receiptPath]);
        if (receiptError) {
          throw new Error(
            "The expense was deleted, but its receipt cleanup needs attention.",
          );
        }
      }
    }
    adjustMemberTotals(item);
    setTimeline((items) => items.filter((record) => record.id !== item.id));
  }

  async function viewReceipt(item: TimelineItem) {
    if (isDemo || !item.receiptPath) {
      throw new Error(
        isDemo
          ? "The sample receipt demonstrates the workflow; no personal image is stored."
          : "This expense does not have a receipt image.",
      );
    }
    const client = getSupabaseBrowserClient();
    if (!client) throw new Error("The TendTally beta database is not configured.");
    const receiptWindow = window.open("about:blank", "_blank");
    if (receiptWindow) receiptWindow.opener = null;
    const { data, error } = await client.storage
      .from("receipts")
      .createSignedUrl(item.receiptPath, 60);
    if (error) {
      receiptWindow?.close();
      throw error;
    }
    if (!isTrustedSupabaseUrl(data.signedUrl)) {
      receiptWindow?.close();
      throw new Error("The receipt link could not be verified.");
    }
    if (receiptWindow) {
      receiptWindow.location.replace(data.signedUrl);
    } else {
      window.location.assign(data.signedUrl);
    }
  }

  async function exportData() {
    const exportValue =
      isDemo || !session || !workspace?.circleId
        ? {
            format: "TendTally sample care-circle export",
            version: 1,
            exportedAt: new Date().toISOString(),
            circle: { name: circleName, recipient: recipientName },
            members,
            records: timeline,
          }
        : await exportWorkspaceData(session, workspace.circleId);
    const blob = new Blob([JSON.stringify(exportValue, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `tendtally-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  async function deleteAccount() {
    if (isDemo) return;
    await deleteCurrentAccount();
    await signOut();
  }

  const currentPage = useMemo(() => {
    if (activeView === "activity") {
      return <CareLog timeline={timeline} onAdd={() => setSheet("timer")} onSelect={setSelectedItem} />;
    }
    if (activeView === "expenses") {
      return <Expenses timeline={timeline} isDemo={isDemo} onScan={() => setSheet("expense")} onSelect={setSelectedItem} />;
    }
    if (activeView === "family") {
      return <Family members={members} timeline={timeline} isDemo={isDemo} circleName={circleName} onInvite={() => setSheet("invite")} onHelp={() => setSheet("help")} onContribution={() => setSheet("contribution")} />;
    }
    if (activeView === "reports") {
      return <Reports timeline={timeline} recipientName={recipientName} circleName={circleName} profileName={profileName} members={members} isDemo={isDemo} />;
    }
    return <Overview timeline={timeline} members={members} profileName={profileName} isDemo={isDemo} onOpenSheet={setSheet} onNavigate={setActiveView} onSelect={setSelectedItem} />;
  }, [activeView, circleName, isDemo, members, profileName, recipientName, timeline]);

  if (!authResolved) return <LoadingScreen message="Checking your secure session…" />;
  if (!authenticated) {
    return (
      <AuthScreen
        onEnterDemo={() => {
          setIsDemo(true);
          setTimeline(seededTimeline);
          setMembers(seededMembers);
        }}
        onAuthenticated={setSession}
      />
    );
  }

  if (!isDemo && session && workspaceLoading && !workspaceChecked) {
    return <LoadingScreen />;
  }

  if (!isDemo && session && passwordRecovery) {
    return (
      <PasswordRecoveryScreen
        onComplete={() => setPasswordRecovery(false)}
        onSignOut={signOut}
      />
    );
  }

  if (!isDemo && session && workspaceChecked && !workspace && !appError) {
    return (
      <OnboardingScreen
        session={session}
        onComplete={() => refreshWorkspace(session)}
        onSignOut={signOut}
      />
    );
  }

  if (!isDemo && appError && !workspace) {
    return (
      <main className="loading-screen">
        <Brand />
        <ShieldCheck size={28} />
        <h1>We couldn’t open your care circle.</h1>
        <p>{appError}</p>
        <button className="button button--primary" onClick={() => void refreshWorkspace(session)}>
          Try again
        </button>
        <button className="text-button" onClick={() => void signOut()}>Sign out</button>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <div
        className={mobileMenu ? "mobile-drawer mobile-drawer--open" : "mobile-drawer"}
        role={mobileMenu ? "dialog" : undefined}
        aria-modal={mobileMenu ? "true" : undefined}
        aria-label={mobileMenu ? "Navigation menu" : undefined}
        aria-hidden={!mobileMenu}
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) setMobileMenu(false);
        }}
      >
        <AppSidebar
          active={activeView}
          onNavigate={setActiveView}
          onClose={() => setMobileMenu(false)}
          circleName={circleName}
          recipientName={recipientName}
          onSettings={() => {
            setSheet("settings");
            setMobileMenu(false);
          }}
        />
      </div>
      <div className="desktop-sidebar">
        <AppSidebar
          active={activeView}
          onNavigate={setActiveView}
          circleName={circleName}
          recipientName={recipientName}
          onSettings={() => setSheet("settings")}
        />
      </div>
      <div className="app-main">
        <AppHeader
          isDemo={isDemo || !configured}
          onMenu={() => setMobileMenu(true)}
          onSignOut={signOut}
          circleName={circleName}
          profileName={profileName}
        />
        <main className="app-content">
          {appError ? <p className="app-error" role="alert">{appError}</p> : null}
          {currentPage}
        </main>
      </div>

      <nav className="bottom-nav" aria-label="Mobile navigation">
        {navigation.slice(0, 5).map(({ id, label, icon: Icon }) => (
          <button key={id} className={activeView === id ? "bottom-nav__item bottom-nav__item--active" : "bottom-nav__item"} onClick={() => setActiveView(id)}>
            <Icon size={19} />
            <span>{label === "Overview" ? "Home" : label}</span>
          </button>
        ))}
      </nav>
      {activeView !== "expenses" ? (
        <button className="mobile-fab" onClick={() => setSheet("timer")} aria-label="Add care record"><Plus size={23} /></button>
      ) : null}

      <ActionSheet
        sheet={sheet}
        onClose={() => setSheet(null)}
        onAddTimeline={(item) => {
          setTimeline((items) => [item, ...items]);
          if (item.kind === "Expense" && item.amount) {
            setMembers((currentMembers) =>
              currentMembers.map((member) =>
                member.name === item.person
                  ? {
                      ...member,
                      contributed: member.contributed + (item.amount ?? 0),
                    }
                  : member,
              ),
            );
          }
          if (item.kind === "Contribution" && item.amount && item.person) {
            setMembers((currentMembers) =>
              currentMembers.map((member) =>
                member.name === item.person
                  ? {
                      ...member,
                      contributed: member.contributed + (item.amount ?? 0),
                    }
                  : member,
              ),
            );
          }
        }}
        onPersistItem={persistItem}
        onExportData={exportData}
        onDeleteAccount={deleteAccount}
        session={session}
        isDemo={isDemo}
        circleId={workspace?.circleId ?? null}
        recipientId={workspace?.recipientId ?? null}
        recipientName={recipientName}
        profileName={profileName}
        members={members}
        timeline={timeline}
      />
      <RecordSheet
        key={selectedItem?.id ?? "closed-record"}
        item={selectedItem}
        canManage={
          isDemo ||
          workspace?.currentRole === "Owner" ||
          selectedItem?.createdBy === session?.user.id
        }
        members={members}
        onClose={() => setSelectedItem(null)}
        onSave={updateItem}
        onDelete={deleteItem}
        onViewReceipt={viewReceipt}
      />
    </div>
  );
}
