"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { LockKey, SignIn, Hospital, Ambulance } from "@phosphor-icons/react";
import { DEMO_ACCOUNTS, useAuth, type UserRole } from "@/lib/auth";

interface RoleGateProps {
  allowedRoles: UserRole[];
  title: string;
  description: string;
  children: ReactNode;
}

export function RoleGate({
  allowedRoles,
  title,
  description,
  children,
}: RoleGateProps) {
  const { user, loading, login, logout } = useAuth();
  const [busyEmail, setBusyEmail] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="mx-auto my-12 w-full max-w-xl rounded-3xl border border-[#1B2321]/14 bg-[#F2F0EA] p-8 text-center">
        <div className="font-mono text-xs font-bold text-[#4A5854]">
          Checking authorization session...
        </div>
      </div>
    );
  }

  if (user && allowedRoles.includes(user.role)) {
    return <>{children}</>;
  }

  const matchingDemos = DEMO_ACCOUNTS.filter((a) =>
    allowedRoles.includes(a.role)
  );

  const handleQuickLogin = async (email: string, password: string) => {
    setBusyEmail(email);
    setErr(null);
    try {
      await login(email, password);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Sign-in failed.");
    } finally {
      setBusyEmail(null);
    }
  };

  return (
    <div className="mx-auto my-10 w-full max-w-2xl rounded-3xl border border-[#1B2321]/16 bg-[#F2F0EA] p-6 sm:p-8 shadow-[0_20px_50px_-24px_rgba(27,35,33,0.28)]">
      <div className="flex items-start gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#1B2321] text-[#E28573]">
          <LockKey className="h-6 w-6" weight="bold" />
        </div>
        <div>
          <div className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[#C96452]">
            Restricted Portal · Role-Based Access
          </div>
          <h1 className="mt-1 text-2xl font-extrabold text-[#1B2321]">
            {title}
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#465752]">
            {description}
          </p>
        </div>
      </div>

      {user && !allowedRoles.includes(user.role) && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#C96452]/35 bg-[#C96452]/10 px-4 py-3 text-xs text-[#7D2E20]">
          <span>
            Signed in as <strong>{user.full_name}</strong> ({user.role}), which
            does not have access to this portal.
          </span>
          <button
            type="button"
            onClick={logout}
            className="rounded-full bg-[#1B2321] px-3 py-1 font-semibold text-[#F2F0EA] cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      )}

      {err && (
        <div className="mt-4 rounded-xl border border-[#C96452]/40 bg-[#C96452]/12 px-4 py-2.5 text-xs font-semibold text-[#8E3222]">
          {err}
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Link
          href="/login"
          className="inline-flex items-center gap-2 rounded-full bg-[#1B2321] px-5 py-2.5 text-sm font-bold text-[#F2F0EA] transition hover:bg-[#2F3B38]"
        >
          <SignIn className="h-4 w-4" weight="bold" />
          <span>Sign In / Register</span>
        </Link>
        <Link
          href="/responder"
          className="inline-flex items-center gap-2 rounded-full border border-[#1B2321]/18 bg-white/70 px-4 py-2.5 text-sm font-semibold text-[#1B2321] hover:bg-white"
        >
          Public Field Aid
        </Link>
        <Link
          href="/dispatch"
          className="inline-flex items-center gap-2 rounded-full border border-[#1B2321]/18 bg-white/70 px-4 py-2.5 text-sm font-semibold text-[#1B2321] hover:bg-white"
        >
          Track 108 Live
        </Link>
      </div>

      {matchingDemos.length > 0 && (
        <div className="mt-7 border-t border-[#1B2321]/12 pt-5">
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#4A5854]">
            Demo Accounts (1-Click Sign In for Judges)
          </div>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {matchingDemos.map((acct) => {
              const Icon = acct.role === "ambulance_108" ? Ambulance : Hospital;
              return (
                <button
                  key={acct.email}
                  type="button"
                  disabled={busyEmail !== null}
                  onClick={() => handleQuickLogin(acct.email, acct.password)}
                  className="flex items-start justify-between gap-2 rounded-2xl border border-[#1B2321]/14 bg-white/75 p-3.5 text-left transition hover:border-[#447A68] hover:bg-white disabled:opacity-60 cursor-pointer"
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-bold text-[#1B2321]">
                      <Icon className="h-4 w-4 text-[#447A68]" weight="bold" />
                      <span>{acct.label}</span>
                    </div>
                    <div className="mt-0.5 text-xs text-[#4A5854]">
                      {acct.scope}
                    </div>
                    <div className="mt-1 font-mono text-[10px] text-[#3B6E82]">
                      {acct.email}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-[#1B2321]/8 px-2 py-0.5 font-mono text-[9px] font-bold text-[#1B2321]">
                    {busyEmail === acct.email ? "..." : acct.badge}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
