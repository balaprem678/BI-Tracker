import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  ArrowRight,
  LayoutGrid,
  LockKeyhole,
  Shield,
  ShieldCheck,
  ShieldPlus,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  DEFAULT_ADMIN_EMAIL,
  DEFAULT_ADMIN_PASSWORD,
  DEFAULT_ADMIN_USERNAME,
  createFirstAdmin,
  normalizeAdminIdentifier,
} from "@/lib/bootstrap.functions";

export const Route = createFileRoute("/admin-login")({
  head: () => ({
    meta: [
      { title: "Admin Sign in — BMS (Bharathi Management System)" },
      {
        name: "description",
        content:
          "Sign in to the BMS (Bharathi Management System) Administrator Console.",
      },
      { property: "og:title", content: "Admin Sign in — BMS" },
      {
        property: "og:description",
        content: "Administrator sign in for BMS (Bharathi Management System).",
      },
    ],
  }),
  component: AdminLoginPage,
});

function AdminLoginPage() {
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState(DEFAULT_ADMIN_USERNAME);
  const [email, setEmail] = useState(DEFAULT_ADMIN_EMAIL);
  const [password, setPassword] = useState(DEFAULT_ADMIN_PASSWORD);
  const [fullName, setFullName] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"signin" | "bootstrap">("signin");

  const bootstrapFn = useServerFn(createFirstAdmin);

  useEffect(() => {
    let mounted = true;
    supabase.auth
      .getSession()
      .then(
        async ({
          data,
        }: {
          data: { session: { user: { id: string } } | null };
        }) => {
          if (mounted && data.session?.user?.id) {
            const { data: profile } = await supabase
              .from("profiles")
              .select("is_active")
              .eq("id", data.session.user.id)
              .maybeSingle();

            if (profile?.is_active === false) {
              await supabase.auth.signOut();
              return;
            }

            setTimeout(() => navigate({ to: "/admin", replace: true }), 0);
          }
        },
      );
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

      const { data, error } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password: finalPassword,
      });

      if (error || !data.session) {
        toast.error(error?.message || "Could not sign in.");
        return;
      }

      if (data.session?.access_token && typeof document !== "undefined") {
        document.cookie = `sb-access-token=${encodeURIComponent(data.session.access_token)}; path=/; max-age=604800; SameSite=Lax`;
      }

      // Check profile active status and assigned role in parallel
      const [{ data: profile }, { data: roleRow }] = await Promise.all([
        supabase
          .from("profiles")
          .select("is_active")
          .eq("id", data.user.id)
          .maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", data.user.id),
      ]);

      if (profile?.is_active === false) {
        await supabase.auth.signOut();
        toast.error(
          "Your account has been deactivated. Please contact your administrator.",
          {
            duration: 6000,
          },
        );
        return;
      }

      toast.success(
        `Signed in as ${data.user?.user_metadata?.full_name || loginEmail}`,
      );

      const hasAdminRole = (roleRow ?? []).some(
        (r: { role: string }) => r.role === "admin",
      );
      const hasSubAdminRole = (roleRow ?? []).some(
        (r: { role: string }) => r.role === "sub_admin",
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

  async function handleBootstrap(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await bootstrapFn({ data: { email, password, fullName } });
      if (!res.ok) toast.error(res.message);
      else {
        toast.success(res.message);
        setMode("signin");
      }
    } catch {
      toast.error("Could not create the administrator account.");
    }
    setBusy(false);
  }

  return (
    <main className="admin-login-scene grid-backdrop relative flex min-h-screen items-center justify-center overflow-x-hidden px-4 py-8 sm:px-6">
      <div className="admin-login-orb admin-login-orb-two" aria-hidden="true" />
      <div className="relative z-10 w-full max-w-5xl">
        {/* <header className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface/90 p-4 shadow-sm backdrop-blur">
          <div className="flex items-center gap-2">
            <span className="grid size-9 place-items-center rounded-md bg-primary text-primary-foreground">
              <LayoutGrid className="size-4" />
            </span>
            <div>
              <span className="block font-display text-lg font-semibold leading-tight">
                BMS
              </span>
              <span className="block text-[10px] text-muted-foreground">
                Bharathi Management System
              </span>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
            <Shield className="size-3" />
            Admin Portal
          </span>
        </header> */}

        <div className="admin-login-layout relative z-10 grid w-full max-w-5xl overflow-hidden rounded-3xl border border-border bg-surface shadow-2xl md:grid-cols-[1.05fr_0.95fr]">
          <section className="admin-login-intro relative flex flex-col justify-between overflow-hidden bg-foreground p-7 text-primary-foreground sm:p-10 md:min-h-[650px] md:p-12">
            <div
              className="admin-login-pattern absolute inset-0"
              aria-hidden="true"
            />
            <div
              className="admin-login-orbit absolute -right-20 top-28 size-64 rounded-full border border-primary-foreground/10"
              aria-hidden="true"
            />
            <div
              className="admin-login-orbit admin-login-orbit-delayed absolute -right-8 top-40 size-40 rounded-full border border-primary-foreground/10"
              aria-hidden="true"
            />

            <div className="relative z-10">
              <div className="flex items-center gap-3">
                <span className="grid size-11 place-items-center rounded-xl bg-primary text-primary-foreground shadow-lg shadow-primary/20">
                  <LayoutGrid className="size-5" />
                </span>
                <div>
                  <p className="font-display text-lg font-semibold tracking-tight">
                    BMS
                  </p>
                  <p className="text-xs text-primary-foreground/60">
                    Business intelligence, simplified
                  </p>
                </div>
              </div>
            </div>

            <div className="admin-login-copy relative z-10 mt-12 max-w-md md:mt-0">
              <span className="inline-flex items-center gap-2 rounded-full border border-primary-foreground/15 bg-primary-foreground/5 px-3 py-1.5 text-xs font-medium text-primary-foreground/80">
                <ShieldCheck className="size-3.5 text-primary" />
                Secure administrator access
              </span>
              <h1 className="mt-6 font-display text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl">
                Your business,
                <span className="mt-1 block text-primary"> in focus.</span>
              </h1>
              <p className="mt-5 max-w-sm text-sm leading-6 text-primary-foreground/65 sm:text-base">
                One secure place to oversee payroll, support your people, and
                keep every team moving forward.
              </p>

              <div className="mt-8 flex flex-wrap gap-x-5 gap-y-3 text-xs text-primary-foreground/70">
                <span className="inline-flex items-center gap-2">
                  <LockKeyhole className="size-4 text-primary" />
                  Private &amp; protected
                </span>
                <span className="inline-flex items-center gap-2">
                  <ShieldCheck className="size-4 text-primary" />
                  Admin-only workspace
                </span>
              </div>
            </div>

            <p className="relative z-10 mt-10 text-xs text-primary-foreground/40 md:mt-0">
              BMS <span aria-hidden="true">·</span> A clearer view of
              work
            </p>
          </section>

          <section className="admin-login-form-panel flex items-center justify-center p-6 sm:p-10 md:p-12">
            <div className="w-full max-w-sm">
              <div className="mb-7 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                    Welcome back
                  </p>
                  <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight">
                    {mode === "signin" ? "Admin sign in" : "Create account"}
                  </h2>
                </div>
                <span className="grid size-11 place-items-center rounded-2xl bg-primary/10 text-primary">
                  {mode === "signin" ? (
                    <Shield className="size-5" />
                  ) : (
                    <ShieldPlus className="size-5" />
                  )}
                </span>
              </div>

              <p className="mb-7 text-sm leading-6 text-muted-foreground">
                {mode === "signin"
                  ? "Sign in with your Administrator account to access payroll and team management."
                  : "Add an additional administrator account to your local database."}
              </p>

              {mode === "signin" ? (
                <>
                  <form onSubmit={handleSignIn} className="space-y-5">
                    <Field
                      label="Admin username or email"
                      value={identifier}
                      onChange={setIdentifier}
                      autoComplete="username"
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
                      className="group flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 transition-all hover:-translate-y-0.5 hover:bg-primary/90 hover:shadow-xl hover:shadow-primary/20 disabled:translate-y-0 disabled:opacity-60"
                    >
                      {busy ? "Signing in…" : "Sign in to your account"}
                      {!busy && (
                        <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                      )}
                    </button>
                  </form>

                  {/* <div className="mt-6 rounded-xl border border-border bg-secondary/40 p-4 text-xs leading-5 text-muted-foreground">
                    <p className="font-semibold text-foreground">
                      Default Admin credentials
                    </p>
                    <p className="mt-1.5">
                      Username:{" "}
                      <code className="font-mono text-primary">
                        {DEFAULT_ADMIN_USERNAME}
                      </code>
                      <br />
                      Password:{" "}
                      <code className="font-mono text-primary">
                        {DEFAULT_ADMIN_PASSWORD}
                      </code>
                    </p>
                  </div> */}

                  <button
                    type="button"
                    onClick={() => setMode("bootstrap")}
                    className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-border py-3 text-sm font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-secondary"
                  >
                    <ShieldPlus className="size-4 text-primary" />
                    Create another administrator
                  </button>
                </>
              ) : (
                <form onSubmit={handleBootstrap} className="space-y-5">
                  <Field
                    label="Full name"
                    value={fullName}
                    onChange={setFullName}
                  />
                  <Field
                    label="Work email"
                    type="email"
                    value={email}
                    onChange={setEmail}
                    autoComplete="email"
                  />
                  <Field
                    label="Password (min 8 characters)"
                    type="password"
                    value={password}
                    onChange={setPassword}
                    autoComplete="new-password"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-primary py-3 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 transition-all hover:-translate-y-0.5 hover:bg-primary/90 disabled:translate-y-0 disabled:opacity-60"
                  >
                    {busy ? "Creating…" : "Create administrator"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("signin")}
                    className="w-full py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    Back to sign in
                  </button>
                </form>
              )}

              <div className="mt-7 flex items-center justify-center gap-2 text-xs text-muted-foreground/80">
                <LockKeyhole className="size-3.5" />
                Your sign-in is protected and encrypted
              </div>
            </div>
          </section>
        </div>
      </div>
    </main>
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
  return (
    <label className="block">
      <span className="text-xs uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </span>
      <input
        required
        type={type}
        value={value}
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1.5 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none transition-colors focus:border-primary"
      />
    </label>
  );
}
