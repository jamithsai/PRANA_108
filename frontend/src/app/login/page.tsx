"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Ambulance, Hospital, LockKey, ShieldCheck, SignIn, UserPlus } from "@phosphor-icons/react";
import { CartographyBackdrop } from "@/components/ui/CartographyBackdrop";
import { CartographyNav } from "@/components/ui/CartographyNav";
import { pranaApi } from "@/lib/api";
import { DEMO_ACCOUNTS, useAuth, type UserRole } from "@/lib/auth";
import type { HospitalOut } from "@/lib/types";

function homeForRole(role: UserRole): string {
  if (role === "hospital_er") return "/hospital";
  if (role === "ambulance_108") return "/dispatch";
  return "/hospital";
}

export default function LoginPage() {
  const router = useRouter();
  const { user, login, register, logout } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<"ambulance_108" | "hospital_er">("hospital_er");
  const [hospitalId, setHospitalId] = useState("hosp-aiims-bbsr");
  const [hospitals, setHospitals] = useState<HospitalOut[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    pranaApi
      .listHospitals()
      .then((rows) => {
        setHospitals(rows);
        if (rows[0]?.id) setHospitalId(rows[0].id);
      })
      .catch(() => {
        // non-blocking
      });
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const authed =
        mode === "login"
          ? await login(email, password)
          : await register({
              email,
              password,
              full_name: fullName,
              role,
              hospital_id: role === "hospital_er" ? hospitalId : null,
            });
      router.push(homeForRole(authed.role));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  };

  const quickLogin = async (demoEmail: string, demoPassword: string) => {
    setBusy(true);
    setError(null);
    try {
      const authed = await login(demoEmail, demoPassword);
      router.push(homeForRole(authed.role));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        background:
          "linear-gradient(140deg, #C9D1CE 0%, #B9C5C2 48%, #D2CEC6 100%)",
        color: "#1B2321",
        fontFamily: "var(--font-outfit), system-ui, sans-serif",
      }}
      className="relative min-h-[100dvh] flex flex-col overflow-x-hidden pb-12"
    >
      <CartographyBackdrop />
      <CartographyNav />
      <main className="relative z-10 mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
          {/* Auth Form */}
          <section className="rounded-3xl border border-[#1B2321]/14 bg-[#F2F0EA] p-6 sm:p-8 shadow-[0_18px_40px_-24px_rgba(27,35,33,0.28)]">
            <div className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#3B6E82]">
              <LockKey className="h-4 w-4" weight="bold" />
              <span>PRANA-108 Role Access Portal</span>
            </div>
            <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold text-[#1B2321]">
              {mode === "login" ? "Responder & Hospital Sign In" : "Register Responder / ER Account"}
            </h1>
            <p className="mt-1.5 text-sm text-[#4A5854]">
              General citizens do <strong>not</strong> need a login to report a crash, access Field Aid, or track live 108 ambulances. Sign in only for <strong>108 crew command</strong> or <strong>Hospital Trauma ER</strong> access.
            </p>

            {user && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#447A68]/35 bg-[#447A68]/10 px-4 py-3 text-xs text-[#224A3C]">
                <span>
                  Signed in as <strong>{user.full_name}</strong> ({user.role})
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => router.push(homeForRole(user.role))}
                    className="rounded-full bg-[#447A68] px-3 py-1 font-bold text-white"
                  >
                    Open Portal
                  </button>
                  <button
                    type="button"
                    onClick={logout}
                    className="rounded-full border border-[#1B2321]/20 bg-white px-3 py-1 font-semibold text-[#1B2321]"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            )}

            <div className="mt-5 inline-flex rounded-full border border-[#1B2321]/14 bg-[#E4E7E3] p-1">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition ${
                  mode === "login"
                    ? "bg-[#1B2321] text-[#F2F0EA]"
                    : "text-[#4A5854] hover:text-[#1B2321]"
                }`}
              >
                <SignIn className="h-3.5 w-3.5" weight="bold" />
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition ${
                  mode === "register"
                    ? "bg-[#1B2321] text-[#F2F0EA]"
                    : "text-[#4A5854] hover:text-[#1B2321]"
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" weight="bold" />
                Register
              </button>
            </div>

            {error && (
              <div className="mt-4 rounded-xl border border-[#C96452]/40 bg-[#C96452]/12 px-4 py-2.5 text-xs font-semibold text-[#8E3222]">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {mode === "register" && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#1B2321]">
                      Account Role
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setRole("hospital_er")}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                          role === "hospital_er"
                            ? "border-[#1B2321] bg-[#1B2321] text-[#F2F0EA]"
                            : "border-[#1B2321]/18 bg-white text-[#1B2321]"
                        }`}
                      >
                        <Hospital className="h-4 w-4" weight="bold" />
                        Hospital Trauma ER
                      </button>
                      <button
                        type="button"
                        onClick={() => setRole("ambulance_108")}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                          role === "ambulance_108"
                            ? "border-[#1B2321] bg-[#1B2321] text-[#F2F0EA]"
                            : "border-[#1B2321]/18 bg-white text-[#1B2321]"
                        }`}
                      >
                        <Ambulance className="h-4 w-4" weight="bold" />
                        108 Ambulance Crew
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#1B2321]">
                      Full Name / Desk Name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Dr. S. Das — Trauma ER Desk"
                      className="w-full rounded-xl border border-[#1B2321]/20 bg-white px-3.5 py-2.5 text-sm text-[#1B2321] outline-none focus:border-[#447A68]"
                    />
                  </div>
                  {role === "hospital_er" && (
                    <div>
                      <label className="mb-1 block text-xs font-bold text-[#1B2321]">
                        Assigned Hospital (scoped access)
                      </label>
                      <select
                        value={hospitalId}
                        onChange={(e) => setHospitalId(e.target.value)}
                        className="w-full rounded-xl border border-[#1B2321]/20 bg-white px-3.5 py-2.5 text-sm text-[#1B2321] outline-none focus:border-[#447A68]"
                      >
                        {hospitals.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold text-[#1B2321]">
                  Work Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="er.aiims@prana108.in"
                  className="w-full rounded-xl border border-[#1B2321]/20 bg-white px-3.5 py-2.5 text-sm text-[#1B2321] outline-none focus:border-[#447A68]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#1B2321]">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={mode === "register" ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "register" ? "At least 8 characters" : "••••••••"}
                  className="w-full rounded-xl border border-[#1B2321]/20 bg-white px-3.5 py-2.5 text-sm text-[#1B2321] outline-none focus:border-[#447A68]"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-full bg-[#1B2321] py-3 text-sm font-bold text-[#F2F0EA] transition hover:bg-[#2F3B38] disabled:opacity-60"
              >
                {busy
                  ? "Verifying..."
                  : mode === "login"
                    ? "Sign In"
                    : "Create Scoped Account"}
              </button>
            </form>
          </section>

          {/* Demo Accounts + Access Matrix */}
          <aside className="space-y-4">
            <div className="rounded-3xl border border-[#1B2321]/14 bg-[#1B2321] p-6 text-[#F2F0EA] shadow-[0_18px_40px_-24px_rgba(27,35,33,0.4)]">
              <div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#7DC4AC]">
                <ShieldCheck className="h-4 w-4" weight="bold" />
                <span>Quick Demo Sign-In (Evaluators)</span>
              </div>
              <div className="mt-4 space-y-2.5">
                {DEMO_ACCOUNTS.map((acct) => (
                  <button
                    key={acct.email}
                    type="button"
                    disabled={busy}
                    onClick={() => quickLogin(acct.email, acct.password)}
                    className="flex w-full items-center justify-between gap-3 rounded-2xl border border-white/14 bg-white/8 px-4 py-3 text-left transition hover:bg-white/14 disabled:opacity-60"
                  >
                    <div>
                      <div className="text-sm font-bold text-white">
                        {acct.label}
                      </div>
                      <div className="text-xs text-[#C9D1CE]">{acct.scope}</div>
                      <div className="mt-0.5 font-mono text-[10px] text-[#7DC4AC]">
                        {acct.email}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-white/12 px-2.5 py-1 font-mono text-[9px] font-bold text-white">
                      {acct.badge}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border border-[#1B2321]/14 bg-[#F2F0EA] p-5 text-xs text-[#3C4B47]">
              <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#4A5854]">
                Role Access Policy
              </div>
              <ul className="mt-2.5 space-y-1.5">
                <li>
                  <strong className="text-[#1B2321]">Public (no login):</strong>{" "}
                  Overview, Field Aid reporting/tests, Eval Lab, read-only 108
                  live tracking (patient PII redacted).
                </li>
                <li>
                  <strong className="text-[#1B2321]">108 Ambulance Crew:</strong>{" "}
                  Unlocks dispatch actions, ambulance step &amp; demo reset on{" "}
                  <code>/dispatch</code>.
                </li>
                <li>
                  <strong className="text-[#1B2321]">Hospital ER:</strong>{" "}
                  Unlocks <code>/hospital</code> MIST cards &amp; readiness
                  toggles scoped strictly to their assigned hospital.
                </li>
              </ul>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
