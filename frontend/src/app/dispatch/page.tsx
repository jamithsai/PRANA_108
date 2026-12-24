"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  Ambulance,
  ArrowsClockwise,
  ArrowUpRight,
  CheckCircle,
  Eye,
  EyeSlash,
  Lightning,
  NavigationArrow,
  Radio,
  ShieldWarning,
  Sparkle,
  TrafficSignal,
  WarningOctagon,
} from "@phosphor-icons/react";
import { CorridorMap } from "@/components/CorridorMap";
import { PublicDispatchTracker } from "@/components/dispatch/PublicDispatchTracker";
import { CartographyBackdrop } from "@/components/ui/CartographyBackdrop";
import { CartographyNav } from "@/components/ui/CartographyNav";
import { IncidentLifecycleStrip } from "@/components/ui/IncidentLifecycleStrip";
import { useAuth } from "@/lib/auth";
import { useCorridor } from "@/lib/corridor";
import { pranaApi } from "@/lib/api";
import {
  formatIncidentStatus,
  formatMechanism,
  formatNH16Stretch,
  formatRedFlag,
  formatTriageSummary,
  formatVehicleType,
} from "@/lib/format";
import {
  buildDeepPotholeTelemetry,
  buildHighwayCrashTelemetry,
} from "@/lib/scenarios";
import { usePranaWebSocket } from "@/lib/ws";
import type {
  AmbulanceOut,
  CrashAssessmentResponse,
  GreenCorridorPlanOut,
  HospitalOut,
  IncidentDetailOut,
  IncidentLifecycleOut,
  IncidentOut,
  LifecycleStageTarget,
} from "@/lib/types";

