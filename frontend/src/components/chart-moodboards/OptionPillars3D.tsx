"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { useReducedMotion } from "framer-motion";
import { Cube } from "@phosphor-icons/react";
import {
  CONFUSION_LABELS,
  CONFUSION_MATRIX,
  EVAL_METRICS,
} from "./evalData";

export function OptionPillars3D() {
  const prefersReduced = useReducedMotion();
  const barsStageRef = useRef<HTMLDivElement | null>(null);
  const matrixStageRef = useRef<HTMLDivElement | null>(null);

  const [hoveredMetric, setHoveredMetric] = useState<string>("recall");
  const [hoveredCell, setHoveredCell] = useState<{
    r: number;
    c: number;
    val: number;
  }>({ r: 1, c: 0, val: 3 });

  useEffect(() => {
    if (prefersReduced) return;
    const attachTilt = (
      el: HTMLDivElement | null,
      baseRx: number,
      baseRy: number
    ) => {
      if (!el) return () => {};
      const rx = gsap.quickTo(el, "rotateX", {
        duration: 0.5,
        ease: "power3.out",
      });
      const ry = gsap.quickTo(el, "rotateY", {
        duration: 0.5,
        ease: "power3.out",
      });
      const onMove = (e: PointerEvent) => {
        const rect = el.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        rx(baseRx - ny * 10);
        ry(baseRy + nx * 12);
      };
      const onLeave = () => {
        rx(baseRx);
        ry(baseRy);
      };
      el.addEventListener("pointermove", onMove);
      el.addEventListener("pointerleave", onLeave);
      return () => {
        el.removeEventListener("pointermove", onMove);
        el.removeEventListener("pointerleave", onLeave);
      };
    };

    const c1 = attachTilt(barsStageRef.current, 18, -16);
    const c2 = attachTilt(matrixStageRef.current, 38, -14);
    return () => {
      c1();
      c2();
    };
  }, [prefersReduced]);

  const activeMetric =
    EVAL_METRICS.find((m) => m.id === hoveredMetric) || EVAL_METRICS[1];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* LEFT: True CSS preserve-3d Isometric Extruded Glass Pillars */}
      <section
        style={{
          background: "rgba(74, 81, 110, 0.52)",
          boxShadow: "inset 0 1px 1px rgba(242,239,247,0.16)",
        }}
        className="lg:col-span-6 rounded-3xl border border-[#F2EFF7]/14 p-6 backdrop-blur-md flex flex-col justify-between gap-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-[#A6B8F0]">
              <Cube className="h-4 w-4" weight="light" />
              <span>CSS PRESERVE-3D · FRONT / SIDE / TOP EXTRUSION</span>
            </div>
            <h2
              style={{ fontFamily: "var(--font-syne), sans-serif" }}
              className="mt-1 text-xl font-bold text-[#F2EFF7]"
            >
              Isometric 3D Glass Pillars
            </h2>
          </div>

          <div className="rounded-2xl border border-[#F2EFF7]/14 bg-[#3A3F58]/80 px-3.5 py-2 text-right font-mono">
            <div className="text-[10px] text-[#F2EFF7]/60">
              {activeMetric.label}
            </div>
            <div
              className="text-lg font-extrabold tabular-nums"
              style={{ color: activeMetric.color }}
            >
              {activeMetric.value.toFixed(1)}%
            </div>
          </div>
        </div>

        {/* 3D Isometric Floor & Extruded Pillars */}
        <div
          style={{ perspective: "1100px" }}
          className="relative flex min-h-[320px] items-center justify-center py-6"
        >
          <div
            ref={barsStageRef}
            style={{
              transformStyle: "preserve-3d",
              transform: "rotateX(18deg) rotateY(-16deg)",
            }}
            className="relative flex items-end justify-center gap-5 sm:gap-7 px-6 pt-12 pb-8 rounded-3xl border border-[#F2EFF7]/14 bg-[#353B53]/55"
          >
            {/* Floor Perspective Grid */}
            <div
              aria-hidden="true"
              style={{
                transform: "translateZ(-2px)",
                backgroundImage:
                  "linear-gradient(to right, rgba(242,239,247,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(242,239,247,0.08) 1px, transparent 1px)",
                backgroundSize: "24px 24px",
              }}
              className="pointer-events-none absolute inset-0 rounded-3xl"
            />

            {EVAL_METRICS.map((m) => {
              const barH = Math.round(125 + (m.value - 88) * 9.5);
              const isHot = hoveredMetric === m.id;
              const depth = 38;
              return (
                <button
                  key={m.id}
                  type="button"
                  onMouseEnter={() => setHoveredMetric(m.id)}
                  onFocus={() => setHoveredMetric(m.id)}
                  onClick={() => setHoveredMetric(m.id)}
                  style={{
                    transformStyle: "preserve-3d",
                    transform: prefersReduced
                      ? "none"
                      : isHot
                        ? "translateZ(26px) translateY(-8px)"
                        : "translateZ(6px)",
                    transition:
                      "transform 0.45s cubic-bezier(0.32, 0.72, 0, 1)",
                  }}
                  className="group relative flex flex-col items-center cursor-pointer focus:outline-none"
                >
                  {/* Floating Readout Chip Above Pillar */}
                  <span
                    style={{
                      transform: `translateZ(${depth / 2}px)`,
                      backgroundColor: isHot
                        ? m.color
                        : "rgba(58, 63, 88, 0.9)",
                      color: isHot ? "#2B3240" : "#F2EFF7",
                    }}
                    className="mb-3 rounded-full border border-[#F2EFF7]/25 px-2 py-0.5 font-mono text-[10px] font-extrabold tabular-nums shadow-md"
                  >
                    {m.value.toFixed(1)}%
                  </span>

                  {/* 3D Extruded Prism (Front + Right + Top + Left) */}
                  <div
                    style={{
                      width: "46px",
                      height: `${barH}px`,
                      transformStyle: "preserve-3d",
                      boxShadow: isHot ? `0 24px 36px -8px ${m.glow}` : "none",
                    }}
                    className="relative"
                  >
                    {/* Front Face */}
                    <div
                      style={{
                        transform: `translateZ(${depth / 2}px)`,
                        background: `linear-gradient(180deg, ${m.color}EE 0%, ${m.colorDeep}CC 100%)`,
                        boxShadow: "inset 0 1px 1px rgba(255,255,255,0.45)",
                      }}
                      className="absolute inset-0 rounded-t-md border border-[#F2EFF7]/30 flex items-end justify-center pb-2"
                    >
                      <span className="font-mono text-[9px] font-extrabold text-[#1F2536]/80">
                        {m.short}
                      </span>
                    </div>

                    {/* Right Side Extruded Face */}
                    <div
                      style={{
                        width: `${depth}px`,
                        height: `${barH}px`,
                        right: `-${depth / 2}px`,
                        transform: "rotateY(90deg)",
                        background: `linear-gradient(180deg, ${m.colorDeep}D8 0%, rgba(44,50,72,0.92) 100%)`,
                      }}
                      className="absolute top-0 border border-[#F2EFF7]/18"
                    />

                    {/* Top Glowing Cap */}
                    <div
                      style={{
                        width: "46px",
                        height: `${depth}px`,
                        top: `-${depth / 2}px`,
                        transform: "rotateX(90deg)",
                        backgroundColor: m.color,
                        boxShadow: `0 0 18px ${m.glow}`,
                      }}
                      className="absolute left-0 border border-[#F2EFF7]/45"
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <p className="font-mono text-[11px] text-[#F2EFF7]/65">
          Hover any extruded 3D glass column to lift along Z-axis · Pointer
          tilts stage camera
        </p>
      </section>

      {/* RIGHT: 3D Extruded Height-Map Confusion Matrix */}
      <section
        style={{
          background: "rgba(74, 81, 110, 0.52)",
          boxShadow: "inset 0 1px 1px rgba(242,239,247,0.16)",
        }}
        className="lg:col-span-6 rounded-3xl border border-[#F2EFF7]/14 p-6 backdrop-blur-md flex flex-col justify-between gap-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#E08E93]">
              3D EXTRUDED HEIGHT-MAP MATRIX · 240 WINDOWS
            </div>
            <h2
              style={{ fontFamily: "var(--font-syne), sans-serif" }}
              className="mt-1 text-xl font-bold text-[#F2EFF7]"
            >
              Physical Z-Depth Confusion Grid
            </h2>
          </div>
          <div className="rounded-2xl border border-[#F2EFF7]/14 bg-[#3A3F58]/80 px-3.5 py-2 font-mono text-xs">
            <span className="text-[#F2EFF7]/60">
              {CONFUSION_LABELS[hoveredCell.r]} →{" "}
              {CONFUSION_LABELS[hoveredCell.c]}:{" "}
            </span>
            <strong
              className="tabular-nums"
              style={{
                color:
                  hoveredCell.r === hoveredCell.c
                    ? "#8AD1B3"
                    : hoveredCell.val > 0
                      ? "#E08E93"
                      : "#A6B8F0",
              }}
            >
              {hoveredCell.val} windows
            </strong>
          </div>
        </div>

        {/* 3D Height-Mapped Matrix */}
        <div
          style={{ perspective: "1100px" }}
          className="flex min-h-[300px] items-center justify-center py-4"
        >
          <div
            ref={matrixStageRef}
            style={{
              transformStyle: "preserve-3d",
              transform: "rotateX(38deg) rotateZ(-14deg)",
            }}
            className="grid grid-cols-4 gap-3 p-5 rounded-3xl border border-[#F2EFF7]/16 bg-[#353B53]/75 shadow-[0_28px_50px_-18px_rgba(14,16,30,0.7)]"
          >
            {CONFUSION_MATRIX.map((row, rIdx) =>
              row.map((val, cIdx) => {
                const isDiag = rIdx === cIdx;
                const isFalseCrash = cIdx === 0 && rIdx !== 0 && val > 0;
                const zHeight = isDiag
                  ? Math.round(34 + (val / 60) * 24)
                  : isFalseCrash
                    ? 24
                    : val > 0
                      ? 14
                      : 4;
                const topColor = isDiag
                  ? cIdx === 0 || cIdx === 3
                    ? "#8AD1B3"
                    : "#A6B8F0"
                  : isFalseCrash
                    ? "#E08E93"
                    : val > 0
                      ? "#E4B082"
                      : "rgba(74, 81, 110, 0.72)";
                const sideColor = isDiag
                  ? "#548F79"
                  : isFalseCrash
                    ? "#A95B61"
                    : "rgba(48, 54, 76, 0.9)";

                return (
                  <button
                    key={`${rIdx}-${cIdx}`}
                    type="button"
                    onMouseEnter={() =>
                      setHoveredCell({ r: rIdx, c: cIdx, val })
                    }
                    onClick={() => setHoveredCell({ r: rIdx, c: cIdx, val })}
                    style={{
                      width: "64px",
                      height: "64px",
                      transformStyle: "preserve-3d",
                    }}
                    className="relative cursor-pointer focus:outline-none"
                  >
                    {/* Base shadow */}
                    <div className="absolute inset-0 rounded-lg bg-[#23273A]/75" />

                    {/* Extruded Top Block Face */}
                    <div
                      style={{
                        transform: `translateZ(${zHeight}px)`,
                        backgroundColor: topColor,
                        color:
                          isDiag || isFalseCrash || val > 0
                            ? "#222738"
                            : "rgba(242,239,247,0.45)",
                        boxShadow:
                          isFalseCrash && !prefersReduced
                            ? "0 0 22px rgba(224,142,147,0.65)"
                            : isDiag
                              ? "0 0 18px rgba(138,209,179,0.28)"
                              : "none",
                      }}
                      className="absolute inset-0 rounded-lg border border-[#F2EFF7]/30 flex flex-col items-center justify-center font-mono transition-transform duration-300"
                    >
                      <span className="text-base font-extrabold tabular-nums leading-none">
                        {val}
                      </span>
                      <span className="mt-1 text-[8px] font-bold opacity-75">
                        {CONFUSION_LABELS[rIdx].slice(0, 3)}→
                        {CONFUSION_LABELS[cIdx].slice(0, 3)}
                      </span>
                    </div>

                    {/* Front Extrusion Skirt */}
                    <div
                      style={{
                        height: `${zHeight}px`,
                        transformOrigin: "bottom",
                        transform: "rotateX(-90deg)",
                        backgroundColor: sideColor,
                      }}
                      className="absolute bottom-0 inset-x-0 rounded-b-sm border-x border-[#F2EFF7]/15"
                    />
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#F2EFF7]/70">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#8AD1B3]" /> Tall Mint
            = Diagonal Hits (57–60)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#E08E93]" /> Glowing
            Rose = Pothole False Positive (3)
          </span>
        </div>
      </section>
    </div>
  );
}
