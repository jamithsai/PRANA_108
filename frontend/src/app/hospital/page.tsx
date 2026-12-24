"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Ambulance,
  ArrowsClockwise,
  Check,
  ClipboardText,
  Clock,
  Copy,
  DownloadSimple,
  FileCode,
  FileText,
  Hospital,
  MapPin,
  PhoneCall,
  Pulse,
  ShieldCheck,
  ShieldWarning,
  Siren,
  WarningOctagon,
  XCircle,
} from "@phosphor-icons/react";
import { RoleGate } from "@/components/auth/RoleGate";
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
import { usePranaWebSocket } from "@/lib/ws";
import type {
  DispatchAssignmentOut,
  HospitalOut,
  HospitalReadinessUpdate,
  IncidentDetailOut,
  IncidentLifecycleOut,
  IncidentOut,
  LifecycleStageTarget,
} from "@/lib/types";

function LiveEtaClock({ etaMinutes }: { etaMinutes: number | null }) {
  const [clockState, setClockState] = useState<{
    startMs: number;
    currentMs: number;
  } | null>(null);

  useEffect(() => {
    const startMs = Date.now();
    const first = setTimeout(() => {
      setClockState({ startMs, currentMs: Date.now() });
    }, 0);
    const timer = setInterval(() => {
      setClockState((prev) => ({
        startMs: prev?.startMs ?? startMs,
        currentMs: Date.now(),
      }));
    }, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [etaMinutes]);

  if (etaMinutes == null) {
    return (
      <div className="rounded-2xl border border-[#3B6E82]/35 bg-[#D5DDD9] px-3.5 py-2 text-right">
        <div className="flex items-center justify-end gap-1 font-mono text-[10px] font-bold text-[#3B6E82]">
          <Clock className="h-3 w-3" weight="bold" />
          <span>LIVE ETA</span>
        </div>
        <div className="font-mono text-xl font-extrabold tabular-nums text-[#1B2321]">
          —
        </div>
      </div>
    );
  }

  const elapsedSec = clockState
    ? Math.max(0, Math.floor((clockState.currentMs - clockState.startMs) / 1000))
    : 0;
  const totalSec = Math.max(0, Math.round(etaMinutes * 60) - elapsedSec);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const countdownText = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  const arrivalTimeText = clockState
    ? new Date(
        clockState.startMs + Math.round(etaMinutes * 60_000)
      ).toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : `~${etaMinutes.toFixed(0)}m`;

  return (
    <div className="rounded-2xl border border-[#3B6E82]/35 bg-[#D5DDD9] px-3.5 py-2 text-right">
      <div className="flex items-center justify-end gap-1 font-mono text-[10px] font-bold text-[#3B6E82]">
        <Clock className="h-3 w-3" weight="bold" />
        <span>ARRIVING ~{arrivalTimeText}</span>
      </div>
      <div className="font-mono text-xl font-extrabold tabular-nums text-[#1B2321]">
        {countdownText}
      </div>
    </div>
  );
}

export default function HospitalPage() {
  const { user } = useAuth();
  const { corridor, setCorridor } = useCorridor();
  const [hospitals, setHospitals] = useState<HospitalOut[]>([]);
  const [selectedHospitalId, setSelectedHospitalId] = useState<string>("");

  useEffect(() => {
    if (user?.role === "hospital_er" && user.hospital_id) {
      const hospId = user.hospital_id;
      queueMicrotask(() => {
        setSelectedHospitalId(hospId);
        setCorridor(hospId.endsWith("-hyd") ? "hyderabad-nh65" : "odisha-nh16");
      });
    }
  }, [user, setCorridor]);
  const [incidents, setIncidents] = useState<IncidentOut[]>([]);
  const [inboundDetails, setInboundDetails] = useState<
    Record<string, IncidentDetailOut>
  >({});
  const [lifecycles, setLifecycles] = useState<
    Record<string, IncidentLifecycleOut>
  >({});
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [lifecycleBusyId, setLifecycleBusyId] = useState<string | null>(null);
  const [incidentScope, setIncidentScope] = useState<"inbound" | "all">(
    "inbound"
  );
  const [rerouteAlerts, setRerouteAlerts] = useState<DispatchAssignmentOut[]>(
    []
  );
  const [busyField, setBusyField] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedEdarId, setCopiedEdarId] = useState<string | null>(null);
  const [fhirBusyId, setFhirBusyId] = useState<string | null>(null);
  const [fhirModal, setFhirModal] = useState<{
    incidentId: string;
    hospitalName: string;
    bundle: Record<string, unknown>;
    jsonText: string;
    copied: boolean;
  } | null>(null);

  useEffect(() => {
    if (!fhirModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFhirModal(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fhirModal]);

  const corridorLabel =
    corridor === "hyderabad-nh65" ? "NH-65 / ORR" : "NH-16";
  const stateSchemeLabel =
    corridor === "hyderabad-nh65" ? "Aarogyasri (TS)" : "GJAY Odisha";
  const isErStaff = Boolean(user && (user.role === "hospital_er" || user.role === "admin"));

  const loadData = useCallback(async () => {
    if (!isErStaff) return;
    try {
      const [hospList, incList] = await Promise.all([
        pranaApi.listHospitals(corridor),
        pranaApi.listIncidents(false, corridor),
      ]);
      const activeList = incList.filter((i) => i.status !== "CANCELLED");
      setHospitals(hospList);
      setIncidents(activeList);
      setErrorMsg(null);

      setSelectedHospitalId((prev) => {
        if (prev && hospList.some((h) => h.id === prev)) return prev;
        const activeTarget = activeList.find((i) => i.matched_hospital_id)
          ?.matched_hospital_id;
        if (activeTarget && hospList.some((h) => h.id === activeTarget)) {
          return activeTarget;
        }
        return (
          hospList.find((h) => h.trauma_level === 1)?.id ||
          hospList[0]?.id ||
          ""
        );
      });

      const details = await Promise.all(
        activeList.map((i) =>
          pranaApi.getIncidentDetail(i.id).catch(() => null)
        )
      );
      const map: Record<string, IncidentDetailOut> = {};
      details.forEach((d) => {
        if (d) map[d.id] = d;
      });
      setInboundDetails(map);

      const lcTargets = activeList.filter(
        (i) => user?.role === "admin" || i.matched_hospital_id === user?.hospital_id
      );
      const lcResults = await Promise.all(
        lcTargets.map((i) =>
          pranaApi.getIncidentLifecycle(i.id).catch(() => null)
        )
      );
      const lcMap: Record<string, IncidentLifecycleOut> = {};
      lcResults.forEach((lc) => {
        if (lc) lcMap[lc.incident_id] = lc;
      });
      setLifecycles(lcMap);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Unable to reach the emergency dispatch service."
      );
    }
  }, [corridor, isErStaff, user?.role, user?.hospital_id]);

  useEffect(() => {
    if (!isErStaff) {
      return;
    }
    let cancelled = false;
    const init = async () => {
      try {
        const [hospList, incList] = await Promise.all([
          pranaApi.listHospitals(corridor),
          pranaApi.listIncidents(false, corridor),
        ]);
        if (cancelled) return;
        const activeList = incList.filter((i) => i.status !== "CANCELLED");
        setHospitals(hospList);
        setIncidents(activeList);
        setErrorMsg(null);
        setSelectedHospitalId((prev) => {
          if (prev && hospList.some((h) => h.id === prev)) return prev;
          const activeTarget = activeList.find((i) => i.matched_hospital_id)
            ?.matched_hospital_id;
          if (activeTarget && hospList.some((h) => h.id === activeTarget)) {
            return activeTarget;
          }
          return (
            hospList.find((h) => h.trauma_level === 1)?.id ||
            hospList[0]?.id ||
            ""
          );
        });

        const details = await Promise.all(
          activeList.map((i) =>
            pranaApi.getIncidentDetail(i.id).catch(() => null)
          )
        );
        if (cancelled) return;
        const map: Record<string, IncidentDetailOut> = {};
        details.forEach((d) => {
          if (d) map[d.id] = d;
        });
        setInboundDetails(map);

        const lcTargets = activeList.filter(
          (i) => user?.role === "admin" || i.matched_hospital_id === user?.hospital_id
        );
        const lcResults = await Promise.all(
          lcTargets.map((i) =>
            pranaApi.getIncidentLifecycle(i.id).catch(() => null)
          )
        );
        if (cancelled) return;
        const lcMap: Record<string, IncidentLifecycleOut> = {};
        lcResults.forEach((lc) => {
          if (lc) lcMap[lc.incident_id] = lc;
        });
        setLifecycles(lcMap);
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Unable to reach the emergency dispatch service."
          );
        }
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [corridor, isErStaff, user?.role, user?.hospital_id]);

  const { status: wsStatus } = usePranaWebSocket(
    useCallback(() => {
      if (isErStaff) void loadData();
    }, [isErStaff, loadData]),
    isErStaff
  );

  const selectedHospital =
    hospitals.find((h) => h.id === selectedHospitalId) || null;

  const patchReadiness = async (
    fieldKey: string,
    patch: HospitalReadinessUpdate
  ) => {
    if (!selectedHospital) return;
    setBusyField(fieldKey);
    setErrorMsg(null);
    try {
      const res = await pranaApi.updateHospitalReadiness(
        selectedHospital.id,
        patch
      );
      setHospitals((prev) =>
        prev.map((h) => (h.id === res.hospital.id ? res.hospital : h))
      );
      if (res.rerouted_dispatches.length > 0) {
        setRerouteAlerts(res.rerouted_dispatches);
      }
      await loadData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to update ER readiness"
      );
    } finally {
      setBusyField(null);
    }
  };

  const inboundHere = incidents.filter(
    (i) => i.matched_hospital_id === selectedHospital?.id
  );
  const displayIncidents =
    incidentScope === "all"
      ? incidents
      : inboundHere.length > 0
        ? inboundHere
        : incidents;

  const handleHospitalDecision = async (
    inc: IncidentOut,
    decision: "ACCEPT" | "DECLINE"
  ) => {
    const reason =
      decision === "DECLINE"
        ? "Trauma bay temporarily full — auto-reroute requested"
        : "Trauma bay & CT/OT team prepped for arrival";
    setLifecycleBusyId(`${inc.id}-${decision}`);
    setErrorMsg(null);
    setActionToast(null);
    try {
      const updated = await pranaApi.submitHospitalResponse(inc.id, {
        decision,
        reason,
      });
      setLifecycles((prev) => ({ ...prev, [inc.id]: updated }));
      setActionToast(
        decision === "ACCEPT"
          ? `Confirmed! Trauma bay ACCEPTED for ${inc.id}. 108 crew and command notified.`
          : `Declined ${inc.matched_hospital_name || "facility"} for ${inc.id} — auto-rerouted to ${updated.matched_hospital_name || "next-best ready hospital"}.`
      );
      await loadData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : `Failed to ${decision.toLowerCase()} incident.`
      );
    } finally {
      setLifecycleBusyId(null);
    }
  };

  const handleHospitalStage = async (
    inc: IncidentOut,
    stage: LifecycleStageTarget,
    note: string
  ) => {
    setLifecycleBusyId(`${inc.id}-${stage}`);
    setErrorMsg(null);
    setActionToast(null);
    try {
      const updated = await pranaApi.advanceLifecycleStage(inc.id, { stage, note });
      setLifecycles((prev) => ({ ...prev, [inc.id]: updated }));
      setActionToast(
        `Incident ${inc.id} updated to ${stage.replaceAll("_", " ")}.`
      );
      await loadData();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to update incident lifecycle stage."
      );
    } finally {
      setLifecycleBusyId(null);
    }
  };

  const copyEdarStub = async (detail: IncidentDetailOut) => {
    const stub = detail.triage_guidance?.edar_stub;
    if (!stub) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(stub, null, 2));
      setCopiedEdarId(detail.id);
      setTimeout(() => setCopiedEdarId(null), 2000);
    } catch {
      // ignore
    }
  };

  const handleExportFhir = async (inc: IncidentOut) => {
    setFhirBusyId(inc.id);
    setErrorMsg(null);
    try {
      const bundle = await pranaApi.getIncidentFhirBundle(inc.id);
      setFhirModal({
        incidentId: inc.id,
        hospitalName: inc.matched_hospital_name || selectedHospital?.name || "Trauma ER",
        bundle,
        jsonText: JSON.stringify(bundle, null, 2),
        copied: false,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to export FHIR R4 bundle."
      );
    } finally {
      setFhirBusyId(null);
    }
  };

  const handleCopyFhir = async () => {
    if (!fhirModal) return;
    try {
      await navigator.clipboard.writeText(fhirModal.jsonText);
      setFhirModal((prev) => (prev ? { ...prev, copied: true } : null));
      setTimeout(() => {
        setFhirModal((prev) => (prev ? { ...prev, copied: false } : null));
      }, 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadFhir = () => {
    if (!fhirModal) return;
    const blob = new Blob([fhirModal.jsonText], {
      type: "application/fhir+json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `prana108-fhir-${fhirModal.incidentId}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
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

      <main className="relative z-10 mx-auto w-full max-w-[1520px] flex-1 px-4 py-4 sm:px-6 space-y-6">
        <RoleGate
          allowedRoles={["hospital_er", "admin"]}
          title="Hospital Trauma ER Login Required"
          description="Live hospital readiness toggles (CT, Blood Bank, OT, ICU) and incoming patient MIST trauma pre-alerts are restricted to authorized hospital management staff."
        >
        {/* Header + Facility Selector */}
        <section
          style={{
            background: "rgba(242, 240, 234, 0.96)",
            boxShadow:
              "0 22px 46px -26px rgba(27,35,33,0.22), inset 0 1px 0 rgba(255,255,255,0.7)",
          }}
          className="rounded-3xl border border-[#1B2321]/12 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs font-bold text-[#447A68]">
              <Hospital className="h-4 w-4" weight="duotone" />
              <span>HOSPITAL EQUIPMENT &amp; INCOMING PATIENTS</span>
              <span className="rounded-full border border-[#B8843E]/40 bg-[#B8843E]/12 px-2 py-0.5 text-[10px] font-extrabold text-[#8A5D20]">
                DEMO / SIMULATED CAPACITY
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1B2321]">
              Live Hospital Readiness &amp; Incoming Trauma Alerts
            </h1>
            <p className="text-xs sm:text-sm text-[#4A5854]">
              Turn equipment on or off to reflect real ER capacity. Turning off
              CT, Blood Bank, OT, or setting ICU beds to 0 automatically sends
              108 ambulances to another ready hospital on{" "}
              <Link
                href="/dispatch"
                className="font-bold text-[#3B6E82] underline"
              >
                108 Dispatch
              </Link>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#4A5854]">
                Select {corridorLabel} Facility Bay
              </span>
              <select
                value={selectedHospitalId}
                disabled={user?.role === "hospital_er" && Boolean(user.hospital_id)}
                onChange={(e) => setSelectedHospitalId(e.target.value)}
                className="rounded-2xl border border-[#1B2321]/15 bg-[#D5DDD9] px-3.5 py-2.5 text-sm font-bold text-[#1B2321] focus:border-[#3B6E82] focus:outline-none disabled:opacity-80"
              >
                {hospitals.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name} (L{h.trauma_level || "PHC"} · ICU:{h.icu_beds_free})
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={loadData}
              className="rounded-full border border-[#1B2321]/15 bg-[#D5DDD9] hover:bg-[#c8d3ce] px-3.5 py-2.5 text-xs font-bold text-[#1B2321] flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <ArrowsClockwise className="h-3.5 w-3.5" weight="bold" />
              <span>Sync</span>
            </button>
          </div>
        </section>

        {/* Live Re-Route Notification Banner */}
        {rerouteAlerts.length > 0 && (
          <section className="rounded-3xl border-2 border-[#B8843E] bg-[#F2F0EA] p-4 space-y-2 shadow-md">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#8A5D20]">
                <WarningOctagon className="h-5 w-5" weight="fill" />
                <span>
                  LIVE 108 RE-ROUTING TRIGGERED ({rerouteAlerts.length} DISPATCH
                  {rerouteAlerts.length > 1 ? "ES" : ""})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setRerouteAlerts([])}
                className="text-xs font-bold text-[#4A5854] hover:text-[#1B2321] cursor-pointer"
              >
                Dismiss
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {rerouteAlerts.map((r) => (
                <div
                  key={r.incident_id}
                  className="rounded-2xl border border-[#B8843E]/40 bg-[#D5DDD9] p-3 text-xs"
                >
                  <div className="font-mono text-[#2B586B]">
                    Incident {r.incident_id} → Re-routed to{" "}
                    <strong className="text-[#2F6150]">
                      {r.matched_hospital.name}
                    </strong>
                  </div>
                  <div className="mt-1 text-[#4A5854]">
                    New ETA: {r.recommended_eta_minutes.toFixed(1)} min ·
                    Ambulance: {r.ambulance?.callsign || "Assigned"}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {errorMsg && (
          <div className="rounded-2xl border border-[#B8843E]/50 bg-[#F2F0EA] px-4 py-2.5 text-xs font-semibold text-[#8A5D20]">
            {errorMsg}
          </div>
        )}

        {/* Main 2-Column ER Ops Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Crisp Static Capability Toggles (Zero Hover Tilt Jitter) */}
          <section className="lg:col-span-4 lg:sticky lg:top-24">
            <div
              style={{
                background: "rgba(242, 240, 234, 0.96)",
                boxShadow:
                  "0 22px 46px -26px rgba(27,35,33,0.22), inset 0 1px 0 rgba(255,255,255,0.7)",
              }}
              className="rounded-3xl border border-[#1B2321]/12 p-5"
            >
              {selectedHospital ? (
                <div className="space-y-5">
                  <div className="flex items-start justify-between gap-3 border-b border-[#1B2321]/10 pb-4">
                    <div>
                      <div className="font-mono text-[11px] font-bold text-[#3B6E82]">
                        {selectedHospital.facility_type} ·{" "}
                        {selectedHospital.corridor_zone}
                      </div>
                      <h2 className="mt-1 text-lg font-extrabold text-[#1B2321]">
                        {selectedHospital.name}
                      </h2>
                      <p className="text-xs text-[#4A5854]">
                        {selectedHospital.address}
                      </p>
                    </div>
                    <span className="rounded-full border border-[#1B2321]/14 bg-[#D5DDD9] px-3 py-1 font-mono text-xs font-bold text-[#1B2321] shrink-0">
                      LEVEL {selectedHospital.trauma_level || "PHC"}
                    </span>
                  </div>

                  {/* 4 Critical Boolean Capability Toggles */}
                  <div className="grid grid-cols-2 gap-3">
                    {(
                      [
                        {
                          key: "has_ct",
                          label: "CT Scanner",
                          val: selectedHospital.has_ct,
                        },
                        {
                          key: "has_blood_bank",
                          label: "Blood Bank",
                          val: selectedHospital.has_blood_bank,
                        },
                        {
                          key: "has_neuro",
                          label: "Neuro Trauma",
                          val: selectedHospital.has_neuro,
                        },
                        {
                          key: "ot_ready",
                          label: "Trauma OT Ready",
                          val: selectedHospital.ot_ready,
                        },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        disabled={busyField !== null}
                        onClick={() =>
                          patchReadiness(item.key, { [item.key]: !item.val })
                        }
                        className={`rounded-2xl border-2 p-4 text-left transition-colors active:scale-[0.98] cursor-pointer disabled:opacity-60 ${
                          item.val
                            ? "border-[#447A68]/55 bg-[#447A68]/12 hover:bg-[#447A68]/18"
                            : "border-[#C96452]/60 bg-[#C96452]/12 hover:bg-[#C96452]/18"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-[#1B2321]">
                            {item.label}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-extrabold ${
                              item.val
                                ? "bg-[#447A68] text-[#F2F0EA]"
                                : "bg-[#C96452] text-[#F2F0EA]"
                            }`}
                          >
                            {item.val ? "ONLINE" : "DOWN"}
                          </span>
                        </div>
                        <div className="mt-2 text-[11px] font-medium text-[#4A5854]">
                          Click to toggle {item.val ? "OFF" : "ON"}
                        </div>
                      </button>
                    ))}
                  </div>

                  {/* ICU Beds Control */}
                  <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/80 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-extrabold text-[#1B2321]">
                          Trauma ICU Beds Available
                        </div>
                        <div className="text-[11px] text-[#4A5854]">
                          Setting ICU to 0 triggers automatic 108 re-routing
                        </div>
                      </div>
                      <div
                        className="font-mono text-2xl font-extrabold tabular-nums"
                        style={{
                          color:
                            selectedHospital.icu_beds_free > 0
                              ? "#447A68"
                              : "#C96452",
                        }}
                      >
                        {selectedHospital.icu_beds_free}
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2">
                      <button
                        type="button"
                        disabled={busyField !== null}
                        onClick={() =>
                          patchReadiness("icu_zero", { icu_beds_free: 0 })
                        }
                        className="rounded-xl border border-[#C96452]/45 bg-[#C96452]/14 hover:bg-[#C96452]/22 py-2 font-mono text-xs font-bold text-[#A94938] cursor-pointer"
                      >
                        Set 0
                      </button>
                      <button
                        type="button"
                        disabled={
                          busyField !== null ||
                          selectedHospital.icu_beds_free <= 0
                        }
                        onClick={() =>
                          patchReadiness("icu_dec", {
                            icu_beds_free: Math.max(
                              0,
                              selectedHospital.icu_beds_free - 1
                            ),
                          })
                        }
                        className="rounded-xl border border-[#1B2321]/14 bg-[#F2F0EA] hover:bg-white py-2 font-mono text-xs font-bold text-[#1B2321] cursor-pointer disabled:opacity-40"
                      >
                        -1 Bed
                      </button>
                      <button
                        type="button"
                        disabled={busyField !== null}
                        onClick={() =>
                          patchReadiness("icu_inc", {
                            icu_beds_free: selectedHospital.icu_beds_free + 1,
                          })
                        }
                        className="rounded-xl border border-[#1B2321]/14 bg-[#F2F0EA] hover:bg-white py-2 font-mono text-xs font-bold text-[#1B2321] cursor-pointer"
                      >
                        +1 Bed
                      </button>
                      <button
                        type="button"
                        disabled={busyField !== null}
                        onClick={() =>
                          patchReadiness("icu_restore", { icu_beds_free: 6 })
                        }
                        className="rounded-xl border border-[#447A68]/45 bg-[#447A68]/14 hover:bg-[#447A68]/24 py-2 font-mono text-xs font-bold text-[#2F6150] cursor-pointer"
                      >
                        Restore
                      </button>
                    </div>
                  </div>

                  {/* Empanelment Status */}
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/75 p-3 flex items-center justify-between">
                      <span className="font-semibold text-[#4A5854]">
                        PM-RAHAT
                      </span>
                      <span
                        className="font-mono font-extrabold"
                        style={{
                          color: selectedHospital.pm_rahat_empanelled
                            ? "#447A68"
                            : "#B8843E",
                        }}
                      >
                        {selectedHospital.pm_rahat_empanelled ? "YES" : "NO"}
                      </span>
                    </div>
                    <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/75 p-3 flex items-center justify-between">
                      <span className="font-semibold text-[#4A5854]">
                        {stateSchemeLabel}
                      </span>
                      <span
                        className="font-mono font-extrabold"
                        style={{
                          color: selectedHospital.gjay_empanelled
                            ? "#447A68"
                            : "#B8843E",
                        }}
                      >
                        {selectedHospital.gjay_empanelled ? "YES" : "NO"}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#4A5854]">Loading hospitals...</p>
              )}
            </div>
          </section>

          {/* RIGHT: Separate Spacious Pre-Arrival Trauma Cards (All Active Dispatches) */}
          <section className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-[#C96452]">
                <Siren className="h-4 w-4" weight="duotone" />
                <span>
                  Incoming MIST Pre-Arrival Trauma Cards (
                  {displayIncidents.length} Shown · {incidents.length} Active on{" "}
                  {corridorLabel})
                </span>
              </div>

              {/* Filter Tabs */}
              <div className="inline-flex items-center gap-1 rounded-full border border-[#1B2321]/14 bg-[#F2F0EA]/96 p-1 shadow-sm">
                <button
                  type="button"
                  onClick={() => setIncidentScope("inbound")}
                  className={`rounded-full px-3 py-1 font-mono text-[11px] font-bold transition-colors cursor-pointer ${
                    incidentScope === "inbound"
                      ? "bg-[#1B2321] text-[#F2F0EA]"
                      : "text-[#4A5854] hover:text-[#1B2321]"
                  }`}
                >
                  Inbound to Selected ER ({inboundHere.length})
                </button>
                <button
                  type="button"
                  onClick={() => setIncidentScope("all")}
                  className={`rounded-full px-3 py-1 font-mono text-[11px] font-bold transition-colors cursor-pointer ${
                    incidentScope === "all"
                      ? "bg-[#1B2321] text-[#F2F0EA]"
                      : "text-[#4A5854] hover:text-[#1B2321]"
                  }`}
                >
                  All Active {corridorLabel} Dispatches ({incidents.length})
                </button>
              </div>
            </div>

            {actionToast && (
              <div className="rounded-2xl border border-[#447A68]/45 bg-[#447A68]/14 px-4 py-2.5 text-xs font-bold text-[#2F6150] flex items-center justify-between gap-2">
                <span>{actionToast}</span>
                <button
                  type="button"
                  onClick={() => setActionToast(null)}
                  className="rounded-full border border-[#447A68]/35 bg-[#F2F0EA] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#2F6150] cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {incidentScope === "inbound" &&
              inboundHere.length === 0 &&
              incidents.length > 0 && (
                <div className="rounded-2xl border border-[#3B6E82]/30 bg-[#F2F0EA]/96 px-4 py-2.5 text-xs font-medium text-[#2B586B]">
                  0 dispatches currently routed directly to{" "}
                  <strong>{selectedHospital?.name || "this bay"}</strong> —
                  showing all {incidents.length} active {corridorLabel} corridor
                  incidents below.
                </div>
              )}

            {displayIncidents.length === 0 ? (
              <div
                style={{ background: "rgba(242, 240, 234, 0.96)" }}
                className="rounded-3xl border border-dashed border-[#1B2321]/20 p-8 text-center space-y-2"
              >
                <Pulse
                  className="mx-auto h-7 w-7 text-[#3B6E82]"
                  weight="duotone"
                />
                <p className="text-sm font-bold text-[#1B2321]">
                  No incoming 108 trauma pre-alerts yet
                </p>
                <p className="text-xs text-[#4A5854]">
                  Trigger a crash on{" "}
                  <Link
                    href="/responder"
                    className="font-bold text-[#3B6E82] underline"
                  >
                    /responder
                  </Link>{" "}
                  or{" "}
                  <Link
                    href="/dispatch"
                    className="font-bold text-[#3B6E82] underline"
                  >
                    /dispatch
                  </Link>{" "}
                  to stream live MIST Trauma Cards &amp; e-DAR stubs here.
                </p>
              </div>
            ) : (
              displayIncidents.map((inc, index) => {
                const detail = inboundDetails[inc.id];
                const guidance = detail?.triage_guidance;
                const edar = guidance?.edar_stub;
                const amb = detail?.assigned_ambulance;
                const matchedCandidate = detail?.hospital_candidates?.find(
                  (c) => c.hospital.id === inc.matched_hospital_id
                );
                const isInboundHere =
                  inc.matched_hospital_id === selectedHospital?.id;

                return (
                  <article
                    key={inc.id}
                    style={{
                      background: "rgba(242, 240, 234, 0.96)",
                      boxShadow:
                        "0 20px 44px -26px rgba(27,35,33,0.22), inset 0 1px 0 rgba(255,255,255,0.7)",
                    }}
                    className={`rounded-3xl border p-5 space-y-4 ${
                      isInboundHere
                        ? "border-[#3B6E82]/65"
                        : "border-[#1B2321]/14"
                    }`}
                  >
                    {/* Card Header: Incident Identity + Arrival Time & Isolated Clock */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2321]/10 pb-3.5">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-[#1B2321] px-2 py-0.5 font-mono text-[10px] font-bold text-[#F2F0EA]">
                            #{index + 1}
                          </span>
                          <span className="rounded-full bg-[#C96452]/14 border border-[#C96452]/35 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#A94938]">
                            {inc.severity}
                          </span>
                          <span className="font-mono text-xs font-extrabold text-[#1B2321]">
                            {inc.id}
                          </span>
                          {isInboundHere ? (
                            <span className="rounded-full bg-[#447A68]/15 border border-[#447A68]/35 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#2F6150]">
                              INBOUND TO THIS ER
                            </span>
                          ) : (
                            <span className="rounded-full bg-[#D5DDD9] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#4A5854]">
                              ROUTED TO: {inc.matched_hospital_name || "TBD"}
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-[#4A5854] tabular-nums">
                          Status: <strong>{formatIncidentStatus(inc.status)}</strong> ·
                          Crash Check:{" "}
                          <strong>
                            {(inc.crash_probability * 100).toFixed(0)}% Confident
                          </strong>{" "}
                          (Impact {(inc.imu_score * 100).toFixed(0)}% / Sound{" "}
                          {(inc.audio_score * 100).toFixed(0)}%)
                        </div>
                      </div>

                      <LiveEtaClock etaMinutes={inc.recommended_eta_minutes} />
                    </div>

                    {/* Canonical Shared Incident Lifecycle + RBAC Accept / Decline Fallback */}
                    {(user?.role === "admin" || isInboundHere) && (() => {
                      const lc = lifecycles[inc.id];
                      const isAccepted = lc?.hospital_ack_status === "ACCEPTED";
                      const isClosed = inc.status === "CLOSED";
                      return (
                        <div className="space-y-2.5">
                          <IncidentLifecycleStrip
                            lifecycle={lc}
                            incidentId={inc.id}
                          />
                          <div className="flex flex-wrap items-center gap-2">
                            {!isAccepted && !isClosed && (
                              <button
                                type="button"
                                disabled={lifecycleBusyId !== null}
                                onClick={() => void handleHospitalDecision(inc, "ACCEPT")}
                                className="rounded-full bg-[#447A68] hover:bg-[#356354] px-3.5 py-1.5 font-mono text-[11px] font-extrabold text-[#F2F0EA] cursor-pointer disabled:opacity-55"
                              >
                                {lifecycleBusyId === `${inc.id}-ACCEPT`
                                  ? "Accepting..."
                                  : "Accept Trauma Bay"}
                              </button>
                            )}
                            {!isClosed && (
                              <button
                                type="button"
                                disabled={lifecycleBusyId !== null}
                                onClick={() => void handleHospitalDecision(inc, "DECLINE")}
                                className="rounded-full border border-[#C96452]/50 bg-[#C96452]/12 hover:bg-[#C96452]/20 px-3.5 py-1.5 font-mono text-[11px] font-extrabold text-[#A94938] cursor-pointer disabled:opacity-55"
                              >
                                {lifecycleBusyId === `${inc.id}-DECLINE`
                                  ? "Rerouting..."
                                  : "Decline & Auto-Reroute"}
                              </button>
                            )}
                            {inc.status !== "HANDOVER" && !isClosed && (
                              <button
                                type="button"
                                disabled={lifecycleBusyId !== null}
                                onClick={() =>
                                  void handleHospitalStage(
                                    inc,
                                    "HANDOVER",
                                    "MIST trauma handover confirmed by receiving ER"
                                  )
                                }
                                className="rounded-full border border-[#3B6E82]/45 bg-[#3B6E82]/12 hover:bg-[#3B6E82]/22 px-3.5 py-1.5 font-mono text-[11px] font-bold text-[#2B586B] cursor-pointer disabled:opacity-55"
                              >
                                {lifecycleBusyId === `${inc.id}-HANDOVER`
                                  ? "Updating..."
                                  : "Confirm Handover"}
                              </button>
                            )}
                            {!isClosed && (
                              <button
                                type="button"
                                disabled={lifecycleBusyId !== null}
                                onClick={() =>
                                  void handleHospitalStage(
                                    inc,
                                    "CLOSED",
                                    "Patient admitted / episode closed by ER"
                                  )
                                }
                                className="rounded-full border border-[#1B2321]/18 bg-[#F2F0EA] hover:bg-white px-3.5 py-1.5 font-mono text-[11px] font-bold text-[#1B2321] cursor-pointer disabled:opacity-55"
                              >
                                {lifecycleBusyId === `${inc.id}-CLOSED`
                                  ? "Closing..."
                                  : "Close Incident"}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    {/* HIGH-VISIBILITY PRE-OP SURGICAL RED FLAG, BLOOD GROUP & MULTI-VICTIM BANNER */}
                    {(inc.blood_group !== "UNKNOWN" ||
                      inc.pre_op_red_flags.length > 0 ||
                      inc.victim_count >= 2 ||
                      inc.abha_id ||
                      inc.medical_summary) && (
                      <div
                        className={`rounded-2xl border-2 p-3.5 space-y-2 ${
                          inc.pre_op_red_flags.length > 0 ||
                          inc.blood_group.endsWith("-")
                            ? "border-[#C96452] bg-[#C96452]/12"
                            : "border-[#B8843E]/60 bg-[#B8843E]/10"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 font-mono text-xs font-extrabold text-[#A94938]">
                            <ShieldWarning className="h-4 w-4" weight="fill" />
                            <span>
                              PRE-OP SURGICAL RED FLAG &amp; BLOOD GROUP ·{" "}
                              <span className="text-sm">
                                Blood: {inc.blood_group}
                              </span>
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] font-bold">
                            {inc.victim_count >= 2 && (
                              <span className="rounded-full bg-[#B8843E] px-2.5 py-0.5 text-[#F2F0EA]">
                                MULTI-VICTIM ({inc.victim_count} PATIENTS)
                              </span>
                            )}
                            <span className="rounded-full bg-white px-2.5 py-0.5 text-[#1B2321] border border-[#1B2321]/15">
                              {formatVehicleType(inc.vehicle_type)}
                            </span>
                          </div>
                        </div>

                        {inc.pre_op_red_flags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {inc.pre_op_red_flags.map((flag) => (
                              <span
                                key={flag}
                                className="rounded-full bg-[#C96452] px-2.5 py-0.5 font-mono text-[10px] font-extrabold text-[#F2F0EA]"
                              >
                                {formatRedFlag(flag)}
                              </span>
                            ))}
                          </div>
                        )}

                        {inc.medical_summary && (
                          <p className="text-xs font-semibold text-[#1B2321]">
                            {inc.medical_summary}
                          </p>
                        )}
                      </div>
                    )}

                    {/* ICE Emergency Contacts Notified Strip */}
                    {inc.contact_alerts_sent.length > 0 && (
                      <div className="rounded-2xl border border-[#3B6E82]/35 bg-[#3B6E82]/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-bold text-[#2B586B]">
                          <PhoneCall className="h-4 w-4" weight="fill" />
                          <span>
                            ICE Contacts Notified ({inc.contact_alerts_sent.length}):
                          </span>
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-[#1B2321]">
                          {inc.contact_alerts_sent
                            .map(
                              (c) =>
                                `${c.contact_name} (${c.relation} · ${c.phone})`
                            )
                            .join(" | ")}
                        </span>
                      </div>
                    )}

                    {/* ORIGIN & DISPATCH UNIT ("Where They Are Coming From") */}
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div className="rounded-2xl border border-[#3B6E82]/25 bg-[#D5DDD9]/75 p-3.5 space-y-1">
                        <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-[#2B586B]">
                          <MapPin className="h-3.5 w-3.5" weight="fill" />
                          <span>ORIGIN · WHERE THEY ARE COMING FROM</span>
                        </div>
                        <div className="font-mono text-xs font-extrabold text-[#1B2321] tabular-nums">
                          {formatNH16Stretch(inc.lat, inc.lng)} ({inc.lat.toFixed(4)}°N,{" "}
                          {inc.lng.toFixed(4)}°E)
                        </div>
                        <p className="text-xs text-[#4A5854] leading-snug">
                          {inc.nearest_hospital_name ? (
                            <>
                              <strong className="text-[#8A5D20]">
                                Bypassed: {inc.nearest_hospital_name}
                              </strong>
                              {inc.referral_trap_reason
                                ? ` (${inc.referral_trap_reason})`
                                : " (lacks required trauma capabilities)"}
                            </>
                          ) : (
                            `Direct ${corridorLabel} trauma corridor pickup`
                          )}
                        </p>
                      </div>

                      <div className="rounded-2xl border border-[#447A68]/25 bg-[#D5DDD9]/75 p-3.5 space-y-1">
                        <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-[#2F6150]">
                          <Ambulance className="h-3.5 w-3.5" weight="fill" />
                          <span>DISPATCHED 108 UNIT &amp; ROUTE</span>
                        </div>
                        <div className="font-mono text-xs font-extrabold text-[#1B2321] tabular-nums">
                          {amb
                            ? `${amb.callsign} (${amb.vehicle_type}) · ${amb.base_station}`
                            : "108 ALS Dispatch Assigned"}
                        </div>
                        <p className="font-mono text-xs text-[#4A5854] tabular-nums">
                          {matchedCandidate
                            ? `${matchedCandidate.distance_km.toFixed(1)} km route to ${inc.matched_hospital_name}`
                            : `Destination: ${inc.matched_hospital_name || "Matched Trauma ER"}`}
                          {amb
                            ? ` · ${amb.progress_pct.toFixed(0)}% complete`
                            : ""}
                        </p>
                      </div>
                    </div>

                    {/* M-I-S-T 4-Block Grid: Reason / Mechanism + Injuries + Patient Condition + Bystander Aid */}
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/60 p-3.5">
                        <div className="font-mono text-[10px] font-bold text-[#3B6E82]">
                          M · REASON &amp; WHAT HAPPENED (MECHANISM)
                        </div>
                        <p className="mt-1 text-xs font-semibold text-[#1B2321] leading-snug">
                          {edar?.mist_m || formatMechanism(inc.mechanism)}
                        </p>
                      </div>

                      <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/60 p-3.5">
                        <div className="font-mono text-[10px] font-bold text-[#C96452]">
                          I · SUSPECTED INJURIES &amp; HELMET / SPINAL RISK
                        </div>
                        <p className="mt-1 text-xs font-semibold text-[#1B2321] leading-snug">
                          {edar?.mist_i ||
                            `${inc.severity} trauma · Helmet on: ${inc.helmet_on ? "Yes (maintain C-spine)" : "No (high head injury risk)"}`}
                        </p>
                      </div>

                      <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/60 p-3.5">
                        <div className="font-mono text-[10px] font-bold text-[#8A5D20]">
                          S · PATIENT CONDITION (AWARENESS &amp; VITALS)
                        </div>
                        <p className="mt-1 text-xs font-semibold text-[#1B2321] leading-snug">
                          {edar?.mist_s ||
                            formatTriageSummary({
                              avpu: inc.avpu,
                              airwayOk: inc.airway_ok,
                              heavyBleeding: inc.heavy_bleeding,
                              helmetOn: inc.helmet_on,
                            })}
                        </p>
                      </div>

                      <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/60 p-3.5">
                        <div className="font-mono text-[10px] font-bold text-[#447A68]">
                          T · BYSTANDER AID &amp; FIELD TREATMENT GIVEN
                        </div>
                        <p className="mt-1 text-xs font-semibold text-[#1B2321] leading-snug">
                          {edar?.mist_t ||
                            `${formatTriageSummary({
                              triageState: inc.triage_state,
                              avpu: inc.avpu,
                              airwayOk: inc.airway_ok,
                              heavyBleeding: inc.heavy_bleeding,
                              helmetOn: inc.helmet_on,
                            })}. Scene secured.`}
                        </p>
                      </div>
                    </div>

                    {/* Separate Auto-Drafted MoRTH e-DAR & PM-RAHAT / Section 134A Rah-Veer Stub */}
                    <div className="rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/70 p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-extrabold text-[#1B2321]">
                          <FileText
                            className="h-4 w-4 text-[#447A68]"
                            weight="duotone"
                          />
                          <span>
                            Auto-Drafted MoRTH e-DAR &amp; PM-RAHAT Claim Stub
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {(user?.role === "admin" || isInboundHere) && (
                            <button
                              type="button"
                              disabled={fhirBusyId === inc.id}
                              onClick={() => void handleExportFhir(inc)}
                              className="rounded-full bg-[#447A68] hover:bg-[#356354] px-3 py-1 font-mono text-[10px] font-bold text-[#F2F0EA] flex items-center gap-1 cursor-pointer disabled:opacity-60"
                            >
                              <FileCode className="h-3.5 w-3.5" weight="bold" />
                              <span>
                                {fhirBusyId === inc.id
                                  ? "Building FHIR..."
                                  : "Export FHIR / ABDM JSON"}
                              </span>
                            </button>
                          )}
                          {edar && (
                            <button
                              type="button"
                              onClick={() => copyEdarStub(detail)}
                              className="rounded-full border border-[#1B2321]/14 bg-[#F2F0EA] hover:bg-white px-3 py-1 font-mono text-[10px] font-bold text-[#2B586B] flex items-center gap-1 cursor-pointer"
                            >
                              {copiedEdarId === detail.id ? (
                                <>
                                  <Check className="h-3 w-3 text-[#447A68]" />
                                  <span>Copied e-DAR JSON</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" weight="bold" />
                                  <span>Copy e-DAR JSON</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-3 gap-2 font-mono text-[11px]">
                        <div className="rounded-xl border border-[#1B2321]/10 bg-[#F2F0EA] px-2.5 py-2">
                          <div className="text-[10px] font-semibold text-[#4A5854]">
                            e-DAR REF ID
                          </div>
                          <div className="font-bold text-[#1B2321]">
                            {edar?.edar_ref_id || `EDAR-${inc.id.slice(0, 8)}`}
                          </div>
                        </div>

                        <div className="rounded-xl border border-[#447A68]/35 bg-[#447A68]/12 px-2.5 py-2">
                          <div className="flex items-center gap-1 text-[10px] font-bold text-[#2F6150]">
                            <ClipboardText className="h-3 w-3" weight="bold" />
                            <span>
                              {edar?.pre_auth_status === "PRE_FILLED_ABHA_PM_RAHAT" ||
                              inc.abha_id
                                ? "ABHA + PM-RAHAT PRE-FILLED"
                                : "PM-RAHAT CASHLESS"}
                            </span>
                          </div>
                          <div className="font-extrabold text-[#2F6150]">
                            ₹
                            {(
                              guidance?.pm_rahat_eligible.cashless_cap_inr ??
                              150000
                            ).toLocaleString("en-IN")}{" "}
                            {edar?.abha_id || inc.abha_id
                              ? `· ABHA ${edar?.abha_id || inc.abha_id}`
                              : "ELIGIBLE"}
                          </div>
                        </div>

                        <div className="rounded-xl border border-[#3B6E82]/35 bg-[#3B6E82]/12 px-2.5 py-2">
                          <div className="flex items-center gap-1 text-[10px] font-bold text-[#2B586B]">
                            <ShieldCheck className="h-3 w-3" weight="bold" />
                            <span>RAH-VEER / SEC 134A</span>
                          </div>
                          <div className="font-extrabold text-[#2B586B]">
                            GOOD SAMARITAN LOGGED
                          </div>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </section>
        </div>
        </RoleGate>
      </main>

      {/* Explicit Confirmation Modal: HL7 FHIR R4 / ABDM Export */}
      {fhirModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="fhir-modal-title"
          onClick={() => setFhirModal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1B2321]/55 backdrop-blur-[3px] p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-3xl border border-[#447A68]/45 bg-[#F2F0EA] p-6 shadow-[0_28px_60px_-20px_rgba(27,35,33,0.45)] space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#447A68] text-[#F2F0EA]">
                  <FileCode className="h-6 w-6" weight="bold" />
                </div>
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#447A68]">
                    HL7 FHIR R4 · ABDM MIST PRE-ARRIVAL BUNDLE
                  </div>
                  <h3
                    id="fhir-modal-title"
                    className="text-lg font-extrabold text-[#1B2321]"
                  >
                    FHIR R4 / ABDM Bundle Ready!
                  </h3>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setFhirModal(null)}
                className="rounded-full p-1.5 text-[#4A5854] hover:bg-[#1B2321]/10 cursor-pointer"
              >
                <XCircle className="h-5 w-5" weight="bold" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] font-bold">
              <span className="rounded-full bg-[#D5DDD9] px-2.5 py-1 text-[#1B2321]">
                Incident: {fhirModal.incidentId}
              </span>
              <span className="rounded-full bg-[#447A68]/15 px-2.5 py-1 text-[#2F6150]">
                {fhirModal.hospitalName}
              </span>
              <span className="rounded-full bg-[#3B6E82]/14 px-2.5 py-1 text-[#2B586B]">
                {Array.isArray(fhirModal.bundle.entry)
                  ? `${fhirModal.bundle.entry.length} FHIR entries`
                  : "Bundle"}
              </span>
            </div>

            <pre className="max-h-72 overflow-auto rounded-2xl border border-[#1B2321]/14 bg-[#1B2321] p-4 font-mono text-[11px] leading-relaxed text-[#E7ECEA]">
              {fhirModal.jsonText}
            </pre>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyFhir()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1B2321] hover:bg-[#2F3B38] px-4 py-2 text-xs font-bold text-[#F2F0EA] cursor-pointer"
                >
                  {fhirModal.copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#7DC4AC]" />
                      <span>Copied JSON!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" weight="bold" />
                      <span>Copy JSON</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadFhir}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#447A68] hover:bg-[#356354] px-4 py-2 text-xs font-bold text-[#F2F0EA] cursor-pointer"
                >
                  <DownloadSimple className="h-3.5 w-3.5" weight="bold" />
                  <span>Download .json</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setFhirModal(null)}
                className="rounded-full border border-[#1B2321]/18 bg-white px-4 py-2 text-xs font-bold text-[#1B2321] hover:bg-[#D5DDD9] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
