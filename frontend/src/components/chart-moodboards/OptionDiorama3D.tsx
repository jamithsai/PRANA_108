"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { useReducedMotion } from "framer-motion";
import { Compass, Camera } from "@phosphor-icons/react";
import {
  CONFUSION_LABELS,
  CONFUSION_MATRIX,
  EVAL_METRICS,
} from "./evalData";

type CameraPreset = "isometric" | "horizon" | "topdown";

const CAMERA_ANGLES: Record<
  CameraPreset,
  { rx: number; ry: number; rz: number; label: string }
> = {
  isometric: { rx: 32, ry: -18, rz: 10, label: "Isometric 3D" },
  horizon: { rx: 14, ry: -6, rz: 0, label: "Low Horizon" },
  topdown: { rx: 62, ry: 0, rz: 0, label: "Top-Down" },
};

export function OptionDiorama3D() {
  const prefersReduced = useReducedMotion();
  const plinthRef = useRef<HTMLDivElement | null>(null);
  const rxRef = useRef<gsap.QuickToFunc | null>(null);
  const ryRef = useRef<gsap.QuickToFunc | null>(null);

  const [preset, setPreset] = useState<CameraPreset>("isometric");
  const [selectedMetricId, setSelectedMetricId] = useState<string>("acc");
  const [selectedStep, setSelectedStep] = useState<{
    r: number;
    c: number;
    val: number;
  }>({ r: 1, c: 0, val: 3 });

  const baseAngle = CAMERA_ANGLES[preset];

  useEffect(() => {
    if (prefersReduced || !plinthRef.current) return;
    const ctx = gsap.context(() => {
      rxRef.current = gsap.quickTo(plinthRef.current, "rotateX", {
        duration: 0.55,
        ease: "power3.out",
      });
      ryRef.current = gsap.quickTo(plinthRef.current, "rotateY", {
        duration: 0.55,
        ease: "power3.out",
      });
    }, plinthRef);
    return () => ctx.revert();
  }, [prefersReduced]);

  useEffect(() => {
    if (prefersReduced || !rxRef.current || !ryRef.current) return;
    rxRef.current(baseAngle.rx);
    ryRef.current(baseAngle.ry);
  }, [baseAngle.rx, baseAngle.ry, prefersReduced]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReduced || !plinthRef.current || !rxRef.current || !ryRef.current)
      return;
    const rect = plinthRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    rxRef.current(baseAngle.rx - ny * 16);
    ryRef.current(baseAngle.ry + nx * 22);
  };

  const handlePointerLeave = () => {
    if (prefersReduced || !rxRef.current || !ryRef.current) return;
    rxRef.current(baseAngle.rx);
    ryRef.current(baseAngle.ry);
  };

  const activeMetric =
    EVAL_METRICS.find((m) => m.id === selectedMetricId) || EVAL_METRICS[3];

  return (
    <section
      style={{
        background: "rgba(74, 81, 110, 0.52)",
        boxShadow: "inset 0 1px 1px rgba(242,239,247,0.16)",
      }}
      className="rounded-3xl border border-[#F2EFF7]/14 p-6 backdrop-blur-md space-y-6"
    >
      {/* Diorama Header + Camera Presets */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-[#E4B082]">
            <Camera className="h-4 w-4" weight="light" />
            <span>INTERACTIVE 3D DIORAMA STAGE · POINTER ORBIT</span>
          </div>
          <h2
            style={{ fontFamily: "var(--font-syne), sans-serif" }}
            className="mt-1 text-xl sm:text-2xl font-bold text-[#F2EFF7]"
          >
            Rotatable 3D Telemetry &amp; Confusion Staircase
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-[#F2EFF7]/16 bg-[#3A3F58]/80 p-1">
          {(Object.keys(CAMERA_ANGLES) as CameraPreset[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setPreset(key)}
              className={`rounded-full px-3.5 py-1.5 font-mono text-[11px] font-bold transition-colors cursor-pointer ${
                preset === key
                  ? "bg-[#F2EFF7] text-[#3A3F58]"
                  : "text-[#F2EFF7]/75 hover:bg-[#F2EFF7]/12"
              }`}
            >
              {CAMERA_ANGLES[key].label}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive 3D Diorama Viewport */}
      <div
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        style={{ perspective: "1300px" }}
        className="relative flex min-h-[390px] items-center justify-center overflow-hidden rounded-3xl border border-[#F2EFF7]/14 bg-[#31364C]/70 py-10 px-4"
      >
        <div
          ref={plinthRef}
          style={{
            transformStyle: "preserve-3d",
            transform: `rotateX(${baseAngle.rx}deg) rotateY(${baseAngle.ry}deg) rotateZ(${baseAngle.rz}deg)`,
          }}
          className="relative grid grid-cols-1 md:grid-cols-2 gap-10 items-center rounded-3xl border border-[#F2EFF7]/22 bg-[#3D4460]/85 p-8 shadow-[0_38px_65px_-20px_rgba(12,14,28,0.85)]"
        >
          {/* Architectural Plinth Thickness */}
          <div
            aria-hidden="true"
            style={{
              height: "18px",
              transformOrigin: "bottom",
              transform: "rotateX(-90deg)",
              background: "linear-gradient(180deg, #2D3248, #212536)",
            }}
            className="absolute bottom-0 inset-x-4 rounded-b-xl border-x border-[#F2EFF7]/15"
          />

          {/* LEFT MONUMENTS: Stepped 3D Metric Prisms */}
          <div
            style={{ transformStyle: "preserve-3d" }}
            className="flex flex-col items-center gap-4"
          >
            <div
              style={{ transform: "translateZ(12px)" }}
              className="font-mono text-[10px] uppercase tracking-widest text-[#A6B8F0]"
            >
              3D Stepped Metric Monuments
            </div>
            <div
              style={{ transformStyle: "preserve-3d" }}
              className="flex items-end gap-3.5 pt-4"
            >
              {EVAL_METRICS.map((m, idx) => {
                const isSel = selectedMetricId === m.id;
                const zRise = Math.round(28 + (m.value - 90) * 6.5);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onMouseEnter={() => setSelectedMetricId(m.id)}
                    onClick={() => setSelectedMetricId(m.id)}
                    style={{
                      width: "44px",
                      height: "52px",
                      transformStyle: "preserve-3d",
                      transform: `translateZ(${
                        isSel ? zRise + 18 : zRise
                      }px) translateY(${idx % 2 === 0 ? 0 : -6}px)`,
                      transition:
                        "transform 0.4s cubic-bezier(0.32, 0.72, 0, 1)",
                    }}
                    className="relative cursor-pointer focus:outline-none"
                  >
                    <div
                      style={{
                        backgroundColor: m.color,
                        boxShadow: isSel ? `0 0 22px ${m.glow}` : "none",
                      }}
                      className="absolute inset-0 rounded-lg border border-[#F2EFF7]/40 flex flex-col items-center justify-center text-[#23283A] font-mono"
                    >
                      <span className="text-[11px] font-extrabold tabular-nums">
                        {m.value.toFixed(0)}%
                      </span>
                      <span className="text-[8px] font-bold opacity-80">
                        {m.short}
                      </span>
                    </div>
                    <div
                      style={{
                        height: `${zRise}px`,
                        transformOrigin: "bottom",
                        transform: "rotateX(-90deg)",
                        backgroundColor: m.colorDeep,
                      }}
                      className="absolute bottom-0 inset-x-0 border-x border-[#F2EFF7]/20"
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* RIGHT STAIRCASE: 3D Stepped Confusion Matrix */}
          <div
            style={{ transformStyle: "preserve-3d" }}
            className="flex flex-col items-center gap-3"
          >
            <div
              style={{ transform: "translateZ(12px)" }}
              className="font-mono text-[10px] uppercase tracking-widest text-[#8AD1B3]"
            >
              3D Stepped Confusion Staircase
            </div>
            <div
              style={{ transformStyle: "preserve-3d" }}
              className="grid grid-cols-4 gap-2"
            >
              {CONFUSION_MATRIX.map((row, rIdx) =>
                row.map((val, cIdx) => {
                  const isDiag = rIdx === cIdx;
                  const isFalseCrash = cIdx === 0 && rIdx !== 0 && val > 0;
                  const z = isDiag ? 44 : isFalseCrash ? 24 : val > 0 ? 12 : 4;
                  const bg = isDiag
                    ? "#8AD1B3"
                    : isFalseCrash
                      ? "#E08E93"
                      : val > 0
                        ? "#E4B082"
                        : "rgba(58,63,88,0.75)";
                  return (
                    <button
                      key={`${rIdx}-${cIdx}`}
                      type="button"
                      onMouseEnter={() =>
                        setSelectedStep({ r: rIdx, c: cIdx, val })
                      }
                      onClick={() => setSelectedStep({ r: rIdx, c: cIdx, val })}
                      style={{
                        width: "46px",
                        height: "46px",
                        transformStyle: "preserve-3d",
                        transform: `translateZ(${z}px)`,
                        backgroundColor: bg,
                        color:
                          isDiag || isFalseCrash || val > 0
                            ? "#222738"
                            : "rgba(242,239,247,0.45)",
                      }}
                      className="rounded-md border border-[#F2EFF7]/25 flex items-center justify-center font-mono text-xs font-extrabold tabular-nums cursor-pointer"
                    >
                      {val}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Live Diorama Telemetry Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F2EFF7]/12 bg-[#3A3F58]/65 px-4 py-3 font-mono text-xs">
        <span className="flex items-center gap-2 text-[#A6B8F0]">
          <Compass className="h-4 w-4" weight="light" />
          <span>
            Active Metric: <strong>{activeMetric.label}</strong> (
            {activeMetric.value.toFixed(1)}%)
          </span>
        </span>
        <span className="text-[#F2EFF7]/80">
          Matrix Cell: {CONFUSION_LABELS[selectedStep.r]} →{" "}
          {CONFUSION_LABELS[selectedStep.c]} ={" "}
          <strong className="text-[#E08E93]">{selectedStep.val} windows</strong>
        </span>
      </div>
    </section>
  );
}
