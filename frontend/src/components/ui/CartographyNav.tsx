"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Ambulance,
  Compass,
  FirstAidKit,
  Flask,
  Hospital,
  Lightning,
  LockKey,
  ShieldWarning,
  SignOut,
  Timer,
} from "@phosphor-icons/react";
import { useAuth } from "@/lib/auth";
import { CORRIDORS, useCorridor, type CorridorId } from "@/lib/corridor";
import type { WSStatus } from "@/lib/ws";

interface CartographyNavProps {
  wsStatus?: WSStatus;
  compact?: boolean;
}

const OVERVIEW_LINK = { href: "/", label: "Overview", Icon: Compass };
const RESPONDER_LINK = { href: "/responder", label: "Field Aid", Icon: ShieldWarning };
const DEMO_LINK = { href: "/demo", label: "Demo", Icon: Lightning };
const AUTO_CHECK_IN_LINK = { href: "/auto-check-in", label: "Auto Check-In", Icon: Timer };
const DISPATCH_LINK = { href: "/dispatch", label: "108 Dispatch", Icon: Ambulance };
const HOSPITAL_LINK = { href: "/hospital", label: "Trauma ER", Icon: Hospital };
const EVAL_LINK = { href: "/eval", label: "Eval Lab", Icon: Flask };

export function CartographyNav({
  wsStatus = "disconnected",
}: CartographyNavProps) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { corridor, meta, setCorridor } = useCorridor();

  const isPublic = !user;
  const canSeeHospital =
    user?.role === "hospital_er" || user?.role === "admin";
  // Demo & Auto Check-In are strictly for public users only (hidden for staff roles)
  const links = isPublic
    ? [
        OVERVIEW_LINK,
        RESPONDER_LINK,
        DEMO_LINK,
        AUTO_CHECK_IN_LINK,
        DISPATCH_LINK,
        EVAL_LINK,
      ]
    : canSeeHospital
      ? [OVERVIEW_LINK, RESPONDER_LINK, DISPATCH_LINK, HOSPITAL_LINK, EVAL_LINK]
      : [OVERVIEW_LINK, RESPONDER_LINK, DISPATCH_LINK, EVAL_LINK];

  const roleBadgeLabel =
    user?.role === "admin"
      ? "ADMIN"
      : user?.role === "ambulance_108"
        ? "108 CREW"
        : user?.role === "hospital_er"
          ? "TRAUMA ER"
          : null;

  const wsBadge =
    wsStatus === "connected"
      ? { dot: "#447A68", text: "#2F5B4C", label: "WS LIVE" }
      : wsStatus === "connecting"
        ? { dot: "#B8843E", text: "#8C6229", label: "SYNCING" }
        : { dot: "#6B7471", text: "#4F5754", label: "STANDBY" };

  return (
    <header className="sticky top-3 z-30 mx-auto w-full max-w-[1520px] px-4 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Standalone Clickable Brand Lockup (Outside Nav Pill) */}
        <Link
          href="/"
          aria-label="PRANA-108 Home"
          className="group inline-flex items-center gap-3 rounded-2xl px-2 py-1 transition-opacity hover:opacity-85 shrink-0"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-[#1B2321]/16 bg-[#F2F0EA] text-[#C96452] shadow-[0_10px_22px_-12px_rgba(27,35,33,0.35)]">
            <FirstAidKit className="h-5 w-5" weight="fill" />
          </div>
          <div className="leading-none">
            <div className="text-xl sm:text-2xl font-black tracking-tight text-[#1B2321] group-hover:text-[#3B6E82] transition-colors">
              PRANA-108
            </div>
            <div className="mt-1 font-mono text-[10px] font-bold tracking-[0.14em] text-[#4A5854]">
              {meta.subtitle}
            </div>
          </div>
        </Link>

        {/* Separate Navigation Pill + Live WS Status */}
        <div className="flex flex-wrap items-center gap-2 rounded-full border border-[#1B2321]/14 bg-[#F2F0EA]/96 px-2.5 py-1.5 shadow-[0_14px_30px_-18px_rgba(27,35,33,0.28)]">
          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-0.5 sm:gap-1"
          >
            {links.map(({ href, label, Icon }) => {
              const active =
                href === "/" ? pathname === "/" : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  title={label}
                  className={`flex items-center gap-1 rounded-full px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? "bg-[#1B2321] text-[#F2F0EA] shadow-sm"
                      : "text-[#1B2321]/78 hover:bg-[#1B2321]/10 hover:text-[#1B2321]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" weight="bold" />
                  <span className="hidden sm:inline">{label}</span>
                </Link>
              );
            })}
          </nav>

          {user && roleBadgeLabel ? (
            <div className="flex items-center gap-1 shrink-0">
              <span
                title={user.full_name}
                className="rounded-full border border-[#447A68]/35 bg-[#447A68]/14 px-2 py-1 font-mono text-[10px] font-bold text-[#2F5B4C]"
              >
                {roleBadgeLabel}
              </span>
              <button
                type="button"
                onClick={logout}
                title="Sign out"
                className="flex h-6 w-6 items-center justify-center rounded-full border border-[#1B2321]/14 bg-white/70 text-[#1B2321] hover:bg-[#C96452] hover:text-white transition-colors cursor-pointer"
              >
                <SignOut className="h-3 w-3" weight="bold" />
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              title="108 Crew & Hospital ER Sign In"
              className="flex items-center gap-1 rounded-full border border-[#1B2321]/16 bg-white/80 px-2.5 py-1 font-mono text-[10px] font-bold text-[#1B2321] hover:bg-[#1B2321] hover:text-[#F2F0EA] transition-colors shrink-0"
            >
              <LockKey className="h-3 w-3" weight="bold" />
              <span className="hidden sm:inline">SIGN IN</span>
            </Link>
          )}

          {/* Dual-Corridor Switcher */}
          <div
            role="group"
            aria-label="Highway corridor"
            className="flex items-center rounded-full border border-[#1B2321]/14 bg-[#E1E6E3] p-0.5 shrink-0"
          >
            {(["odisha-nh16", "hyderabad-nh65"] as CorridorId[]).map((cid) => (
              <button
                key={cid}
                type="button"
                onClick={() => setCorridor(cid)}
                className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  corridor === cid
                    ? "bg-[#3B6E82] text-white"
                    : "text-[#1B2321]/70 hover:text-[#1B2321]"
                }`}
              >
                {CORRIDORS[cid].shortLabel}
              </button>
            ))}
          </div>

          <div
            className="flex items-center gap-1.5 rounded-full border border-[#1B2321]/14 bg-[#D5DDD9] px-2.5 py-1 font-mono text-[10px] font-bold shrink-0"
            style={{ color: wsBadge.text }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: wsBadge.dot }}
            />
            <span>{wsBadge.label}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
