"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Cylinder, Planet } from "@phosphor-icons/react";
import {
  CONFUSION_LABELS,
  CONFUSION_MATRIX,
  EVAL_METRICS,
} from "./evalData";

export function OptionCapsules3D() {
  const prefersReduced = useReducedMotion();
  const [activeId, setActiveId] = useState<string>("acc");
  const [activeRow, setActiveRow] = useState<number>(1);

  const selected =
    EVAL_METRICS.find((m) => m.id === activeId) || EVAL_METRICS[3];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* LEFT: 3D Volumetric Glass Capsules with Elliptical Meniscus Caps */}
      <section
        style={{
          background: "rgba(74, 81, 110, 0.52)",
          boxShadow: "inset 0 1px 1px rgba(242,239,247,0.16)",
        }}
        className="lg:col-span-6 rounded-3xl border border-[#F2EFF7]/14 p-6 backdrop-blur-md flex flex-col justify-between gap-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-[#8AD1B3]">
              <Cylinder className="h-4 w-4" weight="light" />
              <span>VOLUMETRIC GLASS TUBES · ELLIPTICAL 3D MENISCUS</span>
            </div>
            <h2
              style={{ fontFamily: "var(--font-syne), sans-serif" }}
              className="mt-1 text-xl font-bold text-[#F2EFF7]"
            >
              3D Volumetric Accuracy Capsules
            </h2>
          </div>
          <span
            className="rounded-full px-3 py-1 font-mono text-xs font-extrabold tabular-nums"
            style={{
              backgroundColor: `${selected.color}26`,
              color: selected.color,
            }}
          >
            {selected.label}: {selected.value.toFixed(1)}%
          </span>
        </div>

        {/* Capsules Perspective Stage */}
        <div
          style={{ perspective: "1100px" }}
          className="relative flex min-h-[320px] items-end justify-around gap-3 sm:gap-5 px-3 pt-10 pb-8 rounded-3xl border border-[#F2EFF7]/12 bg-[#343A52]/65"
        >
          {/* Stage Plinth Reflection */}
          <div
            aria-hidden="true"
            style={{
              transform: "rotateX(72deg)",
              background:
                "radial-gradient(ellipse at center, rgba(166,184,240,0.16), transparent 70%)",
            }}
            className="pointer-events-none absolute inset-x-8 bottom-1 h-16"
          />

          {EVAL_METRICS.map((m) => {
            const isSel = activeId === m.id;
            const fillPct = Math.max(25, Math.min(98, m.value));
            return (
              <motion.button
                key={m.id}
                type="button"
                onMouseEnter={() => setActiveId(m.id)}
                onClick={() => setActiveId(m.id)}
                animate={
                  prefersReduced
                    ? undefined
                    : { y: isSel ? -10 : 0, scale: isSel ? 1.04 : 1 }
                }
                transition={{ type: "spring", stiffness: 260, damping: 22 }}
                className="relative flex flex-col items-center cursor-pointer focus:outline-none"
              >
                {/* Value Pill */}
                <span
                  className="mb-2.5 font-mono text-xs font-extrabold tabular-nums"
                  style={{ color: isSel ? m.color : "#F2EFF7" }}
                >
                  {m.value.toFixed(1)}%
                </span>

                {/* Frosted Cylindrical Tube */}
                <div
                  style={{
                    width: "52px",
                    height: "190px",
                    background:
                      "linear-gradient(90deg, rgba(242,239,247,0.16) 0%, rgba(242,239,247,0.04) 45%, rgba(20,24,38,0.28) 100%)",
                    boxShadow: isSel
                      ? `inset 0 0 0 1px rgba(242,239,247,0.34), 0 18px 34px -10px ${m.glow}`
                      : "inset 0 0 0 1px rgba(242,239,247,0.18)",
                  }}
                  className="relative overflow-hidden rounded-full backdrop-blur-sm"
                >
                  {/* Top Glass Rim Ellipse */}
                  <div
                    style={{
                      background:
                        "radial-gradient(ellipse at center, rgba(242,239,247,0.24), rgba(242,239,247,0.05))",
                    }}
                    className="absolute top-0 inset-x-0 h-4 rounded-full border-b border-[#F2EFF7]/25 z-20"
                  />

                  {/* Volumetric Liquid Column */}
                  <motion.div
                    initial={prefersReduced ? false : { height: "30%" }}
                    animate={{ height: `${fillPct}%` }}
                    transition={
                      prefersReduced
                        ? { duration: 0 }
                        : { duration: 0.85, ease: [0.32, 0.72, 0, 1] }
                    }
                    style={{
                      background: `linear-gradient(90deg, ${m.color}F0 0%, ${m.colorDeep}D8 72%, rgba(30,35,54,0.65) 100%)`,
                    }}
                    className="absolute bottom-0 inset-x-0 rounded-b-full"
                  >
                    {/* Elliptical Meniscus Cap */}
                    <div
                      style={{
                        backgroundColor: m.color,
                        boxShadow: `0 0 16px ${m.glow}`,
                      }}
                      className="absolute -top-2 inset-x-0 h-4 rounded-full border border-[#F2EFF7]/55"
                    />
                  </motion.div>

                  {/* Vertical Specular Glass Reflection */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-3 bottom-3 left-2 w-2 rounded-full bg-white/20 blur-[1px] z-10"
                  />
                </div>

                {/* Ground Elliptical Shadow */}
                <div
                  aria-hidden="true"
                  style={{
                    background: isSel ? m.glow : "rgba(14,16,30,0.45)",
                  }}
                  className="mt-2.5 h-2.5 w-11 rounded-full blur-[3px]"
                />

                <span className="mt-2 font-mono text-[10px] font-bold text-[#F2EFF7]/80">
                  {m.short}
                </span>
              </motion.button>
            );
          })}
        </div>

        <p className="font-mono text-[11px] text-[#F2EFF7]/65">
          CSS volumetric cylinders with curved glass specular reflection &amp;
          3D elliptical meniscus
        </p>
      </section>

      {/* RIGHT: 3D Tilted Orbital Accuracy Dome + Layered 3D Matrix Cards */}
      <section
        style={{
          background: "rgba(74, 81, 110, 0.52)",
          boxShadow: "inset 0 1px 1px rgba(242,239,247,0.16)",
        }}
        className="lg:col-span-6 rounded-3xl border border-[#F2EFF7]/14 p-6 backdrop-blur-md flex flex-col justify-between gap-5"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-[#C3B1E1]">
              <Planet className="h-4 w-4" weight="light" />
              <span>TILTED 3D ORBITAL RINGS · LAYERED MATRIX DECK</span>
            </div>
            <h2
              style={{ fontFamily: "var(--font-syne), sans-serif" }}
              className="mt-1 text-xl font-bold text-[#F2EFF7]"
            >
              Orbital Accuracy Dome &amp; Matrix Stack
            </h2>
          </div>
          <span className="font-mono text-xs font-bold text-[#8AD1B3]">
            97.9% ACC
          </span>
        </div>

        {/* Tilted 3D Concentric Ring Dome */}
        <div
          style={{ perspective: "1000px" }}
          className="flex items-center justify-center py-2"
        >
          <div
            style={{
              transformStyle: "preserve-3d",
              transform: "rotateX(34deg) rotateY(-10deg)",
            }}
            className="relative flex h-48 w-48 items-center justify-center"
          >
            {[
              { size: 192, z: 0, color: "#8AD1B3", pct: 97.9 },
              { size: 152, z: 16, color: "#A6B8F0", pct: 98.3 },
              { size: 112, z: 32, color: "#E4B082", pct: 95.0 },
            ].map((ring, idx) => (
              <div
                key={idx}
                style={{
                  width: `${ring.size}px`,
                  height: `${ring.size}px`,
                  transform: `translateZ(${ring.z}px)`,
                  borderColor: `${ring.color}90`,
                  boxShadow: `0 0 22px ${ring.color}28`,
                }}
                className="absolute rounded-full border-[5px] border-dashed flex items-center justify-center"
              />
            ))}
            <div
              style={{ transform: "translateZ(48px)" }}
              className="rounded-full bg-[#3A3F58]/90 border border-[#F2EFF7]/25 px-4 py-3 text-center shadow-xl"
            >
              <div className="font-mono text-[9px] text-[#F2EFF7]/65">
                HELD-OUT F1
              </div>
              <div className="font-mono text-lg font-extrabold text-[#C3B1E1] tabular-nums">
                96.7%
              </div>
            </div>
          </div>
        </div>

        {/* 3D Layered Matrix Deck (Row Fan-Out) */}
        <div className="space-y-2">
          {CONFUSION_MATRIX.map((row, rIdx) => {
            const isOpen = activeRow === rIdx;
            const total = row.reduce((a, b) => a + b, 0);
            return (
              <button
                key={CONFUSION_LABELS[rIdx]}
                type="button"
                onMouseEnter={() => setActiveRow(rIdx)}
                onClick={() => setActiveRow(rIdx)}
                className={`w-full text-left rounded-2xl border px-4 py-2.5 transition-all cursor-pointer ${
                  isOpen
                    ? "border-[#A6B8F0]/65 bg-[#3A3F58]/88 -translate-y-0.5 shadow-lg"
                    : "border-[#F2EFF7]/12 bg-[#3A3F58]/48 hover:bg-[#3A3F58]/70"
                }`}
              >
                <div className="flex items-center justify-between gap-3 font-mono text-xs">
                  <span className="font-bold text-[#F2EFF7]">
                    ACTUAL: {CONFUSION_LABELS[rIdx]} ({total})
                  </span>
                  <div className="flex items-center gap-2 tabular-nums">
                    {row.map((v, cIdx) => (
                      <span
                        key={cIdx}
                        className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                        style={{
                          backgroundColor:
                            rIdx === cIdx
                              ? "rgba(138,209,179,0.22)"
                              : cIdx === 0 && v > 0
                                ? "rgba(224,142,147,0.25)"
                                : "rgba(242,239,247,0.08)",
                          color:
                            rIdx === cIdx
                              ? "#8AD1B3"
                              : cIdx === 0 && v > 0
                                ? "#E08E93"
                                : "rgba(242,239,247,0.6)",
                        }}
                      >
                        {CONFUSION_LABELS[cIdx].slice(0, 3)}:{v}
                      </span>
                    ))}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