export default function DispatchPage() {
  const prefersReduced = useReducedMotion();
  const { hasRole, loading: authLoading } = useAuth();
  const { corridor, meta } = useCorridor();
  const isCrew = hasRole("ambulance_108", "admin");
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
  const [greenCorridor, setGreenCorridor] = useState<GreenCorridorPlanOut | null>(null);
  const [lifecycle, setLifecycle] = useState<IncidentLifecycleOut | null>(null);
  const [lifecycleToast, setLifecycleToast] = useState<string | null>(null);
  const [showGreenWave, setShowGreenWave] = useState(true);
  const [waveToast, setWaveToast] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!isCrew) return;
    try {
      const [incList, hospList, ambList] = await Promise.all([
        pranaApi.listIncidents(false, corridor),
        pranaApi.listHospitals(corridor),
        pranaApi.listAmbulances(corridor),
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
  }, [corridor, isCrew]);

  const loadDetail = useCallback(
    async (id: string | null) => {
      if (!id || !isCrew) {
        setDetail(null);
        setGreenCorridor(null);
        setLifecycle(null);
        return;
      }
      try {
        const [d, gc, lc] = await Promise.all([
          pranaApi.getIncidentDetail(id),
          pranaApi.getGreenCorridor(id).catch(() => null),
          pranaApi.getIncidentLifecycle(id).catch(() => null),
        ]);
        setDetail(d);
        setGreenCorridor(gc);
        setLifecycle(lc);
      } catch {
        // ignore if cancelled
      }
    },
    [isCrew]
  );

  useEffect(() => {
    if (!isCrew) {
      queueMicrotask(() => {
        setIncidents([]);
        setAmbulances([]);
        setHospitals([]);
        setDetail(null);
        setGreenCorridor(null);
        setSelectedId(null);
        setWaveToast(null);
      });
      return;
    }
    let cancelled = false;
    const init = async () => {
      try {
        const [incList, hospList, ambList] = await Promise.all([
          pranaApi.listIncidents(false, corridor),
          pranaApi.listHospitals(corridor),
          pranaApi.listAmbulances(corridor),
        ]);
        if (cancelled) return;
        setIncidents(incList);
        setHospitals(hospList);
        setAmbulances(ambList);
        setDetail(null);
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
  }, [corridor, isCrew]);

  useEffect(() => {
    if (!isCrew || !selectedId) return;
    let cancelled = false;
    const fetchDetail = async () => {
      try {
        const [d, gc, lc] = await Promise.all([
          pranaApi.getIncidentDetail(selectedId),
          pranaApi.getGreenCorridor(selectedId).catch(() => null),
          pranaApi.getIncidentLifecycle(selectedId).catch(() => null),
        ]);
        if (!cancelled) {
          setDetail(d);
          setGreenCorridor(gc);
          setLifecycle(lc);
        }
      } catch {
        // ignore
      }
    };
    void fetchDetail();
    return () => {
      cancelled = true;
    };
  }, [selectedId, isCrew]);

  const { status: wsStatus } = usePranaWebSocket(
    useCallback(
      (env) => {
        if (!isCrew) return;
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
      [isCrew, loadAll, loadDetail, selectedId]
    ),
    isCrew
  );

  const triggerCommandCrash = async () => {
    setBusy("sim-crash");
    setErrorMsg(null);
    try {
      const payload = buildHighwayCrashTelemetry(meta.defaultLang);
      payload.lat = meta.crashPresets.primary.lat;
      payload.lng = meta.crashPresets.primary.lng;
      const res = await pranaApi.ingestTelemetry(payload);
      setLastTelemetry(res);
      if (res.incident) {
        setSelectedId(res.incident.id);
      }
      await loadAll();
      if (res.incident) {
        await loadDetail(res.incident.id);
      }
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
      const payload = buildDeepPotholeTelemetry(meta.defaultLang);
      payload.lat = meta.crashPresets.primary.lat;
      payload.lng = meta.crashPresets.primary.lng;
      const res = await pranaApi.ingestTelemetry(payload);
      setLastTelemetry(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed pothole test"
      );
    } finally {
      setBusy(null);
    }
  };

  const handleResetDemo = async () => {
    setBusy("reset");
    setErrorMsg(null);
    try {
      const res = await pranaApi.resetDemo(corridor);
      setLastTelemetry(null);
      const firstId = res.seeded_incidents?.[0]?.id ?? null;
      await loadAll();
      if (firstId) {
        setSelectedId(firstId);
        await loadDetail(firstId);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to reset demo corridor"
      );
    } finally {
      setBusy(null);
    }
  };

  const handleDispatchReeval = async () => {
    const targetId = detail?.id || selectedId;
    if (!targetId) return;
    setBusy("dispatch");
    setErrorMsg(null);
    try {
      await pranaApi.dispatchIncident(targetId);
      await Promise.all([loadAll(), loadDetail(targetId)]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Dispatch failed");
    } finally {
      setBusy(null);
    }
  };

  const selectedSummary =
    (detail && detail.id === selectedId ? detail : null) ||
    incidents.find((i) => i.id === selectedId) ||
    detail ||
    null;

  const activeAmb =
    (detail && detail.id === selectedSummary?.id
      ? detail.assigned_ambulance
      : null) ||
    ambulances.find((a) => a.id === selectedSummary?.assigned_ambulance_id) ||
    ambulances.find((a) => a.assigned_incident_id === selectedSummary?.id) ||
    null;

  const handleAdvanceAmbulance = async () => {
    const targetId = selectedSummary?.id || selectedId;
    setBusy("step");
    setErrorMsg(null);
    try {
      let ambId = activeAmb?.id || null;
      // Ensure an ambulance is assigned if this incident didn't have one yet
      if (!ambId && targetId) {
        const assigned = await pranaApi.dispatchIncident(targetId);
        ambId = assigned.ambulance?.id || null;
      }
      if (!ambId) {
        ambId = ambulances.find((a) => a.status !== "AVAILABLE")?.id || null;
      }
      if (!ambId) return;
      await pranaApi.stepAmbulance(ambId, { advance_step_pct: 20 });
      await Promise.all([loadAll(), loadDetail(targetId)]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Step advance failed");
    } finally {
      setBusy(null);
    }
  };

  const handleCrewStage = async (stage: LifecycleStageTarget, note: string) => {
    const targetId = selectedSummary?.id || selectedId;
    if (!targetId) return;
    setBusy(`stage-${stage}`);
    setErrorMsg(null);
    setLifecycleToast(null);
    try {
      const updated = await pranaApi.advanceLifecycleStage(targetId, { stage, note });
      setLifecycle(updated);
      setLifecycleToast(
        `Status updated to ${stage.replaceAll("_", " ")} for ${targetId}.`
      );
      await Promise.all([loadAll(), loadDetail(targetId)]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to update lifecycle stage."
      );
    } finally {
      setBusy(null);
    }
  };

  const handleToggleGreenWave = async (enabled: boolean) => {
    const targetId = selectedSummary?.id || selectedId;
    if (!targetId) return;
    setBusy("green-wave");
    setErrorMsg(null);
    setWaveToast(null);
    try {
      const plan = await pranaApi.setGreenCorridorOverride(targetId, enabled);
      setGreenCorridor(plan);
      setShowGreenWave(true);
      setWaveToast(
        enabled
          ? `Green Wave override sent! ${plan.green_locked_count} signal(s) locked on ${plan.corridor_label} (${plan.control_desk}).`
          : `Manual Green Wave override released for ${plan.incident_id} (${plan.control_desk}).`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Failed to update Green Corridor signal lock"
      );
    } finally {
      setBusy(null);
    }
  };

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
      <CartographyNav wsStatus={isCrew ? wsStatus : "disconnected"} compact />

      {!authLoading && !isCrew ? (
        <PublicDispatchTracker />
      ) : (
      <>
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
              108 Ambulance Control Room
            </h1>
            <span className="rounded-full border border-[#1B2321]/12 bg-[#D5DDD9] px-3 py-0.5 font-mono text-[11px] font-bold text-[#3B6E82] tabular-nums">
              {incidents.length} ACTIVE CRASHES · {ambulances.length} AMBULANCES
            </span>
            <span className="rounded-full border border-[#B8843E]/40 bg-[#B8843E]/12 px-2.5 py-0.5 font-mono text-[10px] font-extrabold text-[#8A5D20]">
              DEMO / SIMULATED FLEET
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isCrew ? (
              <>
                <button
                  type="button"
                  onClick={triggerCommandCrash}
                  disabled={busy !== null}
                  className="rounded-full bg-[#C96452] hover:bg-[#b55544] active:scale-[0.98] px-3.5 py-1.5 text-xs font-bold text-[#F2F0EA] flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-sm transition-colors"
                >
                  <Lightning className="h-3.5 w-3.5" weight="fill" />
                  <span>
                    {busy === "sim-crash" ? "Triggering..." : "Simulate New Crash"}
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
                  onClick={handleResetDemo}
                  disabled={busy !== null}
                  className="rounded-full border border-[#3B6E82]/40 bg-[#3B6E82]/12 hover:bg-[#3B6E82]/22 px-3 py-1.5 text-xs font-bold text-[#2B586B] flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
                >
                  <ArrowsClockwise className="h-3.5 w-3.5" weight="bold" />
                  <span>{busy === "reset" ? "Resetting..." : "Reset Demo"}</span>
                </button>
              </>
            ) : (
              <Link
                href="/login"
                className="rounded-full bg-[#1B2321] hover:bg-[#2F3B38] px-3.5 py-1.5 text-xs font-bold text-[#F2F0EA] flex items-center gap-1.5 transition-colors"
              >
                <span>Public Tracking · 108 Crew Sign In</span>
              </Link>
            )}

            <button
              type="button"
              onClick={loadAll}
              className="rounded-full border border-[#1B2321]/14 bg-[#D5DDD9]/80 hover:bg-[#D5DDD9] px-3 py-1.5 text-xs font-semibold text-[#1B2321] flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </header>

      {errorMsg && (
        <div className="relative z-10 mx-auto mt-3 w-full max-w-[1600px] px-4">
          <div className="rounded-2xl border border-[#B8843E]/45 bg-[#F2F0EA]/96 px-4 py-2 text-xs font-semibold text-[#8A5D20]">
            {errorMsg}
          </div>
        </div>
      )}

      {/* 3-Column Kinetic Cartography Command Grid */}
      <main className="relative z-10 mx-auto w-full max-w-[1600px] flex-1 p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* LEFT PANE: Incident Queue + Real-Crash Check + Live Feed */}
        <section className="lg:col-span-3 flex flex-col gap-4">
          <div
            style={{
              background: "rgba(242, 240, 234, 0.96)",
              boxShadow:
                "0 20px 44px -26px rgba(27,35,33,0.2), inset 0 1px 0 rgba(255,255,255,0.65)",
            }}
            className="rounded-3xl border border-[#1B2321]/12 p-4 space-y-3"
          >
            <div>
              <div className="flex items-center justify-between">
                <h2 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#3B6E82]">
                  Active Crash Alerts
                </h2>
                <span className="font-mono text-[11px] font-bold text-[#447A68] tabular-nums">
                  {incidents.length} OPEN
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-[#4A5854]">
                Click any alert below to switch the map and hospital route.
              </p>
            </div>

            {incidents.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#1B2321]/20 bg-[#D5DDD9]/60 p-4 text-center space-y-2">
                <ShieldWarning
                  className="mx-auto h-6 w-6 text-[#3B6E82]"
                  weight="duotone"
                />
                <p className="text-xs text-[#4A5854]">
                  No active crashes on {meta.shortLabel}. Click{" "}
                  <strong className="text-[#1B2321]">Simulate New Crash</strong>{" "}
                  or{" "}
                  <strong className="text-[#2B586B]">Reset Demo</strong> above.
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
                          ? "border-[#3B6E82] bg-[#DCE4E0] shadow-sm ring-1 ring-[#3B6E82]/30"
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
                          {formatIncidentStatus(inc.status)}
                        </span>
                      </div>
                      <div className="mt-1.5 text-xs font-extrabold text-[#1B2321] truncate">
                        {formatNH16Stretch(inc.lat, inc.lng)} →{" "}
                        {inc.matched_hospital_name || "Finding Hospital"}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#4A5854] truncate">
                        {formatMechanism(inc.mechanism)} ·{" "}
                        {formatVehicleType(inc.vehicle_type)}
                      </div>
                      {(inc.victim_count >= 2 ||
                        (inc.blood_group && inc.blood_group !== "UNKNOWN") ||
                        inc.pre_op_red_flags.length > 0 ||
                        inc.contact_alerts_sent.length > 0) && (
                        <div className="mt-1.5 flex flex-wrap gap-1 font-mono text-[9px] font-extrabold">
                          {inc.victim_count >= 2 && (
                            <span className="rounded-full bg-[#B8843E] px-2 py-0.5 text-[#F2F0EA]">
                              MULTI-VICTIM ({inc.victim_count})
                            </span>
                          )}
                          {((inc.blood_group && inc.blood_group !== "UNKNOWN") ||
                            inc.pre_op_red_flags.length > 0) && (
                            <span className="rounded-full bg-[#C96452] px-2 py-0.5 text-[#F2F0EA]">
                              {inc.blood_group !== "UNKNOWN"
                                ? `BLOOD ${inc.blood_group}`
                                : "PRE-OP FLAG"}
                            </span>
                          )}
                          {inc.contact_alerts_sent.length > 0 && (
                            <span className="rounded-full bg-[#3B6E82]/16 border border-[#3B6E82]/35 px-2 py-0.5 text-[#2B586B]">
                              {inc.contact_alerts_sent.length} ICE ALERTED
                            </span>
                          )}
                        </div>
                      )}
                      <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-[#4A5854] tabular-nums">
                        <span>
                          {inc.lat.toFixed(4)}, {inc.lng.toFixed(4)}
                        </span>
                        {inc.referral_trap_avoided && (
                          <span className="text-[#447A68] font-bold">
                            SKIPPED SMALL CLINIC
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Real Crash Check (Plain English) */}
          <div
            style={{
              background: "rgba(242, 240, 234, 0.96)",
              boxShadow:
                "0 20px 44px -26px rgba(27,35,33,0.2), inset 0 1px 0 rgba(255,255,255,0.65)",
            }}
            className="rounded-3xl border border-[#1B2321]/12 p-4 space-y-3"
          >
            <div>
              <h2 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#3B6E82]">
                Is This a Real Crash?
              </h2>
              <p className="mt-0.5 text-[11px] text-[#4A5854]">
                Checks impact force + crash sound to block potholes &amp; speed
                bumps.
              </p>
            </div>

            {lastTelemetry?.pothole_rejected && (
              <div className="rounded-2xl border border-[#447A68]/45 bg-[#447A68]/12 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#2F6150]">
                  <CheckCircle className="h-4 w-4" weight="fill" />
                  <span>POTHOLE IGNORED (NO FALSE ALARM)</span>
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
                      CONFIDENCE
                    </div>
                    <div className="text-base font-extrabold text-[#C96452]">
                      {(selectedSummary.crash_probability * 100).toFixed(0)}%
                    </div>
                  </div>
                  <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/75 p-2.5">
                    <div className="text-[9px] font-semibold text-[#4A5854]">
                      IMPACT FORCE
                    </div>
                    <div className="text-base font-extrabold text-[#3B6E82]">
                      {(selectedSummary.imu_score * 100).toFixed(0)}%
                    </div>
                  </div>
                  <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/75 p-2.5">
                    <div className="text-[9px] font-semibold text-[#4A5854]">
                      CRASH SOUND
                    </div>
                    <div className="text-base font-extrabold text-[#447A68]">
                      {(selectedSummary.audio_score * 100).toFixed(0)}%
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/60 p-3 text-[11px] space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#4A5854]">Pothole Check</span>
                    <span className="font-mono font-bold text-[#447A68]">
                      {selectedSummary.pothole_rejected
                        ? "Ignored (Pothole)"
                        : "Real Crash"}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-[#4A5854] shrink-0">
                      Victim Status
                    </span>
                    <span className="font-semibold text-right text-[#1B2321]">
                      {formatTriageSummary({
                        triageState: selectedSummary.triage_state,
                        avpu: selectedSummary.avpu,
                        airwayOk: selectedSummary.airway_ok,
                        heavyBleeding: selectedSummary.heavy_bleeding,
                        helmetOn: selectedSummary.helmet_on,
                      })}
                    </span>
                  </div>
                  {selectedSummary.failure_flags.length > 0 && (
                    <div className="pt-1 text-[#8A5D20] font-mono font-semibold">
                      Conditions: {selectedSummary.failure_flags.join(", ")}
                    </div>
                  )}

                  {/* v3 Medical Flags, Multi-Victim & ICE Contact Alerts */}
                  <div className="border-t border-[#1B2321]/10 pt-2 space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-[#4A5854]">Victims / Vehicle</span>
                      <span className="font-mono font-bold text-[#1B2321]">
                        {selectedSummary.victim_count}{" "}
                        {selectedSummary.victim_count >= 2 ? "(2nd 108 Recommended)" : "Victim"} ·{" "}
                        {formatVehicleType(selectedSummary.vehicle_type)}
                      </span>
                    </div>
                    {(selectedSummary.blood_group !== "UNKNOWN" ||
                      selectedSummary.pre_op_red_flags.length > 0) && (
                      <div className="rounded-xl border border-[#C96452]/40 bg-[#C96452]/12 px-2.5 py-1.5 text-[10px] font-bold text-[#A94938]">
                        Blood Bank / Pre-Op Required: {selectedSummary.blood_group}
                        {selectedSummary.pre_op_red_flags.length > 0
                          ? ` · ${selectedSummary.pre_op_red_flags.map(formatRedFlag).join(", ")}`
                          : ""}
                      </div>
                    )}
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[#4A5854] shrink-0">
                        Emergency Contacts
                      </span>
                      <span className="font-mono font-bold text-right text-[#2B586B]">
                        {selectedSummary.contact_alerts_sent.length > 0
                          ? `${selectedSummary.contact_alerts_sent.length} Alerted (${selectedSummary.contact_alerts_sent.map((c) => c.contact_name).join(", ")})`
                          : "None listed"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#4A5854]">
                Select a crash alert above to inspect sensor proof.
              </p>
            )}
          </div>

          {/* Live System Feed */}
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
              <span>Live System Updates</span>
            </div>
            {wsLog.length === 0 ? (
              <p className="font-mono text-[11px] text-[#4A5854]">
                Listening for crash alerts, ER bed changes, and 108 moves...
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

        {/* CENTER PANE: Interactive Leaflet Corridor + Green Wave Panel + 3D Flip Card */}
        <section className="lg:col-span-5 flex flex-col gap-4">
          <div className="flex-1 min-h-[410px]">
            <CorridorMap
              hospitals={hospitals}
              ambulances={ambulances}
              selectedIncident={selectedSummary}
              activeAmbulance={activeAmb}
              onAdvanceAmbulance={handleAdvanceAmbulance}
              busy={busy}
              greenCorridor={isCrew && showGreenWave ? greenCorridor : null}
            />
          </div>

          {/* Crew-Only Predictive Green Corridor Signal Preemption Panel */}
          {isCrew && selectedSummary && greenCorridor && (
            <div
              style={{
                background: "rgba(242, 240, 234, 0.96)",
                boxShadow:
                  "0 20px 44px -26px rgba(27,35,33,0.2), inset 0 1px 0 rgba(255,255,255,0.65)",
              }}
              className="rounded-3xl border border-[#159966]/35 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#159966] text-[#F2F0EA]">
                    <TrafficSignal className="h-4 w-4" weight="fill" />
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#0F6E4A]">
                        Green Corridor · Signal Preemption
                      </h2>
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-extrabold ${
                          greenCorridor.wave_active
                            ? "bg-[#159966]/16 text-[#0F6E4A] border border-[#159966]/35"
                            : "bg-[#D5DDD9] text-[#4A5854] border border-[#1B2321]/14"
                        }`}
                      >
                        {greenCorridor.wave_active ? "WAVE ACTIVE" : "STANDBY"}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#4A5854]">
                      {greenCorridor.control_desk}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowGreenWave((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-full border border-[#1B2321]/16 bg-[#D5DDD9]/70 hover:bg-[#D5DDD9] px-2.5 py-1 font-mono text-[10px] font-bold text-[#1B2321] cursor-pointer"
                  >
                    {showGreenWave ? (
                      <Eye className="h-3.5 w-3.5 text-[#0F6E4A]" weight="bold" />
                    ) : (
                      <EyeSlash className="h-3.5 w-3.5 text-[#4A5854]" weight="bold" />
                    )}
                    <span>{showGreenWave ? "Overlay On" : "Overlay Off"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleToggleGreenWave(!greenCorridor.manual_override)
                    }
                    disabled={busy !== null}
                    className={`rounded-full px-3 py-1 font-mono text-[10px] font-extrabold cursor-pointer transition-colors disabled:opacity-55 ${
                      greenCorridor.manual_override
                        ? "border border-[#B8843E]/45 bg-[#B8843E]/16 text-[#8A5D20] hover:bg-[#B8843E]/26"
                        : "bg-[#159966] hover:bg-[#117e54] text-[#F2F0EA]"
                    }`}
                  >
                    {busy === "green-wave"
                      ? "Updating..."
                      : greenCorridor.manual_override
                        ? "Release Manual Lock"
                        : "Lock Green Wave"}
                  </button>
                </div>
              </div>

              {waveToast && (
                <div className="rounded-2xl border border-[#159966]/45 bg-[#159966]/12 px-3 py-2 text-[11px] font-bold text-[#0F6E4A] flex items-center gap-1.5">
                  <CheckCircle className="h-4 w-4 shrink-0" weight="fill" />
                  <span>{waveToast}</span>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/75 p-2.5">
                  <div className="text-[9px] font-semibold text-[#4A5854]">
                    SIGNALS LOCKED
                  </div>
                  <div className="text-base font-extrabold text-[#0F6E4A]">
                    {greenCorridor.green_locked_count} / {greenCorridor.total_signals}
                  </div>
                </div>
                <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/75 p-2.5">
                  <div className="text-[9px] font-semibold text-[#4A5854]">
                    NEXT JUNCTION
                  </div>
                  <div className="text-xs font-extrabold text-[#1B2321] truncate">
                    {greenCorridor.next_signal_name || "Route Cleared"}
                  </div>
                  <div className="text-[10px] font-bold text-[#3B6E82]">
                    {greenCorridor.next_signal_eta_sec != null
                      ? `ETA ${greenCorridor.next_signal_eta_sec}s`
                      : "All passed"}
                  </div>
                </div>
                <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/75 p-2.5">
                  <div className="text-[9px] font-semibold text-[#4A5854]">
                    EST. TIME SAVED
                  </div>
                  <div className="text-base font-extrabold text-[#3B6E82]">
                    ~{greenCorridor.estimated_time_saved_sec}s
                  </div>
                </div>
              </div>

              <div className="flex gap-2 overflow-x-auto pb-1">
                {greenCorridor.signals.map((sig) => {
                  const style =
                    sig.state === "GREEN_LOCKED"
                      ? "border-[#159966] bg-[#159966]/14 text-[#0F6E4A]"
                      : sig.state === "HOLD_QUEUE"
                        ? "border-[#B8843E]/60 bg-[#B8843E]/12 text-[#8A5D20]"
                        : sig.state === "CLEARED"
                          ? "border-[#1B2321]/15 bg-[#D5DDD9]/50 text-[#5F706B] line-through"
                          : "border-[#3B6E82]/30 bg-[#F2F0EA] text-[#2B586B]";
                  return (
                    <div
                      key={sig.id}
                      className={`shrink-0 rounded-2xl border px-3 py-2 min-w-[148px] ${style}`}
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-[9px] font-extrabold">
                        <span>#{sig.order} · {sig.state.replace("_", " ")}</span>
                        <span>{sig.state === "CLEARED" ? "0m" : `${sig.distance_from_ambulance_km.toFixed(1)}km`}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] font-bold text-[#1B2321] truncate">
                        {sig.name}
                      </div>
                      <div className="font-mono text-[9px] opacity-85">
                        {sig.preemption_window}
                      </div>
                    </div>
                  );
                })}
              </div>

              <p className="text-[10px] font-mono text-[#4A5854]">
                {greenCorridor.integration_note}
              </p>
            </div>
          )}

          {/* Interactive 3D Flip Comparison Card */}
          {selectedSummary && (
            <div className="space-y-2.5" style={{ perspective: "1200px" }}>
              <div className="flex items-center justify-between px-1">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#3B6E82]">
                  Why We Skipped the Closest Clinic (Click card to flip)
                </span>
                <button
                  type="button"
                  onClick={() => setFlipTrapCard((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#1B2321]/14 bg-[#F2F0EA]/96 hover:bg-[#F2F0EA] px-3 py-1 font-mono text-[10px] font-bold text-[#1B2321] cursor-pointer shadow-sm"
                >
                  <ArrowsClockwise className="h-3 w-3" weight="bold" />
                  <span>
                    {flipTrapCard ? "Show Skipped Clinic" : "Show Best Hospital"}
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
                    background: "rgba(242, 240, 234, 0.96)",
                    backfaceVisibility: "hidden",
                    WebkitBackfaceVisibility: "hidden",
                    boxShadow: "0 18px 36px -24px rgba(27,35,33,0.28)",
                  }}
                  className="absolute inset-0 rounded-3xl border-2 border-[#B8843E]/65 p-4 flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-[#B8843E]/16 border border-[#B8843E]/35 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#8A5D20]">
                      CLOSEST CLINIC · MISSING TRAUMA GEAR
                    </span>
                    <span className="font-mono text-sm font-extrabold tabular-nums text-[#8A5D20]">
                      {selectedSummary.nearest_eta_minutes != null
                        ? `${selectedSummary.nearest_eta_minutes.toFixed(1)} min`
                        : "—"}
                    </span>
                  </div>
                  <div>
                    <div className="text-base font-extrabold text-[#1B2321]">
                      {selectedSummary.nearest_hospital_name ||
                        "Small Local Clinic"}
                    </div>
                    <p className="mt-1 text-xs text-[#4A5854] line-clamp-2">
                      {selectedSummary.referral_trap_reason ||
                        "No CT scanner, blood bank, or ICU — patient would have to be transferred again."}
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
                      BEST TRAUMA HOSPITAL · RECOMMENDED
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
                        ? "Direct single-trip routing to verified CT + Blood + ICU + Operating Room."
                        : "Verified trauma equipment and ICU beds confirmed ready."}
                    </p>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </section>

        {/* RIGHT PANE: Ambulance Tracking + Nearby Hospitals Ready or Not */}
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
                Ambulance Tracking &amp; Progress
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
                      AMBULANCE TYPE
                    </div>
                    <div className="font-extrabold text-[#1B2321]">
                      {activeAmb.vehicle_type}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/75 p-2.5">
                    <div className="text-[9px] font-semibold text-[#4A5854]">
                      ARRIVAL TIME
                    </div>
                    <div className="font-extrabold text-[#3B6E82]">
                      {activeAmb.eta_minutes != null
                        ? `${activeAmb.eta_minutes.toFixed(1)} min`
                        : "—"}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/75 p-2.5">
                    <div className="text-[9px] font-semibold text-[#4A5854]">
                      TRIP PROGRESS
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
                Click{" "}
                <strong className="text-[#1B2321]">Assign / Re-route 108</strong>{" "}
                or{" "}
                <strong className="text-[#2B586B]">
                  Move Ambulance Closer (+20%)
                </strong>{" "}
                to send a 108 unit to this alert.
              </p>
            )}

            {isCrew ? (
              <div className="space-y-2.5">
                <div className="grid sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleDispatchReeval}
                    disabled={!selectedSummary || busy !== null}
                    className="rounded-full bg-[#1B2321] hover:bg-[#2c3835] px-3.5 py-2 text-xs font-bold text-[#F2F0EA] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <Sparkle className="h-3.5 w-3.5" weight="fill" />
                    <span>
                      {busy === "dispatch" ? "Matching..." : "Assign / Re-route 108"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleAdvanceAmbulance}
                    disabled={!selectedSummary || busy !== null}
                    className="rounded-full border border-[#3B6E82]/45 bg-[#3B6E82]/14 hover:bg-[#3B6E82]/22 px-3.5 py-2 text-xs font-bold text-[#2B586B] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <NavigationArrow className="h-3.5 w-3.5" weight="bold" />
                    <span>
                      {busy === "step"
                        ? "Moving..."
                        : "Move Ambulance Closer (+20%)"}
                    </span>
                  </button>
                </div>

                {selectedSummary && (
                  <div className="space-y-2 pt-1 border-t border-[#1B2321]/10">
                    <IncidentLifecycleStrip
                      lifecycle={lifecycle}
                      incidentId={selectedSummary.id}
                      compact
                    />
                    {lifecycleToast && (
                      <div className="rounded-xl border border-[#447A68]/45 bg-[#447A68]/12 px-3 py-1.5 text-[11px] font-bold text-[#2F6150]">
                        {lifecycleToast}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { stage: "ACKNOWLEDGED", label: "Acknowledge", note: "108 crew acknowledged assignment" },
                          { stage: "EN_ROUTE_TO_HOSPITAL", label: "En Route to ER", note: "Patient loaded, transporting to trauma ER" },
                          { stage: "ARRIVED", label: "Arrived at ER", note: "108 arrived at receiving trauma bay" },
                          { stage: "HANDOVER", label: "Handover", note: "MIST handover completed with ER nurse" },
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.stage}
                          type="button"
                          disabled={busy !== null}
                          onClick={() => void handleCrewStage(item.stage, item.note)}
                          className="rounded-full border border-[#1B2321]/14 bg-[#F2F0EA] hover:bg-white px-2.5 py-1 font-mono text-[10px] font-bold text-[#1B2321] cursor-pointer disabled:opacity-50"
                        >
                          {busy === `stage-${item.stage}` ? "Saving..." : item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-[#3B6E82]/28 bg-[#D5DDD9]/70 px-3.5 py-2.5 flex items-center justify-between gap-2 text-[11px] text-[#3C4B47]">
                <span>Read-only public tracking mode. Dispatch controls require 108 Crew sign-in.</span>
                <Link
                  href="/login"
                  className="shrink-0 rounded-full bg-[#1B2321] px-3 py-1 font-bold text-[#F2F0EA] hover:bg-[#2c3835]"
                >
                  Sign In
                </Link>
              </div>
            )}
          </div>

          {/* Nearby Hospitals — Ready or Not */}
          <div
            style={{
              background: "rgba(242, 240, 234, 0.96)",
              boxShadow:
                "0 20px 44px -26px rgba(27,35,33,0.2), inset 0 1px 0 rgba(255,255,255,0.65)",
            }}
            className="rounded-3xl border border-[#1B2321]/12 p-4 flex-1 flex flex-col gap-3"
          >
            <div>
              <div className="flex items-center justify-between">
                <h2 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#3B6E82]">
                  Nearby Hospitals — Ready or Not
                </h2>
                <span className="font-mono text-[10px] font-semibold text-[#4A5854]">
                  RANKED BY READINESS
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-[#4A5854]">
                Checks real-time CT, Blood Bank, Brain Care, ICU beds &amp; OT.
              </p>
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
                                SELECTED
                              </span>
                            )}
                            {cand.is_referral_trap && !isMatched && (
                              <span className="rounded-full bg-[#B8843E]/18 border border-[#B8843E]/35 px-2 py-0.5 font-mono text-[9px] font-bold text-[#8A5D20]">
                                MISSING GEAR
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[10px] text-[#4A5854] tabular-nums">
                            {cand.distance_km.toFixed(1)} km away ·{" "}
                            {cand.eta_minutes.toFixed(1)} min drive · Level{" "}
                            {h.trauma_level || "PHC"}
                          </div>
                        </div>
                        <div className="text-right font-mono">
                          <div className="text-sm font-extrabold tabular-nums text-[#3B6E82]">
                            {cand.suitability_score.toFixed(0)}
                          </div>
                          <div className="text-[9px] font-semibold text-[#4A5854]">
                            FIT SCORE
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1 font-mono text-[10px]">
                        {[
                          { label: "CT Scan", ok: h.has_ct },
                          { label: "Blood Bank", ok: h.has_blood_bank },
                          { label: "Brain/Neuro", ok: h.has_neuro },
                          {
                            label: `ICU:${h.icu_beds_free}`,
                            ok: h.icu_beds_free > 0,
                          },
                          { label: "OT Ready", ok: h.ot_ready },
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
                Hospital readiness scores load automatically when a crash alert
                is selected.
              </div>
            )}

            <div className="mt-auto border-t border-[#1B2321]/10 pt-2.5 flex items-center justify-between text-[11px] text-[#4A5854]">
              <span className="flex items-center gap-1.5 font-medium">
                <Ambulance className="h-3.5 w-3.5 text-[#3B6E82]" weight="bold" />
                <span>
                  {ambulances.filter((a) => a.status === "AVAILABLE").length}{" "}
                  ready ·{" "}
                  {ambulances.filter((a) => a.status !== "AVAILABLE").length} on
                  route
                </span>
              </span>
              {hasRole("hospital_er", "admin") ? (
                <Link
                  href="/hospital"
                  className="inline-flex items-center gap-1 font-bold text-[#2F6150] hover:underline"
                >
                  <span>Hospital Equipment Bay</span>
                  <ArrowUpRight className="h-3.5 w-3.5" weight="bold" />
                </Link>
              ) : (
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1 font-bold text-[#3B6E82] hover:underline"
                >
                  <span>ER Staff Portal</span>
                  <ArrowUpRight className="h-3.5 w-3.5" weight="bold" />
                </Link>
              )}
            </div>
          </div>
        </section>
      </main>
      </>
      )}
    </div>
  );
}
