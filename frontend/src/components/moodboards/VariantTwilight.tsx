"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { motion, useReducedMotion } from "framer-motion";
import {
  Ambulance,
  Hospital,
  Planet,
  ShieldCheck,
  Sparkle,
} from "@phosphor-icons/react";
import type { VariantId } from "./VariantCartography";

interface VariantProps {
  active: VariantId;
  onSelect: (id: VariantId) => void;
}

interface OrbitalFacility {
  id: string;
  short: string;
  name: string;
  level: string;
  etaMin: number;
  angleDeg: number;
  hasCt: boolean;
  hasBlood: boolean;
  icuFree: number;
  isTrap?: boolean;
}

const INITIAL_NODES: OrbitalFacility[] = [
  {
    id: "aiims",
    short: "AIIMS L1",
    name: "AIIMS Bhubaneswar",
    level: "LEVEL-1 TRAUMA",
    etaMin: 13.3,
    angleDeg: -55,
    hasCt: true,
    hasBlood: true,
    icuFree: 8,
  },
  {
    id: "apollo",
    short: "APOLLO L2",
    name: "Apollo Hospitals BBSR",
    level: "LEVEL-2 TERTIARY",
    etaMin: 25.9,
    angleDeg: 20,
    hasCt: true,
    hasBlood: true,
    icuFree: 5,
  },
  {
    id: "kalinga",
    short: "KALINGA L2",
    name: "Kalinga Hospital",
    level: "LEVEL-2 TERTIARY",
    etaMin: 27.6,
    angleDeg: 95,
    hasCt: true,
    hasBlood: true,
    icuFree: 4,
  },
  {
    id: "scb",
    short: "SCB L1",
    name: "SCB Medical Cuttack",
    level: "LEVEL-1 TRAUMA",
    etaMin: 52.3,
    angleDeg: 170,
    hasCt: true,
    hasBlood: true,
    icuFree: 12,
  },
  {
    id: "janla",
    short: "PHC JANLA",
    name: "PHC Janla / Tomando",
    level: "REFERRAL TRAP",
    etaMin: 6.8,
    angleDeg: 245,
    hasCt: false,
    hasBlood: false,
    icuFree: 0,
    isTrap: true,
  },
];

function computeScore(f: OrbitalFacility): number {
  if (f.isTrap || !f.hasCt || f.icuFree === 0) return 18;
  let s = f.level.includes("LEVEL-1") ? 96 : 84;
  if (!f.hasBlood) s -= 24;
  s -= Math.round((f.etaMin - 10) * 0.45);
  return Math.max(25, Math.min(98, s));
}

