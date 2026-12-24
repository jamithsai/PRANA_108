"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowsClockwise,
  CaretDown,
  CheckCircle,
  Cube,
  Database,
  Flask,
  ShieldWarning,
  WarningOctagon,
} from "@phosphor-icons/react";
import { CartographyBackdrop } from "@/components/ui/CartographyBackdrop";
import { CartographyNav } from "@/components/ui/CartographyNav";
import { pranaApi } from "@/lib/api";
import { usePranaWebSocket } from "@/lib/ws";
import type { EvalBenchmarkOut } from "@/lib/types";

interface MetricColumn {
  id: string;
  label: string;
  shortLabel: string;
  pct: number;
  detail: string;
  frontTop: string;
  frontBottom: string;
  sideColor: string;
  capColor: string;
  glowColor: string;
}

export default function EvalPage() {
  const prefersReduced = useReducedMotion();
  const [data, setData] = useState<EvalBenchmarkOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeColId, setActiveColId] = useState<string>("recall");
  const [hoveredCell, setHoveredCell] = useState<{
    r: number;
    c: number;
    val: number;
  } | null>(null);
  const [expandedFailId, setExpandedFailId] = useState<string | null>(null);

  const colStageRef = useRef<HTMLDivElement | null>(null);
  const matrixStageRef = useRef<HTMLDivElement | null>(null);

  const loadEval = useCallback(async () => {
    setLoading(true);
    try {
      const res = await pranaApi.getEvalBenchmark();
      setData(res);
      setExpandedFailId((prev) => prev ?? res.failure_modes[0]?.id ?? null);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not fetch /api/eval from FastAPI backend on :8000"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      try {
        const res = await pranaApi.getEvalBenchmark();
        if (cancelled) return;
        setData(res);
        setExpandedFailId(res.failure_modes[0]?.id ?? null);
        setErrorMsg(null);
      } catch (err) {
        if (cancelled) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Could not fetch /api/eval from FastAPI backend on :8000"
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (prefersReduced || !data) return;

    const attachTilt = (
      el: HTMLDivElement | null,
      baseRx: number,
      baseRy: number,
      spanX: number,
      spanY: number
    ) => {
      if (!el) return () => {};
      const rx = gsap.quickTo(el, "rotateX", {
        duration: 0.45,
        ease: "power3.out",
      });
      const ry = gsap.quickTo(el, "rotateY", {
        duration: 0.45,
        ease: "power3.out",
      });
      const onMove = (e: PointerEvent) => {
        const rect = el.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        rx(baseRx - ny * spanY);
        ry(baseRy + nx * spanX);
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

    const cleanupCol = attachTilt(colStageRef.current, 2, 0, 8, 6);
    const cleanupMat = attachTilt(matrixStageRef.current, 36, -12, 10, 8);
    return () => {
      cleanupCol();
      cleanupMat();
    };
  }, [prefersReduced, data]);

  const { status: wsStatus } = usePranaWebSocket(useCallback(() => {}, []), false);

  const columns: MetricColumn[] = data
    ? [
        {
          id: "precision",
          label: "Crash Precision",
          shortLabel: "PRECISION",
          pct: Number((data.confusion_matrix.crash_precision * 100).toFixed(1)),
          detail: "Low false-dispatch ratio on highway impact candidates",
          frontTop: "#558E7A",
          frontBottom: "#386858",
          sideColor: "#2C5245",
          capColor: "#75AC98",
          glowColor: "rgba(68, 122, 104, 0.34)",
        },
        {
          id: "recall",
          label: "Crash Recall",
          shortLabel: "RECALL",
          pct: Number((data.confusion_matrix.crash_recall * 100).toFixed(1)),
          detail: "True crash detection sensitivity across held-out windows",
          frontTop: "#4B8297",
          frontBottom: "#315D6E",
          sideColor: "#244857",
          capColor: "#6BA1B6",
          glowColor: "rgba(59, 110, 130, 0.36)",
        },
        {
          id: "f1",
          label: "Crash F1",
          shortLabel: "F1 SCORE",
          pct: Number((data.confusion_matrix.crash_f1 * 100).toFixed(1)),
          detail: "Harmonic balance of crash precision and recall",
          frontTop: "#CA944B",
          frontBottom: "#9E6E2E",
          sideColor: "#7D5420",
          capColor: "#DFAC64",
          glowColor: "rgba(184, 132, 62, 0.34)",
        },
        {
          id: "accuracy",
          label: "Overall Acc",
          shortLabel: "ACCURACY",
          pct: Number((data.confusion_matrix.accuracy * 100).toFixed(1)),
          detail: `4-class macro classification accuracy (${data.evaluated_windows} windows)`,
          frontTop: "#4E8673",
          frontBottom: "#346152",
          sideColor: "#284B3F",
          capColor: "#6EA492",
          glowColor: "rgba(68, 122, 104, 0.32)",
        },
        {
          id: "pothole",
          label: "Pothole Reject",
          shortLabel: "POTHOLE REJ",
          pct: Number(
            ((1 - data.pothole_false_positive_rate) * 100).toFixed(1)
          ),
          detail: `Vertical impulse + acoustic gate (${(data.pothole_false_positive_rate * 100).toFixed(1)}% FPR)`,
          frontTop: "#D57463",
          frontBottom: "#B15040",
          sideColor: "#8C3C2E",
          capColor: "#E58D7D",
          glowColor: "rgba(201, 100, 82, 0.36)",
        },
      ]
    : [];

  const activeCol =
    columns.find((c) => c.id === activeColId) ?? columns[1] ?? columns[0];

  const defaultCell = data
    ? {
        r: 1,
        c: 0,
        val: data.confusion_matrix.matrix[1]?.[0] ?? 0,
      }
    : { r: 0, c: 0, val: 0 };
  const inspectedCell = hoveredCell ?? defaultCell;

  const shortTag = (label: string) => {
    const clean = label.toUpperCase();
    if (clean.startsWith("CRASH")) return "CRA";
    if (clean.startsWith("POTHOLE")) return "POT";
    if (clean.startsWith("HARSH")) return "BRK";
    if (clean.startsWith("NORMAL")) return "NOR";
    return clean.slice(0, 3);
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
      <CartographyNav wsStatus={wsStatus} />

      <main className="relative z-10 mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 sm:px-6 space-y-6">
        {/* Header Card */}
        <section
          style={{
            background: "rgba(242, 240, 234, 0.96)",
            boxShadow:
              "0 22px 46px -26px rgba(27,35,33,0.22), inset 0 1px 0 rgba(255,255,255,0.7)",
          }}
          className="rounded-3xl border border-[#1B2321]/12 p-5 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-mono text-xs font-bold text-[#8A5D20]">
              <Flask className="h-4 w-4" weight="duotone" />
              <span>ACCURACY &amp; REAL-WORLD LIMITS LAB</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1B2321]">
              How Well PRANA-108 Tells Real Crashes from Potholes
            </h1>
            <p className="text-xs sm:text-sm text-[#4A5854]">
              Tested on real held-out road &amp; sound samples (
              <code className="font-mono font-semibold text-[#3B6E82]">
                GET /api/eval
              </code>
              ) — showing true catch rate, pothole false-alarm rate, and known
              rain, night, loose-phone, and rural dead-zone limits.
            </p>
          </div>

          <button
            type="button"
            onClick={loadEval}
            className="rounded-full border border-[#1B2321]/14 bg-[#D5DDD9]/85 hover:bg-[#D5DDD9] px-4 py-2 text-xs font-bold text-[#1B2321] flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <ArrowsClockwise className="h-3.5 w-3.5" weight="bold" />
            <span>Re-run Eval</span>
          </button>
        </section>

        {errorMsg && (
          <div className="rounded-2xl border border-[#B8843E]/50 bg-[#F2F0EA]/96 px-4 py-3 text-xs font-semibold text-[#8A5D20] flex flex-wrap items-center justify-between gap-3">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={loadEval}
              className="rounded-full bg-[#1B2321] px-3 py-1 font-mono text-[11px] font-bold text-[#F2F0EA] cursor-pointer"
            >
              Retry Eval
            </button>
          </div>
        )}

        {loading && !data ? (
          <div
            style={{ background: "rgba(242, 240, 234, 0.96)" }}
            className="rounded-3xl border border-[#1B2321]/12 p-8 text-center font-mono text-xs font-semibold text-[#4A5854]"
          >
            Loading crash vs. pothole accuracy benchmark...
          </div>
        ) : data ? (
          <>
            {/* 30-Second Model Card: Version, Baseline Comparison, Latency & Exact Scope */}
            <section
              style={{
                background: "rgba(242, 240, 234, 0.96)",
                boxShadow:
                  "0 20px 44px -26px rgba(27,35,33,0.22), inset 0 1px 0 rgba(255,255,255,0.7)",
              }}
              className="rounded-3xl border border-[#3B6E82]/30 p-5 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-wider text-[#3B6E82]">
                    <span>30-SECOND MODEL CARD</span>
                    <span className="rounded-full bg-[#447A68]/15 border border-[#447A68]/35 px-2 py-0.5 text-[#2F6150]">
                      {data.model_version}
                    </span>
                    <span className="rounded-full bg-[#D5DDD9] px-2 py-0.5 text-[#1B2321]">
                      0 SYNTHETIC TRAINING ROWS
                    </span>
                  </div>
                  <h2 className="mt-1 text-lg sm:text-xl font-extrabold text-[#1B2321]">
                    ML vs. Simple Peak-G Rule, CPU Latency &amp; Test Scope
                  </h2>
                </div>
                <span className="rounded-full border border-[#B8843E]/40 bg-[#B8843E]/12 px-3 py-1 font-mono text-[10px] font-bold text-[#8A5D20]">
                  Shadow-Mode Pre-Clinical Benchmark
                </span>
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                {/* Baseline Comparison */}
                <div className="rounded-2xl border border-[#1B2321]/12 bg-[#D5DDD9]/65 p-4 space-y-2">
                  <div className="font-mono text-[10px] font-bold uppercase text-[#4A5854]">
                    Baseline vs. RandomForest v2.0
                  </div>
                  {data.baseline_comparison ? (
                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#4A5854]">Rule (`peak_g ≥ 3.5G`)</span>
                        <span className="font-mono font-bold text-[#8A5D20] tabular-nums">
                          {(data.baseline_comparison.crash_f1 * 100).toFixed(1)}% F1 · {data.baseline_comparison.false_alarms} FP
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#1B2321]">PRANA-108 RF v2.0</span>
                        <span className="font-mono font-extrabold text-[#2F6150] tabular-nums">
                          {(data.confusion_matrix.crash_f1 * 100).toFixed(1)}% F1 ·{" "}
                          {Math.max(
                            0,
                            data.confusion_matrix.matrix
                              .slice(1)
                              .reduce((sum, row) => sum + (row[0] ?? 0), 0)
                          )}{" "}
                          FP
                        </span>
                      </div>
                      <p className="pt-1 border-t border-[#1B2321]/10 text-[11px] font-semibold text-[#2F6150]">
                        {(() => {
                          const rfFp = data.confusion_matrix.matrix
                            .slice(1)
                            .reduce((sum, row) => sum + (row[0] ?? 0), 0);
                          const baseFp = data.baseline_comparison.false_alarms;
                          const cutPct =
                            baseFp > 0
                              ? (((baseFp - rfFp) / baseFp) * 100).toFixed(1)
                              : "0.0";
                          return `Cuts false alarms by ${cutPct}% (${baseFp} → ${rfFp}) on the same ${data.baseline_comparison.evaluated_trials} unseen SisFall trials.`;
                        })()}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-[#4A5854]">
                      Evaluated across {data.evaluated_windows} unseen test trials.
                    </p>
                  )}
                </div>

                {/* Inference Latency */}
                <div className="rounded-2xl border border-[#1B2321]/12 bg-[#D5DDD9]/65 p-4 space-y-2">
                  <div className="font-mono text-[10px] font-bold uppercase text-[#4A5854]">
                    CPU Inference Latency
                  </div>
                  {data.latency_ms ? (
                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#4A5854]">IMU Forest (median / P95)</span>
                        <span className="font-mono font-extrabold text-[#1B2321] tabular-nums">
                          {data.latency_ms.imu_median_ms.toFixed(2)} / {data.latency_ms.imu_p95_ms.toFixed(2)} ms
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#4A5854]">Audio Forest (median / P95)</span>
                        <span className="font-mono font-extrabold text-[#1B2321] tabular-nums">
                          {data.latency_ms.audio_median_ms.toFixed(2)} / {data.latency_ms.audio_p95_ms.toFixed(2)} ms
                        </span>
                      </div>
                      <p className="pt-1 border-t border-[#1B2321]/10 text-[11px] text-[#4A5854]">
                        {data.latency_ms.runs} runs · {data.latency_ms.runtime}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-[#4A5854]">
                      Pure-NumPy portable JSON forests (zero pickle dependency).
                    </p>
                  )}
                </div>

                {/* Exact Test Scope & Driving FP */}
                <div className="rounded-2xl border border-[#1B2321]/12 bg-[#D5DDD9]/65 p-4 space-y-2">
                  <div className="font-mono text-[10px] font-bold uppercase text-[#4A5854]">
                    Exact Validation Scope
                  </div>
                  <div className="space-y-1 text-xs text-[#1B2321]">
                    <div className="font-bold">
                      0 / 653 false alarms on held-out 1 Hz UAH-DriveSet normal driving logs
                    </div>
                    <p className="text-[11px] text-[#4A5854] leading-snug">
                      UAH logs are 1 Hz summaries (not 50 Hz pothole spikes). SisFall ({data.evaluated_windows} unseen trials, 10 held-out subjects) models human falls/ADLs — keep the 10s cancel guard enabled before prospective NH-16/NH-65 trials.
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Top Benchmark KPIs */}
            <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                {
                  label: "Road Windows Tested",
                  hint: "Total driving clips checked",
                  val: String(data.evaluated_windows),
                  color: "#1B2321",
                },
                {
                  label: "Overall Accuracy",
                  hint: "Correct across all 4 types",
                  val: `${(data.confusion_matrix.accuracy * 100).toFixed(1)}%`,
                  color: "#3B6E82",
                },
                {
                  label: "Crash Precision",
                  hint: "When it alerts, is it real?",
                  val: `${(data.confusion_matrix.crash_precision * 100).toFixed(1)}%`,
                  color: "#447A68",
                },
                {
                  label: "Crash Catch Rate",
                  hint: "Real crashes detected",
                  val: `${(data.confusion_matrix.crash_recall * 100).toFixed(1)}%`,
                  color: "#447A68",
                },
                {
                  label: "Pothole False Alarms",
                  hint: "Potholes mistaken as crash",
                  val: `${(data.pothole_false_positive_rate * 100).toFixed(1)}%`,
                  color: "#C96452",
                },
                {
                  label: "Hard Brake Alarms",
                  hint: "Sudden stops mistaken as crash",
                  val: `${(data.harsh_brake_false_positive_rate * 100).toFixed(1)}%`,
                  color: "#B8843E",
                },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  style={{
                    background: "rgba(242, 240, 234, 0.96)",
                    boxShadow:
                      "0 16px 34px -24px rgba(27,35,33,0.22), inset 0 1px 0 rgba(255,255,255,0.7)",
                  }}
                  className="rounded-2xl border border-[#1B2321]/12 p-4"
                >
                  <div className="font-mono text-[10px] font-bold uppercase text-[#4A5854]">
                    {kpi.label}
                  </div>
                  <div
                    className="mt-1 font-mono text-2xl font-extrabold tabular-nums"
                    style={{ color: kpi.color }}
                  >
                    {kpi.val}
                  </div>
                  <div className="mt-1 text-[11px] text-[#4A5854]">
                    {kpi.hint}
                  </div>
                </div>
              ))}
            </section>

            {/* Primary 2-Column Tactile 3D Stage: Pop-Out 3D Columns + Physical Z-Depth Confusion Grid */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* CHART 1: Large Full-Card Pop-Out 3D Extruded Column Stage */}
              <div
                style={{
                  background: "rgba(242, 240, 234, 0.96)",
                  boxShadow:
                    "0 24px 50px -28px rgba(27,35,33,0.25), inset 0 1px 0 rgba(255,255,255,0.75)",
                }}
                className="lg:col-span-6 rounded-3xl border border-[#1B2321]/12 p-6 flex flex-col justify-between gap-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-wider text-[#3B6E82]">
                      <Cube className="h-4 w-4" weight="duotone" />
                      <span>
                        CSS PRESERVE-3D · POP-OUT EXTRUDED BENCHMARK
                      </span>
                    </div>
                    <h2 className="mt-1 text-xl font-extrabold tracking-tight text-[#1B2321]">
                      Crash Detection Accuracy Scores
                    </h2>
                    <p className="mt-0.5 text-xs text-[#4A5854]">
                      Taller columns mean stronger crash detection and fewer
                      pothole false alarms. Hover or click a bar to inspect.
                    </p>
                  </div>

                  {activeCol && (
                    <div className="rounded-2xl border border-[#1B2321]/12 bg-[#D5DDD9]/85 px-4 py-2 text-right font-mono shadow-sm">
                      <div className="text-[10px] font-bold uppercase text-[#4A5854]">
                        {activeCol.label}
                      </div>
                      <div
                        className="text-xl font-extrabold tabular-nums"
                        style={{ color: activeCol.frontBottom }}
                      >
                        {activeCol.pct.toFixed(1)}%
                      </div>
                    </div>
                  )}
                </div>

                {/* Large Forward-Facing 3D Pop-Out Column Stage */}
                <div
                  style={{ perspective: "1200px" }}
                  className="relative rounded-3xl border border-[#1B2321]/10 bg-[#D5DDD9]/55 px-4 pt-8 pb-5 sm:px-6"
                >
                  {/* Floating active callout bar */}
                  {activeCol && (
                    <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#1B2321]/10 bg-[#F2F0EA]/85 px-3.5 py-2 text-xs">
                      <span className="font-bold text-[#1B2321]">
                        {activeCol.label}
                      </span>
                      <span className="text-[#4A5854]">{activeCol.detail}</span>
                    </div>
                  )}

                  {/* Subtle horizontal scale ticks behind the 5 tracks */}
                  <div
                    ref={colStageRef}
                    style={{ transformStyle: "preserve-3d" }}
                    className="relative grid grid-cols-5 gap-3 sm:gap-5 items-end pt-3"
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-3 h-[240px] flex flex-col justify-between"
                    >
                      {[100, 75, 50, 25].map((tick) => (
                        <div
                          key={tick}
                          className="flex items-center gap-2 w-full"
                        >
                          <span className="font-mono text-[9px] font-bold text-[#4A5854]/60 w-6">
                            {tick}
                          </span>
                          <div className="h-px flex-1 border-t border-dashed border-[#1B2321]/12" />
                        </div>
                      ))}
                    </div>

                    {columns.map((col) => {
                      const isActive = activeCol?.id === col.id;
                      const barHeightPx = Math.max(
                        48,
                        Math.round((col.pct / 100) * 232)
                      );
                      const depthPx = 18;

                      return (
                        <button
                          key={col.id}
                          type="button"
                          onMouseEnter={() => setActiveColId(col.id)}
                          onFocus={() => setActiveColId(col.id)}
                          onClick={() => setActiveColId(col.id)}
                          style={{ transformStyle: "preserve-3d" }}
                          className="group relative flex flex-col items-center gap-3 cursor-pointer focus:outline-none"
                        >
                          {/* Recessed Stone Track Well */}
                          <div
                            style={{
                              height: "240px",
                              transformStyle: "preserve-3d",
                              boxShadow:
                                "inset 0 2px 8px rgba(27,35,33,0.14), inset 0 -1px 0 rgba(255,255,255,0.65)",
                            }}
                            className="relative w-12 sm:w-16 rounded-2xl border border-[#1B2321]/12 bg-[#C8D2CE]/80 flex items-end justify-center p-1.5"
                          >
                            {/* Real 3D Pop-Out Column Prism */}
                            <div
                              style={{
                                height: `${barHeightPx}px`,
                                transformStyle: "preserve-3d",
                                transform: isActive
                                  ? prefersReduced
                                    ? "translateZ(18px)"
                                    : "translateZ(28px) translateY(-8px) scale(1.04)"
                                  : "translateZ(8px)",
                                boxShadow: isActive
                                  ? `0 22px 34px -10px rgba(27,35,33,0.38), 0 0 24px -6px ${col.glowColor}`
                                  : "0 10px 18px -10px rgba(27,35,33,0.28)",
                              }}
                              className="relative w-full transition-all duration-300 ease-out"
                            >
                              {/* Front Face */}
                              <div
                                style={{
                                  background: `linear-gradient(180deg, ${col.frontTop} 0%, ${col.frontBottom} 100%)`,
                                  boxShadow:
                                    "inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -8px 18px rgba(27,35,33,0.14)",
                                }}
                                className="relative h-full w-full rounded-xl border border-white/35 flex flex-col items-center justify-between py-2.5 px-1"
                              >
                                {/* Specular glass shine line */}
                                <div className="h-1 w-2/3 rounded-full bg-white/45" />
                                <span className="font-mono text-xs sm:text-sm font-extrabold text-[#F2F0EA] tabular-nums drop-shadow-sm">
                                  {col.pct.toFixed(1)}%
                                </span>
                              </div>

                              {/* Right Extruded Depth Face */}
                              <div
                                aria-hidden="true"
                                style={{
                                  width: `${depthPx}px`,
                                  height: "100%",
                                  right: `-${depthPx / 2}px`,
                                  transform: "rotateY(90deg)",
                                  background: col.sideColor,
                                }}
                                className="absolute top-0 rounded-r-md border-y border-r border-white/20 opacity-90"
                              />

                              {/* Top Illuminated Cap */}
                              <div
                                aria-hidden="true"
                                style={{
                                  width: "100%",
                                  height: `${depthPx}px`,
                                  top: `-${depthPx / 2}px`,
                                  transform: "rotateX(90deg)",
                                  background: col.capColor,
                                }}
                                className="absolute left-0 rounded-t-md border border-white/45"
                              />
                            </div>
                          </div>

                          {/* Column Label Pill */}
                          <span
                            className={`rounded-full px-2.5 py-1 font-mono text-[10px] font-extrabold tracking-tight transition-colors ${
                              isActive
                                ? "bg-[#1B2321] text-[#F2F0EA] shadow-sm"
                                : "bg-[#F2F0EA]/75 text-[#4A5854] border border-[#1B2321]/10"
                            }`}
                          >
                            {col.shortLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <p className="font-mono text-[11px] font-medium text-[#4A5854]">
                  Hover or select any extruded column to pop it forward along
                  Z-depth · Live metrics from {data.model_version}
                </p>
              </div>

              {/* CHART 2: Physical Z-Depth Confusion Grid */}
              <div
                style={{
                  background: "rgba(242, 240, 234, 0.96)",
                  boxShadow:
                    "0 24px 50px -28px rgba(27,35,33,0.25), inset 0 1px 0 rgba(255,255,255,0.75)",
                }}
                className="lg:col-span-6 rounded-3xl border border-[#1B2321]/12 p-6 flex flex-col justify-between gap-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#C96452]">
                      3D EXTRUDED HEIGHT-MAP MATRIX · {data.evaluated_windows}{" "}
                      WINDOWS
                    </div>
                    <h2 className="mt-1 text-xl font-extrabold tracking-tight text-[#1B2321]">
                      Where the Detector Was Right vs. Wrong
                    </h2>
                    <p className="mt-0.5 text-xs text-[#4A5854]">
                      Rows = what really happened; columns = what PRANA-108
                      predicted. Green/blue diagonal = right calls; red =
                      potholes mistaken for crashes.
                    </p>
                  </div>

                  <div className="rounded-2xl border border-[#1B2321]/12 bg-[#D5DDD9]/85 px-3.5 py-2 font-mono text-xs shadow-sm">
                    <span className="text-[#4A5854]">
                      {data.confusion_matrix.labels[inspectedCell.r]} →{" "}
                      {data.confusion_matrix.labels[inspectedCell.c]}:{" "}
                    </span>
                    <strong
                      className="tabular-nums"
                      style={{
                        color:
                          inspectedCell.r === inspectedCell.c
                            ? "#447A68"
                            : inspectedCell.val > 0
                              ? "#C96452"
                              : "#3B6E82",
                      }}
                    >
                      {inspectedCell.val} windows
                    </strong>
                  </div>
                </div>

                {/* Tilted Mineral Baseplate + Z-Extruded Confusion Blocks */}
                <div
                  style={{ perspective: "1100px" }}
                  className="flex min-h-[340px] flex-col items-center justify-center rounded-3xl border border-[#1B2321]/10 bg-[#D5DDD9]/45 py-6 px-4"
                >
                  <div
                    ref={matrixStageRef}
                    style={{
                      transformStyle: "preserve-3d",
                      transform: "rotateX(36deg) rotateZ(-12deg)",
                    }}
                    className="rounded-3xl border border-[#1B2321]/14 bg-[#D5DDD9] p-5 shadow-[0_30px_52px_-18px_rgba(27,35,33,0.34)]"
                  >
                    {/* Predicted Column Headers */}
                    <div className="mb-2.5 grid grid-cols-[36px_repeat(4,minmax(0,1fr))] gap-3 items-center font-mono text-[10px] font-extrabold text-[#4A5854]">
                      <span className="text-center opacity-70">ACT\PRD</span>
                      {data.confusion_matrix.labels.map((lbl) => (
                        <span key={lbl} className="text-center">
                          {shortTag(lbl)}
                        </span>
                      ))}
                    </div>

                    <div className="space-y-3">
                      {data.confusion_matrix.matrix.map((row, rIdx) => (
                        <div
                          key={data.confusion_matrix.labels[rIdx] ?? rIdx}
                          style={{ transformStyle: "preserve-3d" }}
                          className="grid grid-cols-[36px_repeat(4,minmax(0,1fr))] gap-3 items-center"
                        >
                          <span className="font-mono text-[10px] font-extrabold text-[#4A5854] text-center">
                            {shortTag(
                              data.confusion_matrix.labels[rIdx] ?? String(rIdx)
                            )}
                          </span>

                          {row.map((val, cIdx) => {
                            const isDiag = rIdx === cIdx;
                            const isFalseCrash =
                              cIdx === 0 && rIdx !== 0 && val > 0;
                            const isSelected =
                              inspectedCell.r === rIdx &&
                              inspectedCell.c === cIdx;

                            const zHeight = isDiag
                              ? Math.round(32 + Math.min(val, 80) * 0.32)
                              : isFalseCrash
                                ? 24
                                : val > 0
                                  ? 14
                                  : 4;

                            const topColor = isDiag
                              ? cIdx === 0 || cIdx === 3
                                ? "#447A68"
                                : "#3B6E82"
                              : isFalseCrash
                                ? "#C96452"
                                : val > 0
                                  ? "#B8843E"
                                  : "#C4CECA";

                            const textColor =
                              isDiag || isFalseCrash || val > 0
                                ? "#F2F0EA"
                                : "#4A5854";

                            return (
                              <button
                                key={`${rIdx}-${cIdx}`}
                                type="button"
                                onMouseEnter={() =>
                                  setHoveredCell({ r: rIdx, c: cIdx, val })
                                }
                                onClick={() =>
                                  setHoveredCell({ r: rIdx, c: cIdx, val })
                                }
                                style={{
                                  width: "64px",
                                  height: "64px",
                                  transformStyle: "preserve-3d",
                                }}
                                className="relative cursor-pointer focus:outline-none"
                              >
                                {/* Mineral Recessed Slot */}
                                <div className="absolute inset-0 rounded-xl bg-[#9BA8A3]/75 shadow-inner" />

                                {/* Extruded Top Block */}
                                <div
                                  style={{
                                    transform: `translateZ(${zHeight + (isSelected && !prefersReduced ? 6 : 0)}px)`,
                                    backgroundColor: topColor,
                                    color: textColor,
                                    boxShadow: isFalseCrash
                                      ? "0 14px 24px -6px rgba(201, 100, 82, 0.55), inset 0 1px 0 rgba(255,255,255,0.45)"
                                      : isDiag
                                        ? "0 14px 24px -8px rgba(27,35,33,0.34), inset 0 1px 0 rgba(255,255,255,0.4)"
                                        : "0 6px 12px -6px rgba(27,35,33,0.22)",
                                  }}
                                  className={`absolute inset-0 rounded-xl border flex flex-col items-center justify-center font-mono transition-transform duration-300 ${
                                    isSelected
                                      ? "border-white ring-2 ring-[#1B2321]/30"
                                      : "border-white/40"
                                  }`}
                                >
                                  <span className="text-base font-extrabold tabular-nums leading-none">
                                    {val}
                                  </span>
                                  <span className="mt-1 text-[8px] font-bold opacity-85">
                                    {shortTag(
                                      data.confusion_matrix.labels[rIdx] ?? ""
                                    )}
                                    →
                                    {shortTag(
                                      data.confusion_matrix.labels[cIdx] ?? ""
                                    )}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Legend Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#4A5854]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#447A68]" />
                    <span>Diagonal Hits</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#3B6E82]" />
                    <span>Pothole / Brake Class</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-bold text-[#A94938]">
                    <span className="h-2.5 w-2.5 rounded-sm bg-[#C96452]" />
                    <span>False Crash Trigger</span>
                  </span>
                </div>
              </div>
            </section>

            {/* Interactive Expandable Documented Failure Modes */}
            <section
              style={{
                background: "rgba(242, 240, 234, 0.96)",
                boxShadow:
                  "0 20px 44px -26px rgba(27,35,33,0.22), inset 0 1px 0 rgba(255,255,255,0.7)",
              }}
              className="rounded-3xl border border-[#1B2321]/12 p-5 space-y-4"
            >
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#8A5D20]">
                <WarningOctagon className="h-4 w-4" weight="fill" />
                <span>
                  Documented Field Failure Modes &amp; Mitigations (Click to
                  expand)
                </span>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                {data.failure_modes.map((fm) => {
                  const isOpen = expandedFailId === fm.id;
                  return (
                    <div
                      key={fm.id}
                      onClick={() =>
                        setExpandedFailId(isOpen ? null : fm.id)
                      }
                      className="rounded-2xl border border-[#1B2321]/12 bg-[#D5DDD9]/65 p-4 space-y-2 cursor-pointer transition-colors hover:bg-[#D5DDD9]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-extrabold text-[#1B2321]">
                          {fm.title}
                        </h3>
                        <div className="flex items-center gap-2">
                          <span className="rounded-full border border-[#B8843E]/40 bg-[#B8843E]/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#8A5D20]">
                            {fm.id}
                          </span>
                          <CaretDown
                            className={`h-3.5 w-3.5 text-[#4A5854] transition-transform duration-300 ${
                              isOpen ? "rotate-180" : ""
                            }`}
                            weight="bold"
                          />
                        </div>
                      </div>
                      <p className="text-xs text-[#4A5854]">
                        <strong className="text-[#1B2321]">Condition:</strong>{" "}
                        {fm.condition}
                      </p>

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
                              duration: prefersReduced ? 0 : 0.25,
                              ease: [0.32, 0.72, 0, 1],
                            }}
                            className="overflow-hidden space-y-1.5 pt-2 border-t border-[#1B2321]/10"
                          >
                            <p className="text-xs text-[#A94938]">
                              <strong>Degradation:</strong>{" "}
                              {fm.observed_degradation}
                            </p>
                            <p className="text-xs text-[#2F6150]">
                              <strong>Mitigation:</strong> {fm.mitigation}
                            </p>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Dataset Sources & Honest Limitations */}
            <section className="grid gap-6 lg:grid-cols-12">
              <div
                style={{
                  background: "rgba(242, 240, 234, 0.96)",
                  boxShadow:
                    "0 20px 44px -26px rgba(27,35,33,0.22), inset 0 1px 0 rgba(255,255,255,0.7)",
                }}
                className="lg:col-span-7 rounded-3xl border border-[#1B2321]/12 p-5 space-y-3"
              >
                <div className="flex items-center gap-2 text-sm font-extrabold text-[#1B2321]">
                  <Database
                    className="h-4 w-4 text-[#3B6E82]"
                    weight="duotone"
                  />
                  <span>Dataset Sources &amp; Open Attributions</span>
                </div>
                <div className="space-y-2.5">
                  {data.dataset_sources.map((ds) => (
                    <div
                      key={ds.name}
                      className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/65 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[#1B2321]">
                          {ds.name}
                        </span>
                        <span className="font-mono text-[10px] font-bold text-[#3B6E82]">
                          {ds.sample_count} samples ·{" "}
                          {ds.license_or_attribution}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#4A5854]">
                        {ds.role} — {ds.notes}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div
                style={{
                  background: "rgba(242, 240, 234, 0.96)",
                  boxShadow:
                    "0 20px 44px -26px rgba(27,35,33,0.22), inset 0 1px 0 rgba(255,255,255,0.7)",
                }}
                className="lg:col-span-5 rounded-3xl border border-[#1B2321]/12 p-5 space-y-3"
              >
                <div className="flex items-center gap-2 text-sm font-extrabold text-[#1B2321]">
                  <ShieldWarning
                    className="h-4 w-4 text-[#B8843E]"
                    weight="duotone"
                  />
                  <span>Honest Engineering Limitations</span>
                </div>
                <ul className="space-y-2.5">
                  {data.honest_limitations.map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/65 p-3 text-xs text-[#1B2321]/85"
                    >
                      <CheckCircle
                        className="h-4 w-4 shrink-0 text-[#447A68] mt-0.5"
                        weight="fill"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}
