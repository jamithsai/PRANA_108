"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  Ambulance,
  ArrowsClockwise,
  ArrowUpRight,
  CheckCircle,
  Lightning,
  NavigationArrow,
  Radio,
  ShieldWarning,
  Sparkle,
  WarningOctagon,
} from "@phosphor-icons/react";
import { CorridorMap } from "@/components/CorridorMap";
import { CartographyBackdrop } from "@/components/ui/CartographyBackdrop";
import { CartographyNav } from "@/components/ui/CartographyNav";
import { pranaApi } from "@/lib/api";
import {
  buildDeepPotholeTelemetry,
  buildHighwayCrashTelemetry,
} from "@/lib/scenarios";
import { usePranaWebSocket } from "@/lib/ws";
import type {
  AmbulanceOut,
  CrashAssessmentResponse,
  HospitalOut,
  IncidentDetailOut,
  IncidentOut,
} from "@/lib/types";

export default function DispatchPage() {
  const prefersReduced = useReducedMotion();
  const [incidents, setIncidents] = useState<IncidentOut[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<IncidentDetailOut | null>(null);
  const [hospitals, setHospitals] = useState<HospitalOut[]>([]);
  const [ambulances, setAmbulances] = useState<AmbulanceOut[]>([]);
  const [lastTelemetry, setLastTelemetry] =
    useState<CrashAssessmentResponse | null>(null);
  const [wsLog, setWsLog] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [flipTrapCard, setFlipTrapCard] = useState(true);

  const loadAll = useCallback(async () => {
    try {
      const [incList, hospList, ambList] = await Promise.all([
        pranaApi.listIncidents(false),
        pranaApi.listHospitals(),
        pranaApi.listAmbulances(),
      ]);
      setIncidents(incList);
      setHospitals(hospList);
      setAmbulances(ambList);
      setErrorMsg(null);

      setSelectedId((prev) => {
        if (prev && incList.some((i) => i.id === prev)) return prev;
        return incList[0]?.id ?? null;
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Cannot reach FastAPI backend on :8000"
      );
    }
  }, []);

  const loadDetail = useCallback(async (id: string | null) => {
    if (!id) {
      setDetail(null);
      return;
    }
    try {
      const d = await pranaApi.getIncidentDetail(id);
      setDetail(d);
    } catch {
      // ignore if cancelled
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      try {
        const [incList, hospList, ambList] = await Promise.all([
          pranaApi.listIncidents(false),
          pranaApi.listHospitals(),
          pranaApi.listAmbulances(),
        ]);
        if (cancelled) return;
        setIncidents(incList);
        setHospitals(hospList);
        setAmbulances(ambList);
        setErrorMsg(null);
        setSelectedId((prev) => {
          if (prev && incList.some((i) => i.id === prev)) return prev;
          return incList[0]?.id ?? null;
        });
      } catch (err) {
        if (cancelled) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Cannot reach FastAPI backend on :8000"
        );
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const fetchDetail = async () => {
      if (!selectedId) return;
      try {
        const d = await pranaApi.getIncidentDetail(selectedId);
        if (!cancelled) setDetail(d);
      } catch {
        // ignore
      }
    };
    void fetchDetail();
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const { status: wsStatus } = usePranaWebSocket(
    useCallback(
      (env) => {
        setWsLog((prev) =>
          [
            `${new Date().toLocaleTimeString()} · ${env.event}`,
            ...prev,
          ].slice(0, 5)
        );
        void loadAll();
        if (selectedId) {
          void loadDetail(selectedId);
        }
      },
      [loadAll, loadDetail, selectedId]
    )
  );

  const triggerCommandCrash = async () => {
    setBusy("sim-crash");
    setErrorMsg(null);
    try {
      const res = await pranaApi.ingestTelemetry(
        buildHighwayCrashTelemetry("en")
      );
      setLastTelemetry(res);
      if (res.incident) {
        setSelectedId(res.incident.id);
      }
      await loadAll();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed crash trigger"
      );
    } finally {
      setBusy(null);
    }
  };

  const triggerPotholeTest = async () => {
    setBusy("sim-pothole");
    setErrorMsg(null);
    try {
      const res = await pranaApi.ingestTelemetry(buildDeepPotholeTelemetry("en"));
      setLastTelemetry(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed pothole test"
      );
    } finally {
      setBusy(null);
    }
  };

  const handleDispatchReeval = async () => {
    if (!detail) return;
    setBusy("dispatch");
    try {
      await pranaApi.dispatchIncident(detail.id);
      await Promise.all([loadAll(), loadDetail(detail.id)]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Dispatch failed");
    } finally {
      setBusy(null);
    }
  };

  const handleAdvanceAmbulance = async () => {
    const ambId =
      detail?.assigned_ambulance?.id ||
      ambulances.find((a) => a.status !== "AVAILABLE")?.id;
    if (!ambId) return;
    setBusy("step");
    try {
      await pranaApi.stepAmbulance(ambId, { advance_step_pct: 20 });
      await Promise.all([loadAll(), loadDetail(selectedId)]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Step advance failed");
    } finally {
      setBusy(null);
    }
  };

  const selectedSummary =
    detail || incidents.find((i) => i.id === selectedId) || null;
  const activeAmb =
    detail?.assigned_ambulance ||
    ambulances.find((a) => a.assigned_incident_id === selectedSummary?.id) ||
    null;

  return (
    <div
      style={{
        background:
          "linear-gradient(140deg, #C9D1CE 0%, #B9C5C2 48%, #D2CEC6 100%)",
        color: "#1B2321",
        fontFamily: "var(--font-outfit), system-ui, sans-serif",
      }}
      className="relative min-h-[100dvh] flex flex-col overflow-x-hidden pb-10"
    >
      <CartographyBackdrop />
      <CartographyNav wsStatus={wsStatus} compact />

      {/* Compact Command Strip */}
      <header className="relative z-10 mx-auto w-full max-w-[1600px] px-4 pt-3">
        <div
          style={{
            background: "rgba(242, 240, 234, 0.96)",
            boxShadow:
              "0 20px 44px -26px rgba(27,35,33,0.22), inset 0 1px 0 rgba(255,255,255,0.7)",
          }}
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1B2321]/12 px-4 py-3"
        >
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-[#1B2321]">
              PRANA-108 · Anti-Referral Dispatch
            </h1>
            <span className="rounded-full border border-[#1B2321]/12 bg-[#D5DDD9] px-3 py-0.5 font-mono text-[11px] font-bold text-[#3B6E82] tabular-nums">
              OPEN: {incidents.length} · FLEET: {ambulances.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={triggerCommandCrash}
              disabled={busy !== null}
              className="rounded-full bg-[#C96452] hover:bg-[#b55544] active:scale-[0.98] px-3.5 py-1.5 text-xs font-bold text-[#F2F0EA] flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-sm transition-colors"
            >
              <Lightning className="h-3.5 w-3.5" weight="fill" />
              <span>
                {busy === "sim-crash" ? "Triggering..." : "Trigger NH-16 Crash"}
              </span>
            </button>

            <button
              type="button"
              onClick={triggerPotholeTest}
              disabled={busy !== null}
              className="rounded-full border border-[#B8843E]/45 bg-[#B8843E]/12 hover:bg-[#B8843E]/20 px-3.5 py-1.5 text-xs font-bold text-[#8A5D20] flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
            >
              <WarningOctagon className="h-3.5 w-3.5" weight="bold" />
              <span>Test Pothole Filter</span>
            </button>

            <button
              type="button"
              onClick={loadAll}
              className="rounded-full border border-[#1B2321]/14 bg-[#D5DDD9]/80 hover:bg-[#D5DDD9] px-3 py-1.5 text-xs font-semibold text-[#1B2321] flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <ArrowsClockwise className="h-3.5 w-3.5" weight="bold" />
              <span>Sync</span>
            </button>
          </div>
        </div>
      </header>

      {errorMsg && (
        <div className="relative z-10 mx-auto mt-3 w-full max-w-[1600px] px-4">
          <div className="rounded-2xl border border-[#B8843E]/45 bg-[#F2F0EA]/92 px-4 py-2 text-xs font-semibold text-[#8A5D20]">
            {errorMsg}
          </div>
        </div>
      )}

      {/* 3-Column Kinetic Cartography Command Grid */}
      <main className="relative z-10 mx-auto w-full max-w-[1600px] flex-1 p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* LEFT PANE: Incident Queue + Multi-Modal Verification + WS Feed */}
        <section className="lg:col-span-3 flex flex-col gap-4">
          <div
            style={{
              background: "rgba(242, 240, 234, 0.96)",
              boxShadow:
                "0 20px 44px -26px rgba(27,35,33,0.2), inset 0 1px 0 rgba(255,255,255,0.65)",
            }}
            className="rounded-3xl border border-[#1B2321]/12 p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#3B6E82]">
                Live Incident Queue
              </h2>
              <span className="font-mono text-[11px] font-bold text-[#447A68] tabular-nums">
                {incidents.length} ACTIVE
              </span>
            </div>

            {incidents.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#1B2321]/20 bg-[#D5DDD9]/60 p-4 text-center space-y-2">
                <ShieldWarning
                  className="mx-auto h-6 w-6 text-[#3B6E82]"
                  weight="duotone"
                />
                <p className="text-xs text-[#4A5854]">
                  No active crashes on NH-16. Trigger one from{" "}
                  <code className="font-mono text-[#1B2321]">/responder</code>{" "}
                  or click{" "}
                  <strong className="text-[#1B2321]">
                    Trigger NH-16 Crash
                  </strong>
                  .
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                {incidents.map((inc) => {
                  const selected = inc.id === selectedSummary?.id;
                  const sevBadge =
                    inc.severity === "CRITICAL"
                      ? "bg-[#C96452]/14 text-[#A94938] border-[#C96452]/35"
                      : inc.severity === "URGENT"
                        ? "bg-[#B8843E]/15 text-[#8A5D20] border-[#B8843E]/40"
                        : "bg-[#3B6E82]/14 text-[#2B586B] border-[#3B6E82]/35";

                  return (
                    <button
                      key={inc.id}
                      type="button"
                      onClick={() => setSelectedId(inc.id)}
                      className={`w-full text-left rounded-2xl border p-3 transition-all cursor-pointer ${
                        selected
                          ? "border-[#3B6E82] bg-[#DCE4E0] shadow-sm"
                          : "border-[#1B2321]/10 bg-[#D5DDD9]/55 hover:bg-[#D5DDD9]/90"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${sevBadge}`}
                        >
                          {inc.severity}
                        </span>
                        <span className="font-mono text-[10px] font-semibold text-[#4A5854]">
                          {inc.status}
                        </span>
                      </div>
                      <div className="mt-1.5 text-xs font-bold text-[#1B2321] truncate">
                        {inc.matched_hospital_name || "Awaiting Match"}
                      </div>
                      <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-[#4A5854] tabular-nums">
                        <span>
                          {inc.lat.toFixed(4)}, {inc.lng.toFixed(4)}
                        </span>
                        {inc.referral_trap_avoided && (
                          <span className="text-[#447A68] font-bold">
                            TRAP AVOIDED
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Multi-Modal Verification */}
          <div
            style={{
              background: "rgba(242, 240, 234, 0.96)",
              boxShadow:
                "0 20px 44px -26px rgba(27,35,33,0.2), inset 0 1px 0 rgba(255,255,255,0.65)",
            }}
            className="rounded-3xl border border-[#1B2321]/12 p-4 space-y-3"
          >
            <h2 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#3B6E82]">
              Multi-Modal Crash Verification
            </h2>

            {lastTelemetry?.pothole_rejected && (
              <div className="rounded-2xl border border-[#447A68]/45 bg-[#447A68]/12 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#2F6150]">
                  <CheckCircle className="h-4 w-4" weight="fill" />
                  <span>POTHOLE REJECTED (NO FALSE DISPATCH)</span>
                </div>
                <p className="text-[11px] text-[#1B2321]/80">
                  {lastTelemetry.explanation}
                </p>
              </div>
            )}

            {selectedSummary ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                  <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/75 p-2.5">
                    <div className="text-[9px] font-semibold text-[#4A5854]">
                      FUSED
                    </div>
                    <div className="text-base font-extrabold text-[#C96452]">
                      {(selectedSummary.crash_probability * 100).toFixed(0)}%
                    </div>
                  </div>
                  <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/75 p-2.5">
                    <div className="text-[9px] font-semibold text-[#4A5854]">
                      IMU
                    </div>
                    <div className="text-base font-extrabold text-[#3B6E82]">
                      {(selectedSummary.imu_score * 100).toFixed(0)}%
                    </div>
                  </div>
                  <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/75 p-2.5">
                    <div className="text-[9px] font-semibold text-[#4A5854]">
                      AUDIO
                    </div>
                    <div className="text-base font-extrabold text-[#447A68]">
                      {(selectedSummary.audio_score * 100).toFixed(0)}%
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/60 p-3 text-[11px] space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#4A5854]">Pothole Gate</span>
                    <span className="font-mono font-bold text-[#447A68]">
                      {selectedSummary.pothole_rejected
                        ? "REJECTED"
                        : "PASSED (CRASH)"}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-[#4A5854] shrink-0">Triage</span>
                    <span className="font-mono font-semibold text-right break-all text-[#1B2321]">
                      {selectedSummary.triage_state}
                    </span>
                  </div>
                  {selectedSummary.failure_flags.length > 0 && (
                    <div className="pt-1 text-[#8A5D20] font-mono font-semibold">
                      Flags: {selectedSummary.failure_flags.join(", ")}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#4A5854]">
                Select an incident to inspect IMU + audio fusion telemetry.
              </p>
            )}
          </div>

          {/* Live /ws Stream */}
          <div
            style={{
              background: "rgba(242, 240, 234, 0.96)",
              boxShadow:
                "0 20px 44px -26px rgba(27,35,33,0.2), inset 0 1px 0 rgba(255,255,255,0.65)",
            }}
            className="rounded-3xl border border-[#1B2321]/12 p-4 space-y-2"
          >
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#3B6E82]">
              <Radio className="h-3.5 w-3.5" weight="bold" />
              <span>Live /ws Telemetry Feed</span>
            </div>
            {wsLog.length === 0 ? (
              <p className="font-mono text-[11px] text-[#4A5854]">
                Listening for telemetry, ER toggles, and 108 updates...
              </p>
            ) : (
              <ul className="space-y-1 font-mono text-[11px] text-[#1B2321]/85">
                {wsLog.map((line, idx) => (
                  <li key={idx} className="truncate">
                    {line}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* CENTER PANE: Interactive Leaflet NH-16 Corridor + 3D Flip Trap-vs-Match Card */}
        <section className="lg:col-span-5 flex flex-col gap-4">
          <div className="flex-1 min-h-[410px]">
            <CorridorMap
              hospitals={hospitals}
              ambulances={ambulances}
              selectedIncident={selectedSummary}
              activeAmbulance={activeAmb}
              onAdvanceAmbulance={handleAdvanceAmbulance}
              busy={busy}
            />
          </div>

          {/* Interactive 3D Flip Comparison Card */}
          {selectedSummary && (
            <div className="space-y-2.5" style={{ perspective: "1200px" }}>
              <div className="flex items-center justify-between px-1">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#3B6E82]">
                  3D Anti-Referral Route Comparison (Click card to flip)
                </span>
                <button
                  type="button"
                  onClick={() => setFlipTrapCard((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#1B2321]/14 bg-[#F2F0EA]/90 hover:bg-[#F2F0EA] px-3 py-1 font-mono text-[10px] font-bold text-[#1B2321] cursor-pointer shadow-sm"
                >
                  <ArrowsClockwise className="h-3 w-3" weight="bold" />
                  <span>
                    {flipTrapCard ? "View Nearest Trap" : "View Recommended"}
                  </span>
                </button>
              </div>

              <motion.div
                animate={{ rotateY: flipTrapCard ? 180 : 0 }}
                transition={
                  prefersReduced
                    ? { duration: 0 }
                    : { type: "spring", stiffness: 210, damping: 24 }
                }
                style={{ transformStyle: "preserve-3d" }}
                onClick={() => setFlipTrapCard((v) => !v)}
                className="relative min-h-[146px] cursor-pointer"
              >
                {/* Front: Nearest Clinic (Referral Trap) */}
                <div
                  style={{
                    background: "rgba(242, 240, 234, 0.94)",
                    backfaceVisibility: "hidden",
                    WebkitBackfaceVisibility: "hidden",
                    boxShadow: "0 18px 36px -24px rgba(27,35,33,0.28)",
                  }}
                  className="absolute inset-0 rounded-3xl border-2 border-[#B8843E]/65 p-4 flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-[#B8843E]/16 border border-[#B8843E]/35 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#8A5D20]">
                      NEAREST CLINIC · HIGH REFERRAL RISK
                    </span>
                    <span className="font-mono text-sm font-extrabold tabular-nums text-[#8A5D20]">
                      {selectedSummary.nearest_eta_minutes != null
                        ? `${selectedSummary.nearest_eta_minutes.toFixed(1)} min`
                        : "—"}
                    </span>
                  </div>
                  <div>
                    <div className="text-base font-extrabold text-[#1B2321]">
                      {selectedSummary.nearest_hospital_name || "Peripheral PHC"}
                    </div>
                    <p className="mt-1 text-xs text-[#4A5854] line-clamp-2">
                      {selectedSummary.referral_trap_reason ||
                        "Lacks CT scanner / blood bank / neuro trauma — risks secondary referral delay."}
                    </p>
                  </div>
                </div>

                {/* Back: Trauma-Matched Hospital (Recommended) */}
                <div
                  style={{
                    background: "rgba(242, 240, 234, 0.96)",
                    backfaceVisibility: "hidden",
                    WebkitBackfaceVisibility: "hidden",
                    transform: "rotateY(180deg)",
                    boxShadow: "0 18px 36px -24px rgba(27,35,33,0.28)",
                  }}
                  className="absolute inset-0 rounded-3xl border-2 border-[#447A68]/70 p-4 flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-[#447A68]/15 border border-[#447A68]/35 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#2F6150]">
                      TRAUMA-MATCHED · RECOMMENDED
                    </span>
                    <span className="font-mono text-sm font-extrabold tabular-nums text-[#3B6E82]">
                      {selectedSummary.recommended_eta_minutes != null
                        ? `${selectedSummary.recommended_eta_minutes.toFixed(1)} min`
                        : "—"}
                    </span>
                  </div>
                  <div>
                    <div className="text-base font-extrabold text-[#1B2321]">
                      {selectedSummary.matched_hospital_name ||
                        "Level-1 Trauma Center"}
                    </div>
                    <p className="mt-1 text-xs font-medium text-[#2F6150]">
                      {selectedSummary.referral_trap_avoided
                        ? "Anti-Referral Guard: Direct single-hop routing to verified CT + Blood + ICU + OT facility."
                        : "Verified trauma capabilities confirmed online."}
                    </p>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </section>

        {/* RIGHT PANE: 108 Unit Progression + Hospital Capability Match Matrix */}
        <section className="lg:col-span-4 flex flex-col gap-4">
          <div
            style={{
              background: "rgba(242, 240, 234, 0.96)",
              boxShadow:
                "0 20px 44px -26px rgba(27,35,33,0.2), inset 0 1px 0 rgba(255,255,255,0.65)",
            }}
            className="rounded-3xl border border-[#1B2321]/12 p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#3B6E82]">
                108 Unit &amp; Route Progression
              </h2>
              {activeAmb && (
                <span className="rounded-full bg-[#3B6E82]/14 border border-[#3B6E82]/30 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#2B586B]">
                  {activeAmb.callsign} · {activeAmb.status}
                </span>
              )}
            </div>

            {activeAmb ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                  <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/75 p-2.5">
                    <div className="text-[9px] font-semibold text-[#4A5854]">
                      VEHICLE
                    </div>
                    <div className="font-extrabold text-[#1B2321]">
                      {activeAmb.vehicle_type}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/75 p-2.5">
                    <div className="text-[9px] font-semibold text-[#4A5854]">
                      ETA
                    </div>
                    <div className="font-extrabold text-[#3B6E82]">
                      {activeAmb.eta_minutes != null
                        ? `${activeAmb.eta_minutes.toFixed(1)}m`
                        : "—"}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/75 p-2.5">
                    <div className="text-[9px] font-semibold text-[#4A5854]">
                      ROUTE
                    </div>
                    <div className="font-extrabold text-[#447A68]">
                      {activeAmb.progress_pct.toFixed(0)}%
                    </div>
                  </div>
                </div>

                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#D5DDD9] border border-[#1B2321]/10">
                  <div
                    className="h-full bg-[#3B6E82] transition-all duration-300"
                    style={{
                      width: `${Math.min(100, activeAmb.progress_pct)}%`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#4A5854]">
                Select an active incident to inspect its assigned 108 ALS unit.
              </p>
            )}

            <div className="grid sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleDispatchReeval}
                disabled={!detail || busy !== null}
                className="rounded-full bg-[#1B2321] hover:bg-[#2c3835] px-3.5 py-2 text-xs font-bold text-[#F2F0EA] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
              >
                <Sparkle className="h-3.5 w-3.5" weight="fill" />
                <span>
                  {busy === "dispatch" ? "Matching..." : "1-Click Re-Dispatch"}
                </span>
              </button>

              <button
                type="button"
                onClick={handleAdvanceAmbulance}
                disabled={!activeAmb || busy !== null}
                className="rounded-full border border-[#3B6E82]/45 bg-[#3B6E82]/14 hover:bg-[#3B6E82]/22 px-3.5 py-2 text-xs font-bold text-[#2B586B] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
              >
                <NavigationArrow className="h-3.5 w-3.5" weight="bold" />
                <span>
                  {busy === "step" ? "Advancing..." : "Advance 108 (+20%)"}
                </span>
              </button>
            </div>
          </div>

          {/* Hospital Capability Match Matrix */}
          <div
            style={{
              background: "rgba(242, 240, 234, 0.96)",
              boxShadow:
                "0 20px 44px -26px rgba(27,35,33,0.2), inset 0 1px 0 rgba(255,255,255,0.65)",
            }}
            className="rounded-3xl border border-[#1B2321]/12 p-4 flex-1 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#3B6E82]">
                Hospital Capability Matrix
              </h2>
              <span className="font-mono text-[10px] font-semibold text-[#4A5854]">
                CT · BLOOD · NEURO · ICU · OT
              </span>
            </div>

            {detail?.hospital_candidates &&
            detail.hospital_candidates.length > 0 ? (
              <div className="space-y-2 max-h-[410px] overflow-y-auto pr-1">
                {detail.hospital_candidates.map((cand) => {
                  const h = cand.hospital;
                  const isMatched = h.id === detail.matched_hospital_id;
                  return (
                    <div
                      key={h.id}
                      className={`rounded-2xl border p-3 space-y-2 transition-colors ${
                        isMatched
                          ? "border-[#447A68] bg-[#447A68]/12"
                          : cand.is_referral_trap
                            ? "border-[#B8843E]/45 bg-[#B8843E]/10"
                            : "border-[#1B2321]/10 bg-[#D5DDD9]/55"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-extrabold text-[#1B2321]">
                              {h.name}
                            </span>
                            {isMatched && (
                              <span className="rounded-full bg-[#447A68] px-2 py-0.5 font-mono text-[9px] font-extrabold text-[#F2F0EA]">
                                ASSIGNED
                              </span>
                            )}
                            {cand.is_referral_trap && !isMatched && (
                              <span className="rounded-full bg-[#B8843E]/18 border border-[#B8843E]/35 px-2 py-0.5 font-mono text-[9px] font-bold text-[#8A5D20]">
                                REFERRAL TRAP
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[10px] text-[#4A5854] tabular-nums">
                            {cand.distance_km.toFixed(1)} km ·{" "}
                            {cand.eta_minutes.toFixed(1)} min · Level{" "}
                            {h.trauma_level || "PHC"}
                          </div>
                        </div>
                        <div className="text-right font-mono">
                          <div className="text-sm font-extrabold tabular-nums text-[#3B6E82]">
                            {cand.suitability_score.toFixed(0)}
                          </div>
                          <div className="text-[9px] font-semibold text-[#4A5854]">
                            SCORE
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1 font-mono text-[10px]">
                        {[
                          { label: "CT", ok: h.has_ct },
                          { label: "BLOOD", ok: h.has_blood_bank },
                          { label: "NEURO", ok: h.has_neuro },
                          {
                            label: `ICU:${h.icu_beds_free}`,
                            ok: h.icu_beds_free > 0,
                          },
                          { label: "OT", ok: h.ot_ready },
                        ].map((cap) => (
                          <span
                            key={cap.label}
                            className={`rounded-full border px-2 py-0.5 font-bold ${
                              cap.ok
                                ? "border-[#447A68]/35 bg-[#447A68]/14 text-[#2F6150]"
                                : "border-[#C96452]/35 bg-[#C96452]/14 text-[#A94938]"
                            }`}
                          >
                            {cap.label}
                          </span>
                        ))}
                      </div>

                      <p className="text-[11px] text-[#4A5854] leading-snug">
                        {cand.rationale}
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-[#1B2321]/18 bg-[#D5DDD9]/60 p-4 text-xs text-[#4A5854]">
                Capability scoring matrix loads automatically when an incident
                is selected.
              </div>
            )}

            <div className="mt-auto border-t border-[#1B2321]/10 pt-2.5 flex items-center justify-between text-[11px] text-[#4A5854]">
              <span className="flex items-center gap-1.5 font-medium">
                <Ambulance className="h-3.5 w-3.5 text-[#3B6E82]" weight="bold" />
                <span>
                  {ambulances.filter((a) => a.status === "AVAILABLE").length}{" "}
                  standby ·{" "}
                  {ambulances.filter((a) => a.status !== "AVAILABLE").length}{" "}
                  active
                </span>
              </span>
              <Link
                href="/hospital"
                className="inline-flex items-center gap-1 font-bold text-[#2F6150] hover:underline"
              >
                <span>ER Readiness</span>
                <ArrowUpRight className="h-3.5 w-3.5" weight="bold" />
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
