import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import logo from "../../public/Images/logo.png";
import {
  Shield,
  User,
  Sparkles,
  ArrowRight,
  AlertTriangle,
  Eye,
  EyeOff,
} from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import {
  DEFAULT_ADMIN_EMAIL,
  DEFAULT_ADMIN_PASSWORD,
  normalizeAdminIdentifier,
  resolveLocalLoginUser,
} from "@/lib/bootstrap.functions";
import { syncLocalUser } from "@/integrations/supabase/local-db";

const EMPLOYEE_EMAIL = "employee@bi-tracker.local";

const authSearchSchema = z.object({
  deactivated: z.string().optional(),
});

export const Route = createFileRoute("/auth")({
  validateSearch: (search) => authSearchSchema.parse(search),
  head: () => ({
    meta: [
      { title: "Employee Sign in — BI Tracker" },
      {
        name: "description",
        content:
          "Sign in to BI Tracker to clock your shift and log your hourly work.",
      },
      { property: "og:title", content: "Employee Sign in — BI Tracker" },
      {
        property: "og:description",
        content: "Employee time tracking and hourly reporting.",
      },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [identifier, setIdentifier] = useState(EMPLOYEE_EMAIL);
  const [password, setPassword] = useState(DEFAULT_ADMIN_PASSWORD);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(async ({ data }: { data: any }) => {
      if (mounted && data?.session?.user) {
        // Verify account is active before auto-redirecting
        const { data: profile } = await supabase
          .from("profiles")
          .select("is_active")
          .eq("id", data.session.user.id)
          .maybeSingle();

        if (profile && profile.is_active === false) {
          await supabase.auth.signOut();
          return;
        }

        setTimeout(() => navigate({ to: "/dashboard", replace: true }), 0);
      }
    });
    return () => {
      mounted = false;
    };
  }, [navigate]);

  async function performLogin(loginIdentifier: string, loginPass: string) {
    setBusy(true);
    try {
      const normalizedIdentifier = normalizeAdminIdentifier(loginIdentifier);
      const loginEmail = normalizedIdentifier || loginIdentifier;
      const finalPassword = loginPass || DEFAULT_ADMIN_PASSWORD;

      let { data, error } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password: finalPassword,
      });

      const isLocalhost =
        typeof window !== "undefined" &&
        (window.location.hostname === "localhost" ||
          window.location.hostname === "127.0.0.1");
      if (error && isLocalhost) {
        const localUser = await resolveLocalLoginUser({
          data: { email: loginEmail, password: finalPassword },
        });
        if (localUser) {
          syncLocalUser({ ...localUser, password: finalPassword });
          ({ data, error } = await supabase.auth.signInWithPassword({
            email: loginEmail,
            password: finalPassword,
          }));
        }
      }

      if (error || !data.session) {
        toast.error(error?.message || "Could not sign in.");
        return;
      }

      // Verify if account has been deactivated
      const { data: profile } = await supabase
        .from("profiles")
        .select("is_active, full_name")
        .eq("id", data.session.user.id)
        .maybeSingle();

      if (profile && profile.is_active === false) {
        await supabase.auth.signOut();
        toast.error(
          "Your account has been deactivated. Please contact your administrator.",
          {
            duration: 7000,
          },
        );
        return;
      }

      if (data.session?.access_token && typeof document !== "undefined") {
        document.cookie = `sb-access-token=${encodeURIComponent(data.session.access_token)}; path=/; max-age=604800; SameSite=Lax`;
      }

      toast.success(
        `Signed in as ${profile?.full_name || data.user?.user_metadata?.full_name || loginEmail}`,
      );

      // Query assigned role from user_roles table
      const { data: roleRow } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", data.user.id);

      const hasAdminRole = (roleRow ?? []).some((r: any) => r.role === "admin");
      const hasSubAdminRole = (roleRow ?? []).some(
        (r: any) => r.role === "sub_admin",
      );
      const isDefaultAdmin =
        loginEmail.trim().toLowerCase() === DEFAULT_ADMIN_EMAIL.toLowerCase();

      if (hasAdminRole || isDefaultAdmin) {
        navigate({ to: "/admin", replace: true });
      } else if (hasSubAdminRole) {
        navigate({ to: "/project", replace: true });
      } else {
        navigate({ to: "/dashboard", replace: true });
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not sign in.";
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    await performLogin(identifier, password);
  }

  return (
    <div
      className="relative isolate flex min-h-dvh items-center justify-center overflow-hidden bg-slate-950 bg-cover bg-center px-4 py-3 sm:px-6 sm:py-4 lg:px-15 lg:py-5"
      style={{
        backgroundImage:
          "linear-gradient(112deg, rgba(5, 16, 31, .88), rgba(5, 16, 31, .68) 52%, rgba(8, 24, 42, .78)), url('https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=2400&q=85')",
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="absolute -left-32 top-[-10rem] size-[30rem] rounded-full bg-cyan-400/20 blur-[120px] animate-pulse motion-reduce:animate-none" />
        <div className="absolute -bottom-48 right-[-8rem] size-[32rem] rounded-full bg-blue-500/20 blur-[130px] animate-pulse [animation-delay:1.5s] motion-reduce:animate-none" />
      </div>

      <div className="relative grid w-full max-w-6xl overflow-hidden rounded-[2rem] border border-white/15 bg-white/10 shadow-[0_32px_100px_-32px_rgba(0,0,0,0.75)] backdrop-blur-xl animate-in fade-in slide-in-from-bottom-3 duration-700 motion-reduce:animate-none lg:grid-cols-[1.05fr_.95fr]">
        <aside className="relative hidden flex-col justify-between overflow-hidden p-8 text-white lg:flex xl:p-10">
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-cyan-400/15 via-transparent to-blue-500/20"
          />
          <div className="relative flex items-center gap-3">
            <span className="grid size-10 place-items-center overflow-hidden rounded-xl bg-white p-1 shadow-lg shadow-black/15">
              <img
                src={logo}
                alt="BI Tracker Logo"
                className="size-full object-contain"
              />
            </span>
            <div>
              <p className="font-display text-base font-semibold tracking-tight">
                BI Tracker
              </p>
              <p className="text-xs text-white/60">Work smarter, together</p>
            </div>
          </div>

          <div className="relative max-w-lg">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-cyan-100 backdrop-blur">
              <Sparkles className="size-3" />
              Your workday, in focus
            </div>
            <h2 className="font-display text-3xl font-semibold leading-[1.12] tracking-tight xl:text-4xl">
              Every hour moves your team forward.
            </h2>
            <p className="mt-4 max-w-md text-sm leading-5 text-white/70">
              Keep your shifts, activity, and team progress together in one
              clear view.
            </p>

            <div className="mt-6 rounded-2xl border border-white/15 bg-slate-950/25 p-4 backdrop-blur-md">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-white/60">
                    A better view of your day
                  </p>
                  <p className="mt-1 text-sm font-medium text-white">
                    Time well tracked
                  </p>
                </div>
                <div className="grid size-10 place-items-center rounded-xl bg-cyan-300/15 text-cyan-200">
                  <Sparkles className="size-5" />
                </div>
              </div>
              <div
                aria-hidden="true"
                className="mt-4 flex h-10 items-end gap-2"
              >
                {[35, 55, 42, 75, 58, 92, 68, 100, 77, 88, 62, 96].map(
                  (height, index) => (
                    <span
                      key={index}
                      className="flex-1 rounded-t-sm bg-gradient-to-t from-cyan-400/35 to-cyan-200/90"
                      style={{
                        height: `${height}%`,
                        opacity: 0.55 + index * 0.035,
                      }}
                    />
                  ),
                )}
              </div>
            </div>
          </div>

          <p className="relative text-xs text-white/50">
            A clearer rhythm for every workday.
          </p>
        </aside>

        <section className="bg-white px-5 py-5 text-slate-900 sm:px-8 sm:py-6 lg:flex lg:items-center lg:px-10 lg:py-7 xl:px-12">
          <div className="mx-auto w-full max-w-md">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 lg:hidden">
                <span className="grid size-8 place-items-center overflow-hidden rounded-lg bg-white p-0.5 shadow-sm ring-1 ring-slate-200">
                  <img
                    src={logo}
                    alt="BI Tracker Logo"
                    className="size-full object-contain"
                  />
                </span>
                <span className="font-display text-sm font-semibold">
                  BI Tracker
                </span>
              </div>
              <span className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-cyan-700/15 bg-cyan-50 px-2.5 py-1 text-[11px] font-semibold text-cyan-800">
                <User className="size-3" />
                Employee Portal
              </span>
            </div>

            <div className="mt-5 lg:mt-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-700">
                Welcome back
              </p>
              <h1 className="mt-1.5 font-display text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
                Employee sign in
              </h1>
              <p className="mt-2 text-sm leading-5 text-slate-500">
                Sign in to clock your shift and keep your hourly activity up to
                date.
              </p>
            </div>

            {search.deactivated === "true" && (
              <div className="mt-4 flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive animate-in fade-in slide-in-from-top-1">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
                <div>
                  <strong className="mb-1 block text-sm font-semibold">
                    Account Deactivated
                  </strong>
                  <span>
                    Your employee account has been deactivated by an
                    administrator. Login access is currently restricted. Please
                    contact your manager or IT administrator to restore access.
                  </span>
                </div>
              </div>
            )}

            <form onSubmit={handleSignIn} className="mt-5 space-y-4">
              <Field
                label="Work Email"
                type="email"
                value={identifier}
                onChange={setIdentifier}
                autoComplete="email"
              />
              <Field
                label="Password"
                type="password"
                value={password}
                onChange={setPassword}
                autoComplete="current-password"
              />
              <button
                type="submit"
                disabled={busy}
                className="group flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-700 to-blue-700 py-3 text-sm font-semibold text-white shadow-lg shadow-cyan-900/15 transition duration-200 hover:-translate-y-0.5 hover:from-cyan-800 hover:to-blue-800 hover:shadow-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-cyan-600/25 disabled:translate-y-0 disabled:opacity-60"
              >
                {busy ? "Signing in…" : "Sign in as Employee"}
                {!busy && (
                  <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                )}
              </button>
            </form>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
              <p className="font-semibold text-slate-800">
                Default Employee credentials
              </p>
              <p className="mt-1.5 break-words leading-5">
                Email:{" "}
                <code className="font-mono text-cyan-800">
                  {EMPLOYEE_EMAIL}
                </code>
                <span className="mx-1.5 text-slate-300">/</span>
                Password:{" "}
                <code className="font-mono text-cyan-800">
                  {DEFAULT_ADMIN_PASSWORD}
                </code>
              </p>
            </div>

            <p className="mt-4 text-center text-[11px] text-slate-400">
              <Shield className="mr-1 inline size-3 align-[-2px]" />
              Secure access to your employee workspace
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  autoComplete,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  autoComplete?: string;
}) {
  const [passwordVisible, setPasswordVisible] = useState(false);
  const isPassword = type === "password";

  return (
    <label className="block">
      <span className="text-[11px] font-semibold tracking-wide text-slate-700">
        {label}
      </span>
      <div className="relative mt-1">
        <input
          required
          type={isPassword && !passwordVisible ? "password" : "text"}
          value={value}
          autoComplete={autoComplete}
          onChange={(e) => onChange(e.target.value)}
          className={`w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition duration-200 placeholder:text-slate-400 hover:border-slate-300 focus:border-cyan-700 focus:ring-4 focus:ring-cyan-700/10 ${
            isPassword ? "pr-10" : ""
          }`}
        />
        {isPassword && (
          <button
            type="button"
            aria-label={passwordVisible ? "Hide password" : "Show password"}
            aria-pressed={passwordVisible}
            onClick={() => setPasswordVisible((visible) => !visible)}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center text-slate-400 transition-colors hover:text-cyan-800"
          >
            {passwordVisible ? (
              <EyeOff className="size-4" />
            ) : (
              <Eye className="size-4" />
            )}
          </button>
        )}
      </div>
    </label>
  );
}
