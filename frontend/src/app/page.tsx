"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import { motion, useReducedMotion } from "framer-motion";
import {
  Ambulance,
  ArrowUpRight,
  FirstAidKit,
  Flask,
  Hospital,
  Radio,
  ShieldCheck,
  ShieldWarning,
  Stack,
  Timer,
  WifiSlash,
} from "@phosphor-icons/react";
import { CartographyBackdrop } from "@/components/ui/CartographyBackdrop";
import { CartographyNav } from "@/components/ui/CartographyNav";
import { Tilt3DCard } from "@/components/ui/Tilt3DCard";
import { useAuth } from "@/lib/auth";
import { pranaApi } from "@/lib/api";
import { usePranaWebSocket } from "@/lib/ws";
import type { HealthOut, HospitalOut, IncidentOut } from "@/lib/types";

export default function HomePage() {
  const prefersReduced = useReducedMotion();
  const { hasRole } = useAuth();
  const isStaff = hasRole("ambulance_108", "hospital_er", "admin");
  const stackRef = useRef<HTMLDivElement | null>(null);
  const rxRef = useRef<gsap.QuickToFunc | null>(null);
  const ryRef = useRef<gsap.QuickToFunc | null>(null);

  const [exploded, setExploded] = useState(true);
  const [focusedLayer, setFocusedLayer] = useState<number>(2);
  const [health, setHealth] = useState<HealthOut | null>(null);
  const [incidents, setIncidents] = useState<IncidentOut[]>([]);
  const [hospitals, setHospitals] = useState<HospitalOut[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const [h, hosp, inc] = await Promise.all([
        pranaApi.getHealth(),
        pranaApi.listHospitals(),
        isStaff ? pranaApi.listIncidents(false) : Promise.resolve([]),
      ]);
      setHealth(h);
      setHospitals(hosp);
      setIncidents(inc);
      setApiError(null);
    } catch (err) {
      setApiError(
        err instanceof Error
          ? err.message
          : "Backend standby — start FastAPI on :8000 for live telemetry"
      );
    }
  }, [isStaff]);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      try {
        const [h, hosp, inc] = await Promise.all([
          pranaApi.getHealth(),
          pranaApi.listHospitals(),
          isStaff ? pranaApi.listIncidents(false) : Promise.resolve([]),
        ]);
        if (cancelled) return;
        setHealth(h);
        setHospitals(hosp);
        setIncidents(inc);
        setApiError(null);
      } catch (err) {
        if (cancelled) return;
        setApiError(
          err instanceof Error
            ? err.message
            : "Backend standby — start FastAPI on :8000 for live telemetry"
        );
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [isStaff]);

  useEffect(() => {
    if (prefersReduced || !stackRef.current) return;
    const ctx = gsap.context(() => {
      rxRef.current = gsap.quickTo(stackRef.current, "rotateX", {
        duration: 0.55,
        ease: "power3.out",
      });
      ryRef.current = gsap.quickTo(stackRef.current, "rotateY", {
        duration: 0.55,
        ease: "power3.out",
      });
    }, stackRef);
    return () => ctx.revert();
  }, [prefersReduced]);

  const { status: wsStatus } = usePranaWebSocket(
    useCallback(() => {
      loadOverview();
    }, [loadOverview])
  );

  const handleStackMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReduced || !stackRef.current || !rxRef.current || !ryRef.current) {
      return;
    }
    const rect = stackRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    rxRef.current(exploded ? 11 - ny * 9 : -ny * 6);
    ryRef.current(exploded ? -9 + nx * 11 : nx * 7);
  };

  const handleStackLeave = () => {
    if (prefersReduced || !rxRef.current || !ryRef.current) return;
    rxRef.current(exploded ? 10 : 0);
    ryRef.current(exploded ? -8 : 0);
  };

  const activeIncidents = incidents.filter((i) => i.status !== "CANCELLED");
  const referralTrapsAvoided = activeIncidents.filter(
    (i) => i.referral_trap_avoided
  ).length;
  const traumaReadyHospitals = hospitals.filter(
    (h) => h.has_ct && h.icu_beds_free > 0 && h.ot_ready
  ).length;

  const portals = [
    {
      href: "/responder",
      title: "Field Responder PWA",
      mode: "KINETIC CARTOGRAPHY · DAYLIGHT",
      accent: "#C96452",
      Icon: ShieldWarning,
      desc: "Live IMU + Mic crash trigger, 10s cancel guard, EN/HI/OR DR-ABC triage + voice readout, Section 134A Rah-Veer Shield, and <160B offline SMS/QR SOS.",
    },
    {
      href: "/dispatch",
      title: "108 Command & Anti-Referral",
      mode: "KINETIC CARTOGRAPHY · 24/7 OPS",
      accent: "#3B6E82",
      Icon: Ambulance,
      desc: "Interactive NH-16 street corridor map, crash & pothole filter checks, Closest Clinic vs Best Trauma Hospital comparison, and live 108 ambulance tracking.",
    },
    {
      href: "/hospital",
      title: "Trauma ER & Pre-Arrival Bay",
      mode: "KINETIC CARTOGRAPHY · LIVE ER",
      accent: "#447A68",
      Icon: Hospital,
      desc: "Toggle CT, Blood Bank, Neuro, ICU Beds, and OT readiness to trigger live 108 re-routing. Inspect incoming MIST Trauma Cards & e-DAR / PM-RAHAT stubs.",
    },
    {
      href: "/eval",
      title: "Honest Accuracy & Failure Lab",
      mode: "KINETIC CARTOGRAPHY · BENCHMARK",
      accent: "#B8843E",
      Icon: Flask,
      desc: "Held-out 4-class confusion matrix, pothole false-positive rejection metrics, open dataset attributions, and documented rain/night/2G failure modes.",
    },
  ];

  return (
    <div
      style={{
        background:
          "linear-gradient(140deg, #C9D1CE 0%, #B9C5C2 48%, #D2CEC6 100%)",
        color: "#1B2321",
        fontFamily: "var(--font-outfit), system-ui, sans-serif",
      }}
      className="relative min-h-[100dvh] flex flex-col overflow-x-hidden"
    >
      <CartographyBackdrop />
      <CartographyNav wsStatus={wsStatus} />

      <main className="relative z-10 mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-8 lg:py-12 space-y-10">
        {/* Top Hero Split + 3D Exploded Z-Stack */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Editorial Left */}
          <div className="lg:col-span-6 space-y-6">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#1B2321]/14 bg-[#F2F0EA]/96 px-3.5 py-1 font-mono text-[11px] font-semibold text-[#3B6E82]">
                <span>NH-16 ODISHA CORRIDOR · KHORDHA – BHUBANESWAR – CUTTACK</span>
              </div>
              <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-[1.05] text-[#1B2321]">
                Golden-hour trauma dispatch without the referral trap.
              </h1>
              <p className="text-sm sm:text-base leading-relaxed text-[#1B2321]/80 max-w-xl">
                PRANA-108 pairs phone motion &amp; sound sensors to ignore
                potholes, gives bystanders zero-panic EN/HI/OR first-aid steps
                with legal protection, and sends ambulances straight to
                equipped hospitals along NH-16.
              </p>
            </div>

            {/* Live Corridor KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-2xl border border-[#1B2321]/12 bg-[#F2F0EA]/96 p-3.5">
                <div className="font-mono text-[10px] uppercase text-[#1B2321]/60">
                  API / DB Link
                </div>
                <div
                  className="mt-1 font-mono text-base font-bold tabular-nums"
                  style={{ color: health?.database_ok ? "#447A68" : "#B8843E" }}
                >
                  {health?.database_ok ? "ONLINE" : "STANDBY"}
                </div>
              </div>
              <div className="rounded-2xl border border-[#1B2321]/12 bg-[#F2F0EA]/96 p-3.5">
                <div className="font-mono text-[10px] uppercase text-[#1B2321]/60">
                  Trauma ERs
                </div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-[#447A68]">
                  {hospitals.length > 0
                    ? `${traumaReadyHospitals} / ${hospitals.length}`
                    : "—"}
                </div>
              </div>
              <div className="rounded-2xl border border-[#1B2321]/12 bg-[#F2F0EA]/96 p-3.5">
                <div className="font-mono text-[10px] uppercase text-[#1B2321]/60">
                  108 Fleet
                </div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-[#3B6E82]">
                  {health ? `${health.ambulances_seeded} UNITS` : "—"}
                </div>
              </div>
              <div className="rounded-2xl border border-[#1B2321]/12 bg-[#F2F0EA]/96 p-3.5">
                <div className="font-mono text-[10px] uppercase text-[#1B2321]/60">
                  Traps Avoided
                </div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-[#C96452]">
                  {isStaff
                    ? `${referralTrapsAvoided} / ${activeIncidents.length}`
                    : "PRIVATE"}
                </div>
              </div>
            </div>

            {/* Tactile Magnetic Portals */}
            <div className="flex flex-wrap items-center gap-3">
              <motion.div
                whileHover={prefersReduced ? undefined : { y: -2 }}
                whileTap={prefersReduced ? undefined : { scale: 0.97 }}
              >
                <Link
                  href="/responder"
                  className="group inline-flex items-center gap-3 rounded-full bg-[#1B2321] pl-5 pr-2 py-2 text-xs font-bold text-[#F2F0EA] shadow-[0_14px_28px_-14px_rgba(27,35,33,0.55)]"
                >
                  <span>Launch Field Responder PWA</span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F2F0EA]/16 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                    <ArrowUpRight className="h-4 w-4" weight="light" />
                  </span>
                </Link>
              </motion.div>

              <motion.div
                whileHover={prefersReduced ? undefined : { y: -2 }}
                whileTap={prefersReduced ? undefined : { scale: 0.97 }}
              >
                <Link
                  href="/dispatch"
                  className="group inline-flex items-center gap-3 rounded-full border border-[#1B2321]/20 bg-[#F2F0EA]/96 pl-5 pr-2 py-2 text-xs font-bold text-[#1B2321]"
                >
                  <span>Open 108 Command Map</span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1B2321]/8 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                    <ArrowUpRight className="h-4 w-4" weight="light" />
                  </span>
                </Link>
              </motion.div>
            </div>

            {apiError && (
              <div className="flex items-center gap-2.5 rounded-2xl border border-[#B8843E]/40 bg-[#F2F0EA]/85 px-4 py-2.5 text-xs text-[#8C6229]">
                <Radio className="h-4 w-4 shrink-0" weight="light" />
                <span>
                  {apiError} — run{" "}
                  <code className="font-mono font-semibold">
                    uvicorn app.main:app --port 8000
                  </code>{" "}
                  for live WebSocket telemetry.
                </span>
              </div>
            )}
          </div>

          {/* Right: Interactive 3D Exploded Z-Stack */}
          <div
            className="lg:col-span-6 space-y-3"
            onPointerMove={handleStackMove}
            onPointerLeave={handleStackLeave}
          >
            <div className="flex items-center justify-between px-1">
              <span className="font-mono text-[11px] uppercase tracking-wider text-[#1B2321]/70">
                Live NH-16 System Stack · Move pointer or click plane
              </span>
              <button
                type="button"
                onClick={() => setExploded((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#1B2321]/18 bg-[#F2F0EA]/80 px-3.5 py-1.5 text-xs font-semibold text-[#1B2321] hover:bg-[#F2F0EA] cursor-pointer"
              >
                <Stack className="h-3.5 w-3.5" weight="light" />
                <span>{exploded ? "Collapse Layers" : "Explode 3D Layers"}</span>
              </button>
            </div>

            <div style={{ perspective: "1200px" }} className="py-3">
              <div
                ref={stackRef}
                style={{
                  transformStyle: "preserve-3d",
                  transform: exploded
                    ? "rotateX(10deg) rotateY(-8deg)"
                    : "rotateX(0deg) rotateY(0deg)",
                  transition: prefersReduced
                    ? "none"
                    : "transform 0.65s cubic-bezier(0.32, 0.72, 0, 1)",
                }}
                className="flex flex-col gap-3.5"
              >
                {/* Layer 3 — Trauma ER Bay */}
                <Link
                  href="/hospital"
                  onMouseEnter={() => setFocusedLayer(3)}
                  style={{
                    transform: prefersReduced
                      ? "none"
                      : exploded
                        ? `translateZ(${focusedLayer === 3 ? 58 : 38}px) translateY(-4px)`
                        : "translateZ(0px)",
                    transition: "transform 0.55s cubic-bezier(0.32, 0.72, 0, 1)",
                  }}
                  className={`block rounded-2xl border p-4 shadow-[0_22px_40px_-22px_rgba(27,35,33,0.28)] ${
                    focusedLayer === 3
                      ? "border-[#447A68] bg-[#F2F0EA]"
                      : "border-[#1B2321]/14 bg-[#F2F0EA]/96"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#447A68]/16 text-[#447A68]">
                        <FirstAidKit className="h-5 w-5" weight="light" />
                      </div>
                      <div>
                        <div className="font-mono text-[10px] font-bold text-[#447A68]">
                          LAYER 03 · TRAUMA ER READINESS (/hospital)
                        </div>
                        <div className="text-sm font-bold text-[#1B2321]">
                          {traumaReadyHospitals} Trauma-Ready Facilities · MIST
                          Pre-Alert
                        </div>
                      </div>
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-[#447A68]" weight="light" />
                  </div>
                </Link>

                {/* Layer 2 — 108 Anti-Referral Dispatch */}
                <Link
                  href="/dispatch"
                  onMouseEnter={() => setFocusedLayer(2)}
                  style={{
                    transform: prefersReduced
                      ? "none"
                      : exploded
                        ? `translateZ(${focusedLayer === 2 ? 40 : 18}px)`
                        : "translateZ(0px)",
                    transition: "transform 0.55s cubic-bezier(0.32, 0.72, 0, 1)",
                  }}
                  className={`block rounded-2xl border p-4 shadow-[0_22px_40px_-22px_rgba(27,35,33,0.25)] ${
                    focusedLayer === 2
                      ? "border-[#3B6E82] bg-[#F2F0EA]"
                      : "border-[#1B2321]/14 bg-[#F2F0EA]/96"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#3B6E82]/16 text-[#3B6E82]">
                        <Ambulance className="h-5 w-5" weight="light" />
                      </div>
                      <div>
                        <div className="font-mono text-[10px] font-bold text-[#3B6E82]">
                          LAYER 02 · 108 ANTI-REFERRAL CONSOLE (/dispatch)
                        </div>
                        <div className="text-sm font-bold text-[#1B2321]">
                          {activeIncidents.length} Active Incidents ·{" "}
                          {referralTrapsAvoided} PHC Traps Bypassed
                        </div>
                      </div>
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-[#3B6E82]" weight="light" />
                  </div>
                </Link>

                {/* Layer 1 — Field Sensor & Legal Shield */}
                <Link
                  href="/responder"
                  onMouseEnter={() => setFocusedLayer(1)}
                  style={{
                    transform: prefersReduced
                      ? "none"
                      : exploded
                        ? `translateZ(${focusedLayer === 1 ? 20 : 0}px) translateY(4px)`
                        : "translateZ(0px)",
                    transition: "transform 0.55s cubic-bezier(0.32, 0.72, 0, 1)",
                  }}
                  className={`block rounded-2xl border p-4 shadow-[0_22px_40px_-22px_rgba(27,35,33,0.22)] ${
                    focusedLayer === 1
                      ? "border-[#C96452] bg-[#F2F0EA]"
                      : "border-[#1B2321]/14 bg-[#F2F0EA]/96"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#C96452]/16 text-[#C96452]">
                        <ShieldWarning className="h-5 w-5" weight="light" />
                      </div>
                      <div>
                        <div className="font-mono text-[10px] font-bold text-[#C96452]">
                          LAYER 01 · FIELD PWA &amp; POTHOLE FILTER (/responder)
                        </div>
                        <div className="text-sm font-bold text-[#1B2321]">
                          EN / हिन्दी / ଓଡ଼ିଆ Triage · Sec. 134A &amp; &lt;160B
                          Offline SOS
                        </div>
                      </div>
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-[#C96452]" weight="light" />
                  </div>
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* 4 Synchronized View Portals with GSAP 3D Tilt */}
        <section
          aria-label="Synchronized PRANA-108 Views"
          className="grid gap-4 md:grid-cols-2"
        >
          {portals.map((p) => {
            const Icon = p.Icon;
            return (
              <Link key={p.href} href={p.href} className="block h-full">
                <Tilt3DCard
                  className="rounded-3xl border border-[#1B2321]/14 bg-[#F2F0EA]/96 p-6 shadow-[0_18px_38px_-22px_rgba(27,35,33,0.25)] transition-colors hover:bg-[#F2F0EA]"
                  maxTilt={4.5}
                >
                  <div className="flex h-full flex-col justify-between gap-5">
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div
                            className="flex h-11 w-11 items-center justify-center rounded-2xl"
                            style={{
                              backgroundColor: `${p.accent}20`,
                              color: p.accent,
                            }}
                          >
                            <Icon className="h-5 w-5" weight="light" />
                          </div>
                          <div>
                            <div
                              className="font-mono text-[10px] font-bold tracking-wider"
                              style={{ color: p.accent }}
                            >
                              {p.mode}
                            </div>
                            <h2 className="text-lg font-bold text-[#1B2321]">
                              {p.title}
                            </h2>
                          </div>
                        </div>
                        <span className="rounded-full border border-[#1B2321]/14 bg-[#C9D1CE]/50 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#1B2321]">
                          {p.href}
                        </span>
                      </div>
                      <p className="text-sm leading-relaxed text-[#1B2321]/78">
                        {p.desc}
                      </p>
                    </div>

                    <div className="flex items-center justify-between border-t border-[#1B2321]/10 pt-3 text-xs font-bold text-[#1B2321]">
                      <span>Open Surface</span>
                      <ArrowUpRight className="h-4 w-4" weight="light" />
                    </div>
                  </div>
                </Tilt3DCard>
              </Link>
            );
          })}
        </section>

        {/* Featured Innovation: PRANA-108 Auto Check-In (Public Only) */}
        {!isStaff && (
        <section
          aria-label="PRANA-108 Auto Check-In"
          className="rounded-3xl border border-[#3B6E82]/28 bg-[#F2F0EA]/96 p-6 sm:p-7 shadow-[0_20px_44px_-24px_rgba(27,35,33,0.28)] space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#1B2321] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#F2F0EA]">
                  By PRANA-108
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#3B6E82]">
                  <Timer className="h-3.5 w-3.5" weight="bold" />
                  <span>Auto Check-In · 3-Stage Highway Safety Escalation</span>
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1B2321]">
                Auto Check-In: Family-First Safety Net Before Dispatching 108
              </h2>
              <p className="text-sm leading-relaxed text-[#4A5854]">
                Set a highway ride check-in timer. A missed initial check-in alerts{" "}
                <strong className="text-[#1B2321]">
                  only your family / emergency contacts
                </strong>{" "}
                with your GPS. Two follow-up reminders (+30 min, then +30 min)
                re-share your location — and a{" "}
                <strong className="text-[#C96452]">
                  108 ambulance or highway response team
                </strong>{" "}
                is dispatched only if both go unanswered and your GPS stays in the
                same spot.
              </p>
            </div>

            <Link
              href="/auto-check-in"
              className="group inline-flex items-center gap-2.5 rounded-full bg-[#3B6E82] hover:bg-[#315D6E] pl-4 pr-2 py-2 text-xs font-bold text-[#F2F0EA] shadow-sm transition-colors shrink-0"
            >
              <span>Try Auto Check-In</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F2F0EA]/18 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                <ArrowUpRight className="h-3.5 w-3.5" weight="bold" />
              </span>
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              {
                stage: "1. Initial Miss",
                detail: "Family SOS + last GPS only (no 108 dispatched yet)",
                tone: "border-[#1B2321]/12 bg-[#D5DDD9]/60",
              },
              {
                stage: "2. Reminder #1 (+30 min)",
                detail: "Re-sends live GPS to family & checks if you moved",
                tone: "border-[#B8843E]/30 bg-[#B8843E]/10",
              },
              {
                stage: "3. Reminder #2 (+30 min)",
                detail: "Same stationary GPS? Dispatch 108 + Highway Team",
                tone: "border-[#C96452]/35 bg-[#C96452]/10",
              },
            ].map((item) => (
              <div
                key={item.stage}
                className={`rounded-2xl border px-4 py-3 ${item.tone}`}
              >
                <div className="font-mono text-[11px] font-extrabold text-[#1B2321]">
                  {item.stage}
                </div>
                <p className="mt-1 text-xs leading-snug text-[#4A5854]">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        </section>
        )}

        {/* Corridor Pillar Strip */}
        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-[#1B2321]/12 bg-[#F2F0EA]/96 p-5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#447A68]">
              <ShieldCheck className="h-4 w-4" weight="light" />
              <span>Section 134A &amp; PM-RAHAT</span>
            </div>
            <p className="text-xs leading-relaxed text-[#1B2321]/75">
              Rah-Veer ₹25,000 Good Samaritan legal shield and ₹1,50,000
              cashless golden-hour stabilization surfaced immediately in EN / HI
              / OR.
            </p>
          </div>
          <div className="rounded-2xl border border-[#1B2321]/12 bg-[#F2F0EA]/96 p-5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#3B6E82]">
              <Ambulance className="h-4 w-4" weight="light" />
              <span>Anti-Referral Capability Score</span>
            </div>
            <p className="text-xs leading-relaxed text-[#1B2321]/75">
              Bypasses peripheral PHCs lacking CT, Blood Bank, or Neuro OT so
              critical highway trauma reaches definitive care in a single hop.
            </p>
          </div>
          <div className="rounded-2xl border border-[#1B2321]/12 bg-[#F2F0EA]/96 p-5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#B8843E]">
              <WifiSlash className="h-4 w-4" weight="light" />
              <span>&lt;160B Offline SMS / QR SOS</span>
            </div>
            <p className="text-xs leading-relaxed text-[#1B2321]/75">
              29-byte CRC-16-CCITT binary payload (`P108:...`) works across
              zero-data rural highway dead zones.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
