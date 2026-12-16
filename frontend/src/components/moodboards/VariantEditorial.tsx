"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowsLeftRight,
  CaretDown,
  ShieldCheck,
  SpeakerHigh,
} from "@phosphor-icons/react";
import type { VariantId } from "./VariantCartography";

interface VariantProps {
  active: VariantId;
  onSelect: (id: VariantId) => void;
}

const FEED_ROWS = [
  {
    id: "INC-616DD",
    tag: "CRITICAL · 8.42 G",
    title: "NH-16 Pitapalli Two-Wheeler Collision",
    summary: "Direct dispatch to AIIMS BBSR Level-1 (13.3 min)",
    detail:
      "IMU kinematics (91%) + acoustic shatter (88%) verified. Bypassed nearest PHC Janla (6.8 min) because CT, Blood Bank, and Neuro OT are absent.",
    tone: "#B8533E",
  },
  {
    id: "FLT-204AA",
    tag: "REJECTED · 5.20 G",
    title: "Tamando Service Road Deep Pothole",
    summary: "Pothole Filter Blocked False 108 Dispatch",
    detail:
      "Vertical Z-axis impulse ratio 0.89 with 48ms duration and low-freq suspension thump (<300Hz). Zero emergency fleet wasted.",
    tone: "#3F7059",
  },
  {
    id: "SOS-29B8F",
    tag: "OFFLINE 2G · 29 B",
    title: "Khordha Bypass Dead-Zone SMS Packet",
    summary: "CRC-16 Verified (0xA4F1) · Decoded at 108 Gateway",
    detail:
      "Wire token P108:E7UBM-4AUFBx... compressed lat/lng, AVPU, bleeding, and helmet flags into 29 ASCII bytes (<160B SMS limit).",
    tone: "#241E1A",
  },
  {
    id: "ER-CAP09",
    tag: "LIVE REROUTE",
    title: "Capital Hospital Unit-6 CT Maintenance",
    summary: "Inbound 108 Re-routed to Apollo Bhubaneswar",
    detail:
      "Hospital capacity toggle triggered WebSocket dispatch.assigned event within 180ms; MIST pre-arrival stub updated.",
    tone: "#B8533E",
  },
];

const TRIAGE_COPY = {
  en: {
    helmet: "Keep helmet ON — hold head and neck still in neutral alignment.",
    bleeding: "Apply firm direct pressure with clean cloth; never remove soaked pad.",
    shield: "Section 134A & Rah-Veer ₹25,000: Zero police detention or hospital billing.",
  },
  hi: {
    helmet: "हेलमेट न उतारें — सिर और गर्दन को सीधा व स्थिर रखें।",
    bleeding: "साफ कपड़े से घाव पर सीधा दबाव बनाए रखें; पानी न पिलाएँ।",
    shield: "धारा 134A व राह-वीर ₹25,000: पुलिस पूछताछ या बिल की कोई देनदारी नहीं।",
  },
  or: {
    helmet: "ହେଲମେଟ୍ କାଢ଼ନ୍ତୁ ନାହିଁ — ମୁଣ୍ଡ ଓ ବେକକୁ ସ୍ଥିର ରଖନ୍ତୁ ।",
    bleeding: "ସଫା କପଡ଼ାରେ କ୍ଷତ ସ୍ଥାନକୁ ଜୋରରେ ଚାପି ଧରନ୍ତୁ ।",
    shield: "ଧାରା 134A ଓ ରାହ-ବୀର ₹25,000: ପୋଲିସ କିମ୍ବା ବିଲ୍ ଦାୟିତ୍ୱ ନାହିଁ ।",
  },
};