export function VariantTwilight({ active, onSelect }: VariantProps) {
  const prefersReduced = useReducedMotion();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const horizonRef = useRef<HTMLDivElement | null>(null);

  const [nodes, setNodes] = useState<OrbitalFacility[]>(INITIAL_NODES);
  const [selectedId, setSelectedId] = useState<string>("aiims");

  useEffect(() => {
    if (prefersReduced || !rootRef.current) return;
    const ctx = gsap.context(() => {
      gsap.from(".twi-in", {
        y: 18,
        opacity: 0,
        duration: 0.65,
        stagger: 0.08,
        ease: "power3.out",
        clearProps: "transform",
      });
    }, rootRef);
    return () => ctx.revert();
  }, [prefersReduced]);

  const selectedNode = nodes.find((n) => n.id === selectedId) || nodes[0];
  const selectedScore = computeScore(selectedNode);

  const toggleCapability = (field: "hasCt" | "hasBlood" | "icu") => {
    setNodes((prev) => {
      const updated = prev.map((n) => {
        if (n.id !== selectedId) return n;
        if (field === "hasCt") return { ...n, hasCt: !n.hasCt };
        if (field === "hasBlood") return { ...n, hasBlood: !n.hasBlood };
        return { ...n, icuFree: n.icuFree > 0 ? 0 : 6 };
      });
      // If active hospital dropped CT or ICU, auto-reroute orbit to best capable hospital
      const curr = updated.find((n) => n.id === selectedId);
      if (curr && (!curr.hasCt || curr.icuFree === 0)) {
        const best = [...updated]
          .filter((n) => !n.isTrap && n.hasCt && n.icuFree > 0)
          .sort((a, b) => computeScore(b) - computeScore(a))[0];
        if (best) setSelectedId(best.id);
      }
      return updated;
    });
  };

  return (
    <div
      ref={rootRef}
      style={{
        background:
          "linear-gradient(145deg, #3A3F58 0%, #484D6B 52%, #364454 100%)",
        color: "#F2EFF7",
        fontFamily: "var(--font-figtree), system-ui, sans-serif",
      }}
      className="relative min-h-[100dvh] overflow-x-hidden pb-28"
    >
      {/* Soft Pastel Atmospheric Glow Orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div
          className="absolute -top-24 -left-20 h-[440px] w-[440px] rounded-full blur-3xl opacity-30"
          style={{ backgroundColor: "#A6B8F0" }}
        />
        <div
          className="absolute bottom-10 right-0 h-[480px] w-[480px] rounded-full blur-3xl opacity-25"
          style={{ backgroundColor: "#8AD1B3" }}
        />
      </div>

      {/* Fixed Fine Grain */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-40 opacity-[0.03]"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />

      {/* Main Content — ZERO Top Navbar */}
      <main className="relative z-10 mx-auto max-w-7xl px-6 pt-12 lg:pt-14 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        {/* LEFT: 3D Tilted Command Horizon */}
        <section className="lg:col-span-5 space-y-6">
          <div className="twi-in space-y-3">
            <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-[#A6B8F0]">
              <Planet className="h-4 w-4" weight="light" />
              <span>PRANA-108 · TWILIGHT COMMAND HORIZON</span>
            </div>
            <h1
              style={{ fontFamily: "var(--font-syne), sans-serif" }}
              className="text-4xl sm:text-5xl font-bold tracking-tight leading-[1.04] text-[#F2EFF7]"
            >
              Twilight Pastel Telemetry
            </h1>
            <p className="text-sm sm:text-base leading-relaxed text-[#F2EFF7]/78">
              Rich dusk indigo-plum glass eliminates harsh black glare during
              nighttime 108 shifts. Docked navigation stays at thumb reach while
              hospitals orbit live readiness.
            </p>
          </div>

          {/* 3D Perspective Tilted Horizon Telemetry Console */}
          <div style={{ perspective: "1000px" }} className="twi-in">
            <div
              ref={horizonRef}
              style={{
                transform: prefersReduced
                  ? "none"
                  : "rotateX(8deg) rotateY(4deg)",
                background:
                  "linear-gradient(160deg, rgba(74,81,110,0.62), rgba(54,68,84,0.62))",
                boxShadow:
                  "inset 0 1px 1px rgba(242,239,247,0.18), 0 26px 50px -22px rgba(18,20,34,0.65)",
              }}
              className="rounded-3xl border border-[#F2EFF7]/14 p-5 backdrop-blur-xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold text-[#E08E93]">
                  <span className="h-2 w-2 rounded-full bg-[#E08E93]" />
                  INC-616DD · 8.42 G CRASH LOCKED
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#A6B8F0]">
                  <Ambulance className="h-3.5 w-3.5" weight="light" />
                  OD-108-BBSR-01
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2.5 font-mono tabular-nums">
                <div className="rounded-2xl bg-[#3A3F58]/70 border border-[#F2EFF7]/10 p-3">
                  <div className="text-[10px] text-[#F2EFF7]/55">LOCKED ER</div>
                  <div className="mt-1 text-xs font-bold text-[#8AD1B3] truncate">
                    {selectedNode.short}
                  </div>
                </div>
                <div className="rounded-2xl bg-[#3A3F58]/70 border border-[#F2EFF7]/10 p-3">
                  <div className="text-[10px] text-[#F2EFF7]/55">ETA</div>
                  <div className="mt-1 text-sm font-bold text-[#A6B8F0]">
                    {selectedNode.etaMin.toFixed(1)}m
                  </div>
                </div>
                <div className="rounded-2xl bg-[#3A3F58]/70 border border-[#F2EFF7]/10 p-3">
                  <div className="text-[10px] text-[#F2EFF7]/55">PM-RAHAT</div>
                  <div className="mt-1 text-sm font-bold text-[#E4B082]">
                    ₹1.5L
                  </div>
                </div>
              </div>

              {/* Interactive ER Readiness Toggles (triggers live orbital reroute!) */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between text-[11px] text-[#F2EFF7]/70">
                  <span>Live ER Capability Toggles (Click to test reroute)</span>
                  <span className="font-mono text-[#8AD1B3]">
                    {selectedNode.name}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => toggleCapability("hasCt")}
                    className={`rounded-xl border px-3 py-2 font-mono text-[11px] font-bold transition-all active:scale-95 cursor-pointer ${
                      selectedNode.hasCt
                        ? "border-[#8AD1B3]/50 bg-[#8AD1B3]/18 text-[#8AD1B3]"
                        : "border-[#E08E93]/60 bg-[#E08E93]/20 text-[#E08E93]"
                    }`}
                  >
                    CT: {selectedNode.hasCt ? "ON" : "DOWN"}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleCapability("hasBlood")}
                    className={`rounded-xl border px-3 py-2 font-mono text-[11px] font-bold transition-all active:scale-95 cursor-pointer ${
                      selectedNode.hasBlood
                        ? "border-[#8AD1B3]/50 bg-[#8AD1B3]/18 text-[#8AD1B3]"
                        : "border-[#E4B082]/60 bg-[#E4B082]/20 text-[#E4B082]"
                    }`}
                  >
                    BLOOD: {selectedNode.hasBlood ? "ON" : "LOW"}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleCapability("icu")}
                    className={`rounded-xl border px-3 py-2 font-mono text-[11px] font-bold transition-all active:scale-95 cursor-pointer ${
                      selectedNode.icuFree > 0
                        ? "border-[#A6B8F0]/50 bg-[#A6B8F0]/18 text-[#A6B8F0]"
                        : "border-[#E08E93]/60 bg-[#E08E93]/20 text-[#E08E93]"
                    }`}
                  >
                    ICU: {selectedNode.icuFree}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Compact Twilight Palette Dots + Rah-Veer line */}
          <div className="twi-in flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="inline-flex items-center gap-1.5 text-xs text-[#8AD1B3]">
              <ShieldCheck className="h-4 w-4" weight="light" />
              Sec. 134A Rah-Veer ₹25,000 Bystander Shield
            </span>
            <div className="flex items-center gap-2">
              {["#3A3F58", "#E08E93", "#E4B082", "#8AD1B3", "#A6B8F0"].map(
                (hex) => (
                  <span
                    key={hex}
                    title={hex}
                    className="h-3.5 w-3.5 rounded-full border border-[#F2EFF7]/30"
                    style={{ backgroundColor: hex }}
                  />
                )
              )}
            </div>
          </div>
        </section>

        {/* RIGHT: Interactive 3D Orbital Trauma Readiness Ring */}
        <section className="lg:col-span-7 flex flex-col items-center justify-center twi-in">
          <div
            style={{ perspective: "1100px" }}
            className="relative flex h-[430px] w-full max-w-[460px] items-center justify-center"
          >
            {/* Tilted Concentric Orbit Stage */}
            <div
              style={{
                transform: prefersReduced ? "none" : "rotateX(12deg)",
                transformStyle: "preserve-3d",
              }}
              className="relative flex h-[380px] w-[380px] items-center justify-center"
            >
              {/* Outer Dashed Orbit */}
              <div className="absolute inset-0 rounded-full border border-dashed border-[#A6B8F0]/35" />
              {/* Middle Glow Orbit */}
              <div className="absolute inset-8 rounded-full border border-[#8AD1B3]/25 bg-[#3A3F58]/35 backdrop-blur-md" />

              {/* Rotating 108 Vector Pointer */}
              <motion.div
                animate={{ rotate: selectedNode.angleDeg }}
                transition={
                  prefersReduced
                    ? { duration: 0 }
                    : { type: "spring", stiffness: 180, damping: 22 }
                }
                className="pointer-events-none absolute inset-0 flex items-center justify-center"
              >
                <div
                  style={{
                    background:
                      "linear-gradient(90deg, transparent 50%, rgba(166,184,240,0.85) 100%)",
                  }}
                  className="h-[2px] w-full opacity-80"
                />
              </motion.div>

              {/* Central Score Core */}
              <div
                style={{
                  background:
                    "radial-gradient(circle at 30% 25%, rgba(166,184,240,0.22), rgba(58,63,88,0.88))",
                  boxShadow:
                    "inset 0 1px 1px rgba(242,239,247,0.22), 0 20px 40px -15px rgba(15,18,32,0.7)",
                }}
                className="relative z-10 flex h-44 w-44 flex-col items-center justify-center rounded-full border border-[#F2EFF7]/20 p-4 text-center"
              >
                <Hospital
                  className="h-5 w-5 text-[#A6B8F0]"
                  weight="light"
                />
                <div className="mt-1 font-mono text-[10px] tracking-widest text-[#F2EFF7]/65">
                  {selectedNode.level}
                </div>
                <div
                  style={{
                    color: selectedNode.isTrap ? "#E4B082" : "#8AD1B3",
                  }}
                  className="mt-1 font-mono text-3xl font-extrabold tabular-nums"
                >
                  {selectedScore}
                  <span className="text-xs opacity-65">/100</span>
                </div>
                <div className="mt-0.5 text-xs font-bold text-[#F2EFF7] leading-tight">
                  {selectedNode.name}
                </div>
              </div>

              {/* 5 Orbital Hospital Nodes */}
              {nodes.map((node) => {
                const rad = (node.angleDeg * Math.PI) / 180;
                const radius = 178;
                const x = Math.cos(rad) * radius;
                const y = Math.sin(rad) * radius;
                const isSel = node.id === selectedId;
                const accent = node.isTrap
                  ? "#E4B082"
                  : node.hasCt && node.icuFree > 0
                    ? "#8AD1B3"
                    : "#E08E93";

                return (
                  <motion.button
                    key={node.id}
                    type="button"
                    onClick={() => setSelectedId(node.id)}
                    onMouseEnter={() => setSelectedId(node.id)}
                    whileHover={prefersReduced ? undefined : { scale: 1.08 }}
                    whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                    style={{
                      transform: `translate(${x}px, ${y}px)`,
                      backgroundColor: isSel
                        ? "rgba(242,239,247,0.95)"
                        : "rgba(58,63,88,0.88)",
                      color: isSel ? "#2B3045" : "#F2EFF7",
                      borderColor: accent,
                    }}
                    className="absolute z-20 rounded-full border px-3 py-1.5 text-left shadow-lg backdrop-blur-md cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold whitespace-nowrap">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: accent }}
                      />
                      <span>{node.short}</span>
                      <span className="opacity-70">{node.etaMin}m</span>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          </div>

          <p className="font-mono text-[11px] text-[#F2EFF7]/65 text-center">
            Hover or click any orbital NH-16 node to steer the 108 readiness
            vector
          </p>
        </section>
      </main>

      {/* FLOATING MAGNETIC BOTTOM DOCK (No top navbar!) */}
      <div className="fixed bottom-5 inset-x-0 z-30 flex justify-center px-4 pointer-events-none">
        <nav
          aria-label="Mood board magnetic bottom dock"
          style={{
            background: "rgba(58, 63, 88, 0.78)",
            boxShadow:
              "inset 0 1px 1px rgba(242,239,247,0.18), 0 20px 44px -12px rgba(12,14,26,0.75)",
          }}
          className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-[#F2EFF7]/18 p-1.5 backdrop-blur-xl"
        >
          {(
            [
              { id: "1", label: "1 · Kinetic Cartography" },
              { id: "2", label: "2 · Swiss Editorial" },
              { id: "3", label: "3 · Twilight Telemetry" },
            ] as const
          ).map((tab) => {
            const isSel = active === tab.id;
            return (
              <motion.button
                key={tab.id}
                type="button"
                data-variant-btn={tab.id}
                onClick={() => onSelect(tab.id)}
                whileHover={prefersReduced ? undefined : { y: -2 }}
                whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                className={`min-h-[40px] rounded-full px-4 py-2 text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                  isSel
                    ? "bg-[#F2EFF7] text-[#3A3F58] shadow-sm"
                    : "text-[#F2EFF7]/80 hover:bg-[#F2EFF7]/10"
                }`}
              >
                {isSel && (
                  <Sparkle className="h-3.5 w-3.5 text-[#3A3F58]" weight="fill" />
                )}
                <span>{tab.label}</span>
              </motion.button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
