"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { useReducedMotion } from "framer-motion";
import {
  Compass,
  FirstAidKit,
  Path,
  Radio,
  ShieldCheck,
  Stack,
  WarningOctagon,
} from "@phosphor-icons/react";

export type VariantId = "1" | "2" | "3";

interface VariantProps {
  active: VariantId;
  onSelect: (id: VariantId) => void;
}

const TOKENS = [
  { name: "Sage Mesh", hex: "#C9D1CE" },
  { name: "Parchment", hex: "#F2F0EA" },
  { name: "Terracotta", hex: "#C96452" },
  { name: "Deep Sage", hex: "#447A68" },
  { name: "Storm Teal", hex: "#3B6E82" },
];

export function VariantCartography({ active, onSelect }: VariantProps) {
  const prefersReduced = useReducedMotion();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const stackRef = useRef<HTMLDivElement | null>(null);
  const rxRef = useRef<gsap.QuickToFunc | null>(null);
  const ryRef = useRef<gsap.QuickToFunc | null>(null);

  const [exploded, setExploded] = useState(true);
  const [focusedLayer, setFocusedLayer] = useState<number>(1);
  // 0 = Deep Pothole (filtered), 100 = Highway Crash (verified)
  const [impactScrub, setImpactScrub] = useState<number>(88);

  const isCrash = impactScrub >= 58;
  const peakG = (3.4 + (impactScrub / 100) * 5.6).toFixed(2);
  const zRatio = (0.91 - (impactScrub / 100) * 0.64).toFixed(2);
  const audioScore = Math.round(14 + (impactScrub / 100) * 78);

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
      gsap.from(".carto-reveal", {
        y: 18,
        opacity: 0,
        duration: 0.65,
        stagger: 0.08,
        ease: "power3.out",
        clearProps: "transform",
      });
    }, stageRef);
    return () => ctx.revert();
  }, [prefersReduced]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReduced || !stackRef.current || !rxRef.current || !ryRef.current) {
      return;
    }
    const rect = stackRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    rxRef.current(exploded ? 12 - ny * 10 : -ny * 7);
    ryRef.current(exploded ? -10 + nx * 12 : nx * 8);
  };

  const handlePointerLeave = () => {
    if (prefersReduced || !rxRef.current || !ryRef.current) return;
    rxRef.current(exploded ? 11 : 0);
    ryRef.current(exploded ? -9 : 0);
  };

  return (
    <div
      ref={stageRef}
      style={{
        background:
          "linear-gradient(140deg, #C9D1CE 0%, #B9C5C2 48%, #D2CEC6 100%)",
        color: "#1B2321",
        fontFamily: "var(--font-outfit), system-ui, sans-serif",
      }}
      className="relative min-h-[100dvh] overflow-x-hidden"
    >
      {/* Full-Bleed Animated SVG Topographic NH-16 Corridor Canvas */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none fixed inset-0 h-full w-full opacity-55"
      >
        <defs>
          <linearGradient id="nh16-stroke" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#B8843E" />
            <stop offset="48%" stopColor="#3B6E82" />
            <stop offset="100%" stopColor="#447A68" />
          </linearGradient>
        </defs>
        {/* Topographic Contour Rings */}
        <g fill="none" stroke="rgba(27,35,33,0.11)" strokeWidth="1">
          <path d="M-80,760 C240,680 390,480 680,450 C980,420 1160,210 1520,140" />
          <path d="M-60,820 C270,730 430,520 710,490 C1020,460 1200,260 1540,190" />
          <path d="M-40,690 C210,610 350,420 640,390 C940,360 1110,160 1480,90" />
          <path d="M120,930 C410,780 620,650 860,600 C1120,545 1290,410 1500,320" />
          <ellipse cx="320" cy="240" rx="220" ry="130" />
          <ellipse cx="320" cy="240" rx="150" ry="86" />
          <ellipse cx="1090" cy="680" rx="260" ry="150" />
          <ellipse cx="1090" cy="680" rx="170" ry="96" />
        </g>

        {/* NH-16 Highway Spline: Khordha -> Pitapalli -> AIIMS BBSR -> Cuttack */}
        <path
          d="M110,790 Q460,570 760,460 T1320,160"
          fill="none"
          stroke="rgba(27,35,33,0.16)"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <path
          d="M110,790 Q460,570 760,460 T1320,160"
          fill="none"
          stroke="url(#nh16-stroke)"
          strokeWidth="2.5"
          strokeDasharray="10 14"
          className={prefersReduced ? "" : "animate-[dashFlow_14s_linear_infinite]"}
        />

        {/* Corridor Waypoint Nodes */}
        <g fontFamily="var(--font-jetbrains), monospace" fontSize="10" fill="#1B2321" opacity="0.68">
          <circle cx="170" cy="750" r="5" fill="#B8843E" />
          <text x="184" y="754">KHORDHA BYPASS</text>
          <circle cx="520" cy="548" r="6" fill="#C96452" />
          <text x="534" y="552">PITAPALLI · 20.2362° N</text>
          <circle cx="890" cy="392" r="6" fill="#447A68" />
          <text x="904" y="396">AIIMS BBSR L1</text>
          <circle cx="1260" cy="196" r="5" fill="#3B6E82" />
          <text x="1150" y="182">SCB CUTTACK L1</text>
        </g>
      </svg>

      {/* Fixed Fine Mineral Grain */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-40 opacity-[0.035]"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />

      {/* Minimal Top-Left Cartographic Compass Bar */}
      <header className="relative z-20 mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 pt-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#1B2321]/15 bg-[#F2F0EA]/80 backdrop-blur-md">
            <Compass className="h-5 w-5 text-[#3B6E82]" weight="light" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight">
              PRANA-108 · Kinetic Cartography
            </div>
            <div className="font-mono text-[10px] tracking-[0.12em] text-[#1B2321]/65">
              NH-16 TOPOGRAPHIC SPATIAL ATLAS
            </div>
          </div>
        </div>

        {/* Variant Switcher */}
        <nav
          aria-label="Mood board architecture switcher"
          className="flex items-center gap-1 rounded-full border border-[#1B2321]/15 bg-[#F2F0EA]/75 p-1 backdrop-blur-md"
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
              className={`min-h-[38px] rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                active === tab.id
                  ? "bg-[#1B2321] text-[#F2F0EA] shadow-sm"
                  : "text-[#1B2321]/75 hover:bg-[#1B2321]/8"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Spatial Canvas */}
      <main className="relative z-10 mx-auto grid max-w-7xl grid-cols-1 lg:grid-cols-12 gap-10 px-6 py-10 lg:py-14 items-center">
        {/* LEFT COLUMN (42%): Topographic Narrative + Live Crash-vs-Pothole Scrubber */}
        <section className="lg:col-span-5 space-y-7">
          <div className="carto-reveal space-y-3">
            <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-[1.04] text-[#1B2321]">
              Terrain-aware golden-hour dispatch.
            </h1>
            <p className="text-sm sm:text-base leading-relaxed text-[#1B2321]/80 max-w-md">
              Built like a modern topographic instrument: smoked parchment planes
              hover directly over the NH-16 Odisha contour corridor, separating
              road-shock filtering from live trauma routing.
            </p>
          </div>

          {/* Interactive Crash vs. Pothole Physics Scrubber */}
          <div className="carto-reveal rounded-2xl border border-[#1B2321]/12 bg-[#F2F0EA]/76 p-5 backdrop-blur-md space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#1B2321]/70">
                Multi-Modal Crash vs. Pothole Scrubber
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                  isCrash
                    ? "bg-[#C96452]/18 text-[#9E3F2E]"
                    : "bg-[#447A68]/18 text-[#2F5B4C]"
                }`}
              >
                {isCrash ? "CRASH VERIFIED" : "POTHOLE REJECTED"}
              </span>
            </div>

            <div className="space-y-2">
              <input
                type="range"
                min={0}
                max={100}
                value={impactScrub}
                aria-label="Scrub between deep pothole and highway crash"
                onChange={(e) => setImpactScrub(Number(e.target.value))}
                className="w-full accent-[#3B6E82] cursor-pointer"
              />
              <div className="flex justify-between font-mono text-[10px] text-[#1B2321]/65">
                <button
                  type="button"
                  onClick={() => setImpactScrub(18)}
                  className="hover:underline cursor-pointer"
                >
                  Deep Pothole Preset
                </button>
                <button
                  type="button"
                  onClick={() => setImpactScrub(88)}
                  className="hover:underline cursor-pointer"
                >
                  NH-16 8.4G Crash Preset
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 font-mono tabular-nums">
              <div className="rounded-xl bg-[#C9D1CE]/55 p-2.5">
                <div className="text-[10px] text-[#1B2321]/60">PEAK G</div>
                <div
                  className="text-base font-bold"
                  style={{ color: isCrash ? "#C96452" : "#447A68" }}
                >
                  {peakG} G
                </div>
              </div>
              <div className="rounded-xl bg-[#C9D1CE]/55 p-2.5">
                <div className="text-[10px] text-[#1B2321]/60">Z-AXIS RATIO</div>
                <div className="text-base font-bold text-[#3B6E82]">
                  {zRatio}
                </div>
              </div>
              <div className="rounded-xl bg-[#C9D1CE]/55 p-2.5">
                <div className="text-[10px] text-[#1B2321]/60">AUDIO FUSE</div>
                <div className="text-base font-bold text-[#1B2321]">
                  {audioScore}%
                </div>
              </div>
            </div>
          </div>

          {/* Compact Floating Token Strip */}
          <div className="carto-reveal flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              {TOKENS.map((t) => (
                <div
                  key={t.hex}
                  title={`${t.name} ${t.hex}`}
                  className="flex items-center gap-1.5 rounded-full border border-[#1B2321]/12 bg-[#F2F0EA]/70 px-2.5 py-1"
                >
                  <span
                    className="h-3 w-3 rounded-full border border-[#1B2321]/20"
                    style={{ backgroundColor: t.hex }}
                  />
                  <span className="font-mono text-[10px] text-[#1B2321]/80">
                    {t.hex}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN (58%): Interactive 3D Exploded Z-Stack */}
        <section
          className="lg:col-span-7 space-y-4"
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
        >
          <div className="flex items-center justify-between px-1">
            <span className="font-mono text-[11px] uppercase tracking-wider text-[#1B2321]/70">
              3D Spatial Layer Stack · Move pointer or click layer
            </span>
            <button
              type="button"
              onClick={() => setExploded((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#1B2321]/18 bg-[#F2F0EA]/80 px-3.5 py-1.5 text-xs font-semibold text-[#1B2321] hover:bg-[#F2F0EA] transition-transform active:scale-95 cursor-pointer"
            >
              <Stack className="h-3.5 w-3.5" weight="light" />
              <span>{exploded ? "Collapse Z-Layers" : "Explode 3D Layers"}</span>
            </button>
          </div>

          <div style={{ perspective: "1200px" }} className="py-4">
            <div
              ref={stackRef}
              style={{
                transformStyle: "preserve-3d",
                transform: exploded
                  ? "rotateX(11deg) rotateY(-9deg)"
                  : "rotateX(0deg) rotateY(0deg)",
                transition: prefersReduced
                  ? "none"
                  : "transform 0.65s cubic-bezier(0.32, 0.72, 0, 1)",
              }}
              className="relative flex flex-col gap-4"
            >
              {/* Layer 3 — Trauma Bay Layer */}
              <button
                type="button"
                onClick={() => setFocusedLayer(3)}
                style={{
                  transform: prefersReduced
                    ? "none"
                    : exploded
                      ? `translateZ(${focusedLayer === 3 ? 64 : 44}px) translateY(-6px)`
                      : "translateZ(0px)",
                  transition: "transform 0.55s cubic-bezier(0.32, 0.72, 0, 1)",
                }}
                className={`w-full text-left rounded-2xl border p-5 backdrop-blur-md shadow-[0_24px_45px_-22px_rgba(27,35,33,0.28)] cursor-pointer ${
                  focusedLayer === 3
                    ? "border-[#447A68] bg-[#F2F0EA]/92"
                    : "border-[#1B2321]/14 bg-[#F2F0EA]/78"
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#447A68]/15 text-[#447A68]">
                      <FirstAidKit className="h-5 w-5" weight="light" />
                    </div>
                    <div>
                      <div className="font-mono text-[10px] font-semibold text-[#447A68]">
                        Z-LAYER 03 · TRAUMA BAY READINESS
                      </div>
                      <div className="text-base font-bold text-[#1B2321]">
                        AIIMS Bhubaneswar (Level-1 Trauma)
                      </div>
                    </div>
                  </div>
                  <span className="rounded-full bg-[#447A68]/15 px-3 py-1 font-mono text-[11px] font-bold text-[#447A68]">
                    SCORE 93
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 font-mono text-[11px] text-[#1B2321]/80">
                  <span>CT: ONLINE</span>
                  <span>·</span>
                  <span>BLOOD BANK: OK</span>
                  <span>·</span>
                  <span>NEURO OT: READY</span>
                  <span>·</span>
                  <span>ICU BEDS: 8</span>
                </div>
              </button>

              {/* Layer 2 — 108 Unit Vector */}
              <button
                type="button"
                onClick={() => setFocusedLayer(2)}
                style={{
                  transform: prefersReduced
                    ? "none"
                    : exploded
                      ? `translateZ(${focusedLayer === 2 ? 42 : 20}px)`
                      : "translateZ(0px)",
                  transition: "transform 0.55s cubic-bezier(0.32, 0.72, 0, 1)",
                }}
                className={`w-full text-left rounded-2xl border p-5 backdrop-blur-md shadow-[0_24px_45px_-22px_rgba(27,35,33,0.25)] cursor-pointer ${
                  focusedLayer === 2
                    ? "border-[#3B6E82] bg-[#F2F0EA]/92"
                    : "border-[#1B2321]/14 bg-[#F2F0EA]/78"
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#3B6E82]/15 text-[#3B6E82]">
                      <Path className="h-5 w-5" weight="light" />
                    </div>
                    <div>
                      <div className="font-mono text-[10px] font-semibold text-[#3B6E82]">
                        Z-LAYER 02 · ANTI-REFERRAL 108 VECTOR
                      </div>
                      <div className="text-base font-bold text-[#1B2321]">
                        {isCrash
                          ? "OD-108-BBSR-01 → Bypassing PHC Janla Trap"
                          : "Standby — No False Dispatch Triggered"}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-bold tabular-nums text-[#3B6E82]">
                    {isCrash ? "13.3 min" : "—"}
                  </span>
                </div>
                <p className="mt-2 text-xs text-[#1B2321]/75">
                  {isCrash
                    ? "Nearest clinic (PHC Janla, 6.8 min) lacks CT & neuro trauma; routing directly to Level-1 saves ~38 min secondary transfer."
                    : "Vertical Z-impulse ratio (0.89) and low-frequency thump match road pothole signature."}
                </p>
              </button>

              {/* Layer 1 — Road Telemetry & Legal Shield */}
              <button
                type="button"
                onClick={() => setFocusedLayer(1)}
                style={{
                  transform: prefersReduced
                    ? "none"
                    : exploded
                      ? `translateZ(${focusedLayer === 1 ? 18 : 0}px) translateY(6px)`
                      : "translateZ(0px)",
                  transition: "transform 0.55s cubic-bezier(0.32, 0.72, 0, 1)",
                }}
                className={`w-full text-left rounded-2xl border p-5 backdrop-blur-md shadow-[0_24px_45px_-22px_rgba(27,35,33,0.22)] cursor-pointer ${
                  focusedLayer === 1
                    ? "border-[#C96452] bg-[#F2F0EA]/92"
                    : "border-[#1B2321]/14 bg-[#F2F0EA]/78"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className="flex h-10 w-10 items-center justify-center rounded-xl"
                      style={{
                        backgroundColor: isCrash
                          ? "rgba(201,100,82,0.16)"
                          : "rgba(184,132,62,0.16)",
                        color: isCrash ? "#C96452" : "#B8843E",
                      }}
                    >
                      {isCrash ? (
                        <WarningOctagon className="h-5 w-5" weight="light" />
                      ) : (
                        <Radio className="h-5 w-5" weight="light" />
                      )}
                    </div>
                    <div>
                      <div className="font-mono text-[10px] font-semibold text-[#C96452]">
                        Z-LAYER 01 · EDGE IMU + BYSTANDER SHIELD
                      </div>
                      <div className="text-base font-bold text-[#1B2321]">
                        {peakG} G · Offline SMS 29B · P108:E7UBM...
                      </div>
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-[#447A68]/14 px-3 py-1 text-[11px] font-semibold text-[#2F5B4C]">
                    <ShieldCheck className="h-3.5 w-3.5" weight="light" />
                    <span>Sec 134A · PM-RAHAT ₹1.5L</span>
                  </div>
                </div>
              </button>
            </div>
          </div>
        </section>
      </main>

      <style jsx>{`
        @keyframes dashFlow {
          to {
            stroke-dashoffset: -120;
          }
        }
      `}</style>
    </div>
  );
}