export function VariantEditorial({ active, onSelect }: VariantProps) {
  const prefersReduced = useReducedMotion();
  const rootRef = useRef<HTMLDivElement | null>(null);

  const [expandedId, setExpandedId] = useState<string>("INC-616DD");
  const [swapped, setSwapped] = useState(false);
  const [lang, setLang] = useState<"en" | "hi" | "or">("en");
  const [helmetLock, setHelmetLock] = useState(true);
  const [bleedStop, setBleedStop] = useState(true);

  useEffect(() => {
    if (prefersReduced || !rootRef.current) return;
    const ctx = gsap.context(() => {
      gsap.from(".edit-stagger", {
        y: 16,
        opacity: 0,
        duration: 0.6,
        stagger: 0.07,
        ease: "power3.out",
        clearProps: "transform",
      });
    }, rootRef);
    return () => ctx.revert();
  }, [prefersReduced]);

  return (
    <div
      ref={rootRef}
      style={{
        background: "linear-gradient(155deg, #DDD3C8 0%, #D1C4B7 100%)",
        color: "#241E1A",
        fontFamily: "var(--font-jakarta-mb), system-ui, sans-serif",
      }}
      className="relative min-h-[100dvh] overflow-x-hidden"
    >
      {/* Fixed Paper Grain */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-40 opacity-[0.04]"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />

      {/* Swiss Broadsheet Hairline Masthead */}
      <header className="relative z-20 mx-auto max-w-[1380px] px-6 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#241E1A]/22 pb-4">
          <div className="flex items-baseline gap-4">
            <span
              style={{ fontFamily: "var(--font-fraunces), serif" }}
              className="text-xl font-semibold tracking-tight"
            >
              PRANA-108
            </span>
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#241E1A]/65">
              NH-16 Dispatch Ledger · Khordha–Cuttack
            </span>
          </div>

          <nav
            aria-label="Mood board architecture switcher"
            className="flex flex-wrap items-center gap-4 font-mono text-xs"
          >
            {(
              [
                { id: "1", label: "1 · Kinetic Cartography" },
                { id: "2", label: "2 · Swiss Editorial" },
                { id: "3", label: "3 · Twilight Telemetry" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-variant-btn={tab.id}
                onClick={() => onSelect(tab.id)}
                className={`pb-1 transition-all cursor-pointer ${
                  active === tab.id
                    ? "border-b-2 border-[#B8533E] font-bold text-[#241E1A]"
                    : "border-b-2 border-transparent text-[#241E1A]/60 hover:text-[#241E1A]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      {/* Asymmetric 55 / 45 Editorial Split */}
      <main className="relative z-10 mx-auto max-w-[1380px] px-6 pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 border-b border-[#241E1A]/22">
          {/* LEFT 55% (7 cols): Broadsheet Headline + Tactile Triage Strip */}
          <section className="lg:col-span-7 lg:border-r border-[#241E1A]/22 py-8 lg:pr-10 space-y-8">
            <div className="edit-stagger space-y-4">
              <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[#B8533E]">
                Swiss Trauma Editorial · Warm Sandstone &amp; Clay
              </div>
              <h1
                style={{ fontFamily: "var(--font-fraunces), serif" }}
                className="text-4xl sm:text-6xl font-semibold tracking-tight leading-[1.01] text-[#241E1A]"
              >
                Stop the Golden-Hour Referral Trap.
              </h1>
              <p className="text-base leading-relaxed text-[#241E1A]/78 max-w-xl">
                Printed-ledger clarity without dashboard box clutter: crisp
                1px structural rules organize live bystander triage, Section
                134A immunity, and capability-matched 108 routing.
              </p>
            </div>

            {/* Tactile Mechanical Triage Strip */}
            <div className="edit-stagger border-t border-b border-[#241E1A]/20 py-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#241E1A]/75">
                  Interactive Field Triage Strip (Tap Switches)
                </span>
                <div className="flex items-center gap-1 border border-[#241E1A]/25 p-0.5">
                  {(
                    [
                      { code: "en", lbl: "EN" },
                      { code: "hi", lbl: "हिन्दी" },
                      { code: "or", lbl: "ଓଡ଼ିଆ" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => setLang(item.code)}
                      className={`px-3 py-1 font-mono text-[11px] font-bold cursor-pointer transition-colors ${
                        lang === item.code
                          ? "bg-[#241E1A] text-[#DDD3C8]"
                          : "text-[#241E1A]/75 hover:bg-[#241E1A]/10"
                      }`}
                    >
                      {item.lbl}
                    </button>
                  ))}
                </div>
              </div>

              {/* Mechanical Push-Button Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <button
                  type="button"
                  onClick={() => setHelmetLock((v) => !v)}
                  className={`px-3 py-3 text-left border transition-all active:translate-y-[2px] cursor-pointer ${
                    helmetLock
                      ? "border-[#241E1A] bg-[#D6B4AA] shadow-[0_3px_0_#241E1A]"
                      : "border-[#241E1A]/25 bg-transparent"
                  }`}
                >
                  <div className="font-mono text-[10px] text-[#241E1A]/70">
                    C-SPINE
                  </div>
                  <div className="text-xs font-bold">
                    {helmetLock ? "Helmet Kept ON" : "No Helmet"}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setBleedStop((v) => !v)}
                  className={`px-3 py-3 text-left border transition-all active:translate-y-[2px] cursor-pointer ${
                    bleedStop
                      ? "border-[#241E1A] bg-[#D6B4AA] shadow-[0_3px_0_#241E1A]"
                      : "border-[#241E1A]/25 bg-transparent"
                  }`}
                >
                  <div className="font-mono text-[10px] text-[#241E1A]/70">
                    HEMORRHAGE
                  </div>
                  <div className="text-xs font-bold">
                    {bleedStop ? "Heavy Bleeding" : "Controlled"}
                  </div>
                </button>

                <div className="border border-[#241E1A]/25 px-3 py-3">
                  <div className="font-mono text-[10px] text-[#241E1A]/70">
                    AVPU CHECK
                  </div>
                  <div className="font-mono text-xs font-bold text-[#B8533E]">
                    P · PAIN RESP
                  </div>
                </div>

                <div className="border border-[#241E1A]/25 bg-[#9BB5A6]/60 px-3 py-3">
                  <div className="font-mono text-[10px] text-[#241E1A]/70">
                    AIRWAY
                  </div>
                  <div className="font-mono text-xs font-bold text-[#241E1A]">
                    PATENT · CLEAR
                  </div>
                </div>
              </div>

              {/* Tailored Live Guidance Output */}
              <div className="space-y-2.5 bg-[#9BB5A6]/35 border-l-2 border-[#3F7059] px-4 py-3.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-[#3F7059]">
                    <ShieldCheck className="h-4 w-4" weight="light" />
                    {TRIAGE_COPY[lang].shield}
                  </span>
                  <SpeakerHigh
                    className="h-4 w-4 text-[#241E1A]/65"
                    weight="light"
                  />
                </div>
                <p className="text-sm font-semibold text-[#241E1A]">
                  {helmetLock
                    ? TRIAGE_COPY[lang].helmet
                    : TRIAGE_COPY[lang].bleeding}
                </p>
                {bleedStop && helmetLock && (
                  <p className="text-xs text-[#241E1A]/80">
                    {TRIAGE_COPY[lang].bleeding}
                  </p>
                )}
              </div>
            </div>

            {/* Compact Editorial Ink Strip */}
            <div className="edit-stagger flex flex-wrap items-center justify-between gap-4 font-mono text-[11px] text-[#241E1A]/70">
              <span>FRAUNCES · PLUS JAKARTA SANS · JETBRAINS MONO</span>
              <div className="flex items-center gap-2">
                {["#DDD3C8", "#D6B4AA", "#9BB5A6", "#B8533E", "#3F7059", "#241E1A"].map(
                  (hex) => (
                    <span
                      key={hex}
                      title={hex}
                      className="inline-block h-3.5 w-6 border border-[#241E1A]/25"
                      style={{ backgroundColor: hex }}
                    />
                  )
                )}
              </div>
            </div>
          </section>

          {/* RIGHT 45% (5 cols): Hover-Expanding Feed + 3D Mechanical Stack-Swap */}
          <section className="lg:col-span-5 py-8 lg:pl-10 flex flex-col justify-between gap-8">
            {/* Hover-Expanding Trauma Feed */}
            <div className="edit-stagger">
              <div className="flex items-center justify-between border-b border-[#241E1A]/22 pb-2.5">
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider">
                  Hover-Expanding NH-16 Feed
                </span>
                <span className="font-mono text-[11px] text-[#B8533E] tabular-nums">
                  4 EVENTS
                </span>
              </div>

              <div className="divide-y divide-[#241E1A]/18">
                {FEED_ROWS.map((row) => {
                  const isOpen = expandedId === row.id;
                  return (
                    <div
                      key={row.id}
                      onMouseEnter={() => setExpandedId(row.id)}
                      onClick={() => setExpandedId(row.id)}
                      className={`py-3.5 px-2 -mx-2 transition-colors cursor-pointer ${
                        isOpen ? "bg-[#D6B4AA]/30" : "hover:bg-[#241E1A]/5"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="font-mono text-[10px] font-bold tracking-wider"
                          style={{ color: row.tone }}
                        >
                          {row.id} · {row.tag}
                        </span>
                        <CaretDown
                          className={`h-3.5 w-3.5 transition-transform duration-300 ${
                            isOpen ? "rotate-180" : ""
                          }`}
                          weight="light"
                        />
                      </div>
                      <div className="mt-1 text-sm font-bold text-[#241E1A]">
                        {row.title}
                      </div>
                      <div className="text-xs text-[#241E1A]/75">
                        {row.summary}
                      </div>

                      <AnimatePresence initial={false}>
                        {isOpen && (
                          <motion.div
                            initial={
                              prefersReduced
                                ? false
                                : { opacity: 0, height: 0 }
                            }
                            animate={{ opacity: 1, height: "auto" }}
                            exit={
                              prefersReduced
                                ? undefined
                                : { opacity: 0, height: 0 }
                            }
                            transition={{
                              duration: prefersReduced ? 0 : 0.28,
                              ease: [0.32, 0.72, 0, 1],
                            }}
                            className="overflow-hidden"
                          >
                            <p className="mt-2 border-t border-[#241E1A]/12 pt-2 text-xs leading-relaxed text-[#241E1A]/85">
                              {row.detail}
                            </p>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 3D Mechanical Stack-Swap: PHC Trap vs AIIMS BBSR */}
            <div className="edit-stagger space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider">
                  3D Mechanical Stack-Swap
                </span>
                <button
                  type="button"
                  onClick={() => setSwapped((s) => !s)}
                  className="inline-flex items-center gap-1.5 border border-[#241E1A] bg-[#241E1A] px-3 py-1.5 font-mono text-[11px] font-bold text-[#DDD3C8] active:translate-y-[1px] cursor-pointer"
                >
                  <ArrowsLeftRight className="h-3.5 w-3.5" weight="light" />
                  <span>Swap Stack</span>
                </button>
              </div>

              <div
                style={{ perspective: "1000px" }}
                className="relative h-[176px]"
              >
                {/* Plate A: PHC Janla (Referral Trap) */}
                <motion.div
                  animate={{
                    y: swapped ? 18 : 0,
                    x: swapped ? 14 : 0,
                    scale: swapped ? 0.96 : 1,
                    zIndex: swapped ? 1 : 2,
                    rotateX: swapped ? 4 : 0,
                  }}
                  transition={
                    prefersReduced
                      ? { duration: 0 }
                      : { type: "spring", stiffness: 260, damping: 24 }
                  }
                  onClick={() => setSwapped((s) => !s)}
                  className="absolute inset-x-0 top-0 border border-[#241E1A] bg-[#D6B4AA] p-4 shadow-[0_14px_26px_-18px_rgba(36,30,26,0.45)] cursor-pointer"
                >
                  <div className="flex items-center justify-between font-mono text-[10px] font-bold text-[#B8533E]">
                    <span>NEAREST CLINIC · REFERRAL TRAP</span>
                    <span>6.8 MIN</span>
                  </div>
                  <div
                    style={{ fontFamily: "var(--font-fraunces), serif" }}
                    className="mt-1.5 text-lg font-semibold"
                  >
                    PHC Janla / Tomando
                  </div>
                  <p className="mt-1 text-xs text-[#241E1A]/80">
                    Missing CT, Blood Bank, and Neuro OT. Secondary transfer
                    adds 38+ min delay.
                  </p>
                </motion.div>

                {/* Plate B: AIIMS Bhubaneswar */}
                <motion.div
                  animate={{
                    y: swapped ? 0 : 18,
                    x: swapped ? 0 : 14,
                    scale: swapped ? 1 : 0.96,
                    zIndex: swapped ? 2 : 1,
                    rotateX: swapped ? 0 : 4,
                  }}
                  transition={
                    prefersReduced
                      ? { duration: 0 }
                      : { type: "spring", stiffness: 260, damping: 24 }
                  }
                  onClick={() => setSwapped((s) => !s)}
                  className="absolute inset-x-0 top-0 border border-[#241E1A] bg-[#9BB5A6] p-4 shadow-[0_14px_26px_-18px_rgba(36,30,26,0.45)] cursor-pointer"
                >
                  <div className="flex items-center justify-between font-mono text-[10px] font-bold text-[#241E1A]">
                    <span>TRAUMA-MATCHED · LEVEL-1</span>
                    <span>13.3 MIN</span>
                  </div>
                  <div
                    style={{ fontFamily: "var(--font-fraunces), serif" }}
                    className="mt-1.5 text-lg font-semibold"
                  >
                    AIIMS Bhubaneswar Trauma Bay
                  </div>
                  <p className="mt-1 text-xs text-[#241E1A]/85">
                    CT + Blood Bank + Neuro OT + 8 ICU Beds verified. PM-RAHAT
                    ₹1.5L ready.
                  </p>
                </motion.div>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
