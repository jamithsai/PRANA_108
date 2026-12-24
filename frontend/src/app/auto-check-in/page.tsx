"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  Ambulance,
  ArrowRight,
  CheckCircle,
  IdentificationCard,
  LockKey,
  QrCode,
  Timer,
  WarningOctagon,
  XCircle,
} from "@phosphor-icons/react";
import { CartographyBackdrop } from "@/components/ui/CartographyBackdrop";
import { CartographyNav } from "@/components/ui/CartographyNav";
import {
  CrashMedicalQrModal,
  MedicalProfileModal,
} from "@/components/ResponderMedicalModal";
import { pranaApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useCorridor } from "@/lib/corridor";
import { saveMyTrackingToken } from "@/lib/tracking";
import type {
  BloodGroup,
  EmergencyContactIn,
  IncidentOut,
  MedicalProfileIn,
  SafetyCheckGpsPoint,
  SafetyCheckStepResponse,
} from "@/lib/types";

const PROFILE_STORAGE_KEY = "prana108_medical_profile_v3";

export default function AutoCheckInPage() {
  const prefersReduced = useReducedMotion();
  const { user, loading: authLoading } = useAuth();
  const { meta: corridorMeta } = useCorridor();

  // Medical ID & Contacts (shared localStorage key with Field Aid)
  const [medicalProfile, setMedicalProfile] =
    useState<MedicalProfileIn | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [busyNotify, setBusyNotify] = useState(false);

  // 3-Stage Auto Check-In state
  const [incident, setIncident] = useState<IncidentOut | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [safetyCheckSec, setSafetyCheckSec] = useState<number | null>(null);
  const [safetyDurationSec, setSafetyDurationSec] = useState<number>(0);
  const [safetyStage, setSafetyStage] = useState<0 | 1 | 2 | 3>(0);
  const [safetyDemoMode, setSafetyDemoMode] = useState<boolean>(false);
  const [safetySimulateMoved, setSafetySimulateMoved] =
    useState<boolean>(false);
  const [safetyGpsHistory, setSafetyGpsHistory] = useState<
    SafetyCheckGpsPoint[]
  >([]);
  const [safetyEvents, setSafetyEvents] = useState<SafetyCheckStepResponse[]>(
    []
  );
  const [confirmationPopup, setConfirmationPopup] =
    useState<SafetyCheckStepResponse | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
        if (raw) {
          setMedicalProfile(JSON.parse(raw) as MedicalProfileIn);
        }
      } catch {
        // ignore localStorage read errors
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!confirmationPopup) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setConfirmationPopup(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmationPopup]);

  const triggerSafetyCheckMissed = useCallback(
    async (stageToRun: 1 | 2 | 3) => {
      setBusyAction("safety");
      setErrorMsg(null);
      const baseLat = corridorMeta.crashPresets.primary.lat;
      const baseLng = corridorMeta.crashPresets.primary.lng;
      const offsetLat =
        safetySimulateMoved && stageToRun >= 2 ? 0.008 * (stageToRun - 1) : 0;
      const currentLat = Number((baseLat + offsetLat).toFixed(5));
      const currentLng = baseLng;
      try {
        const res = await pranaApi.safetyCheckStep({
          stage: stageToRun,
          lat: currentLat,
          lng: currentLng,
          previous_gps: safetyGpsHistory,
          on_highway: true,
          gps_moved_threshold_m: 150,
          profile_id: medicalProfile?.id ?? undefined,
          medical_profile: medicalProfile,
          victim_count: 1,
          vehicle_type: "TWO_WHEELER",
          lang: corridorMeta.defaultLang,
        });
        setSafetyStage(stageToRun);
        setSafetyGpsHistory((prev) => [
          ...prev,
          { lat: currentLat, lng: currentLng },
        ]);
        setSafetyEvents((prev) => [...prev, res]);
        setConfirmationPopup(res);

        if (stageToRun < 3) {
          const nextWaitSec = safetyDemoMode ? 10 : 1800;
          setSafetyDurationSec(nextWaitSec);
          setSafetyCheckSec(nextWaitSec);
        } else {
          setSafetyCheckSec(null);
          if (res.dispatch_triggered && res.incident) {
            setIncident(res.incident);
            saveMyTrackingToken(res.incident.tracking_token);
            setQrModalOpen(true);
          }
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Safety Check step failed — could not reach backend on :8000"
        );
      } finally {
        setBusyAction(null);
      }
    },
    [
      corridorMeta.crashPresets.primary.lat,
      corridorMeta.crashPresets.primary.lng,
      corridorMeta.defaultLang,
      medicalProfile,
      safetyDemoMode,
      safetyGpsHistory,
      safetySimulateMoved,
    ]
  );

  // Highway Safety Check countdown ticker (Stage 1 -> +30m Reminder #1 -> +30m Reminder #2)
  useEffect(() => {
    if (safetyCheckSec === null || safetyCheckSec <= 0) return;
    const timer = setTimeout(() => {
      if (safetyCheckSec === 1) {
        setSafetyCheckSec(null);
        const nextStage = Math.min(3, safetyStage + 1) as 1 | 2 | 3;
        void triggerSafetyCheckMissed(nextStage);
      } else {
        setSafetyCheckSec((prev) =>
          prev !== null ? Math.max(0, prev - 1) : null
        );
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [safetyCheckSec, safetyStage, triggerSafetyCheckMissed]);

  const startSafetyCheck = (seconds: number) => {
    setErrorMsg(null);
    setIncident(null);
    setConfirmationPopup(null);
    setSafetyDemoMode(seconds < 60);
    setSafetyStage(0);
    setSafetyGpsHistory([]);
    setSafetyEvents([]);
    setSafetyDurationSec(seconds);
    setSafetyCheckSec(seconds);
  };

  const endSafetyCheckSafe = () => {
    setSafetyCheckSec(null);
    setSafetyDurationSec(0);
    setSafetyStage(0);
    setSafetyGpsHistory([]);
    setSafetyEvents([]);
    setConfirmationPopup(null);
  };

  const handleSaveProfile = async (nextProfile: MedicalProfileIn) => {
    setSavingProfile(true);
    setErrorMsg(null);
    let persisted: MedicalProfileIn = nextProfile;
    try {
      const saved = await pranaApi.saveProfile(nextProfile);
      persisted = {
        ...nextProfile,
        id: saved.id,
      };
    } catch {
      // Keep localStorage copy even if backend is temporarily offline
    } finally {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(
          PROFILE_STORAGE_KEY,
          JSON.stringify(persisted)
        );
      }
      setMedicalProfile(persisted);
      setProfileModalOpen(false);
      setSavingProfile(false);
    }
  };

  const handleBystanderQrUpdate = async (payload: {
    bloodGroup: BloodGroup;
    redFlags: string[];
    abhaId: string;
    medicalSummary: string;
    contact: EmergencyContactIn | null;
  }) => {
    setBusyNotify(true);
    setErrorMsg(null);
    const mergedContacts = [
      ...(medicalProfile?.contacts ?? []),
      ...(payload.contact ? [payload.contact] : []),
    ];
    const nextLocal: MedicalProfileIn = {
      id: medicalProfile?.id ?? null,
      full_name: medicalProfile?.full_name || "Highway Trauma Patient",
      age: medicalProfile?.age ?? null,
      phone: medicalProfile?.phone ?? null,
      blood_group: payload.bloodGroup,
      abha_id: payload.abhaId || null,
      surgical_red_flags: payload.redFlags,
      allergies: medicalProfile?.allergies ?? "",
      medications: medicalProfile?.medications ?? "",
      medical_notes:
        payload.medicalSummary || medicalProfile?.medical_notes || "",
      contacts: mergedContacts,
      auto_alert_contacts: true,
    };
    if (typeof window !== "undefined") {
      window.localStorage.setItem(
        PROFILE_STORAGE_KEY,
        JSON.stringify(nextLocal)
      );
    }
    setMedicalProfile(nextLocal);

    if (incident) {
      try {
        const res = await pranaApi.notifyContacts(
          incident.id,
          {
            contacts: mergedContacts,
            profile_id: medicalProfile?.id ?? undefined,
            channel: "SMS_GATEWAY",
            blood_group: payload.bloodGroup,
            pre_op_red_flags: payload.redFlags,
            abha_id: payload.abhaId || null,
            medical_summary: payload.medicalSummary || null,
          },
          incident.tracking_token
        );
        if (res.incident) {
          setIncident(res.incident);
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Saved locally; could not sync contact alert to backend"
        );
      }
    }
    setBusyNotify(false);
  };

  const qrCardPayload = useMemo(() => {
    if (incident?.offline_packet_b64) {
      const bg =
        incident.blood_group && incident.blood_group !== "UNKNOWN"
          ? incident.blood_group
          : medicalProfile?.blood_group || "UNKNOWN";
      const flags = incident.pre_op_red_flags?.length
        ? incident.pre_op_red_flags.join(",")
        : (medicalProfile?.surgical_red_flags ?? []).join(",");
      return `${incident.offline_packet_b64}|ID:${incident.id}|BG:${bg}|FLAGS:${flags || "NONE"}|ABHA:${incident.abha_id || medicalProfile?.abha_id || "NONE"}`;
    }
    return `PRANA108|BG:${medicalProfile?.blood_group || "UNKNOWN"}|FLAGS:${(medicalProfile?.surgical_red_flags ?? []).join(",") || "NONE"}`;
  }, [incident, medicalProfile]);

  const staffRedirectHref =
    user?.role === "hospital_er" ? "/hospital" : "/dispatch";

  return (
    <div
      style={{
        background:
          "linear-gradient(140deg, #C9D1CE 0%, #B9C5C2 48%, #D2CEC6 100%)",
        color: "#1B2321",
        fontFamily: "var(--font-outfit), system-ui, sans-serif",
      }}
      className="relative min-h-[100dvh] flex flex-col overflow-x-hidden"
    >
      <CartographyBackdrop />
      <CartographyNav wsStatus="disconnected" compact />

      <main className="relative z-10 mx-auto w-full max-w-2xl flex-1 px-4 py-6 sm:py-8 space-y-5 pb-16">
        {/* Strict role-scope guard: public citizens only */}
        {!authLoading && user ? (
          <section className="rounded-3xl border border-[#1B2321]/14 bg-[#F2F0EA]/96 p-6 sm:p-8 shadow-[0_18px_36px_-22px_rgba(27,35,33,0.28)] space-y-4">
            <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#3B6E82]">
              <LockKey className="h-4 w-4" weight="bold" />
              <span>Public Citizen Feature Only</span>
            </div>
            <h1 className="text-xl font-extrabold text-[#1B2321]">
              Auto Check-In is reserved for public riders
            </h1>
            <p className="text-sm text-[#4A5854] leading-relaxed">
              You are currently signed in as{" "}
              <strong className="text-[#1B2321]">{user.full_name}</strong> (
              <code className="font-mono text-xs">{user.role}</code>). Personal
              ride Auto Check-In stays scoped strictly to public users.
            </p>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <Link
                href={staffRedirectHref}
                className="inline-flex items-center gap-2 rounded-full bg-[#1B2321] px-4 py-2 text-xs font-bold text-[#F2F0EA] hover:bg-[#2F3B38]"
              >
                <span>Return to Staff Console</span>
                <ArrowRight className="h-3.5 w-3.5" weight="bold" />
              </Link>
            </div>
          </section>
        ) : (
          <>
            {/* Medical ID quick strip (needed for family SOS contacts) */}
            <section className="rounded-3xl border border-[#1B2321]/14 bg-[#F2F0EA]/96 p-5 shadow-[0_18px_36px_-22px_rgba(27,35,33,0.25)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#3B6E82]">
                    {corridorMeta.highwayTag}
                  </div>
                  <h1 className="text-2xl font-extrabold tracking-tight text-[#1B2321]">
                    PRANA-108 Auto Check-In
                  </h1>
                </div>
                <span className="rounded-full bg-[#1B2321] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#F2F0EA]">
                  By PRANA-108
                </span>
              </div>

              <button
                type="button"
                onClick={() => setProfileModalOpen(true)}
                className="w-full flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#3B6E82]/35 bg-[#D5DDD9]/75 hover:bg-[#D5DDD9] px-4 py-2.5 text-left transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 text-xs font-extrabold text-[#1B2321]">
                  <IdentificationCard
                    className="h-4 w-4 text-[#C96452]"
                    weight="bold"
                  />
                  <span>
                    {medicalProfile
                      ? `Emergency Contacts: ${medicalProfile.full_name} · Blood ${medicalProfile.blood_group}`
                      : "Set Up Family Emergency Contacts & Medical ID (Optional)"}
                  </span>
                </span>
                <span className="rounded-full bg-[#1B2321] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#F2F0EA]">
                  {medicalProfile
                    ? `${medicalProfile.contacts.length} ICE · Edit`
                    : "Set Up Now"}
                </span>
              </button>
            </section>

            {/* PRANA-108 Auto Check-In — 3-Stage Family-First Escalation */}
            <section
              id="auto-check-in"
              className="rounded-3xl border border-[#1B2321]/14 bg-[#F2F0EA]/96 p-5 shadow-[0_18px_36px_-22px_rgba(27,35,33,0.25)] space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="max-w-2xl space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#1B2321] px-2.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#F2F0EA]">
                      By PRANA-108
                    </span>
                    <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#3B6E82]">
                      <Timer className="h-4 w-4" weight="bold" />
                      <span>
                        AUTO CHECK-IN · HIGHWAY RIDE SAFETY · 3-STAGE ESCALATION
                      </span>
                    </div>
                  </div>
                  <h2 className="text-base font-extrabold text-[#1B2321]">
                    PRANA-108 Auto Check-In &amp; Auto-SOS
                  </h2>
                  <p className="text-xs leading-relaxed text-[#4A5854]">
                    Initial check-in, if not done, sends an{" "}
                    <strong className="text-[#1B2321]">
                      SOS to your family / emergency contacts only
                    </strong>{" "}
                    (no ambulance yet).{" "}
                    <strong className="text-[#1B2321]">
                      Two follow-up reminders (+30 min, then +30 min)
                    </strong>{" "}
                    re-share your GPS each time. Only if both reminders go
                    unanswered{" "}
                    <strong className="text-[#1B2321]">
                      and your last GPS stays in the same spot
                    </strong>{" "}
                    will a{" "}
                    <strong className="text-[#C96452]">
                      108 ambulance or highway response team
                    </strong>{" "}
                    be dispatched.
                  </p>
                </div>
                {safetyCheckSec !== null && (
                  <div className="rounded-2xl border-2 border-[#B8843E] bg-[#B8843E]/14 px-3.5 py-2 text-right font-mono shrink-0">
                    <div className="text-[9px] font-bold uppercase text-[#8A5D20]">
                      {safetyStage === 0
                        ? "INITIAL CHECK-IN"
                        : safetyStage === 1
                          ? "REMINDER #1 (+30M)"
                          : "FINAL REMINDER #2 (+30M)"}
                    </div>
                    <div className="text-xl font-extrabold tabular-nums text-[#1B2321]">
                      {String(Math.floor(safetyCheckSec / 60)).padStart(2, "0")}
                      :{String(safetyCheckSec % 60).padStart(2, "0")}
                    </div>
                  </div>
                )}
              </div>

              {/* 3-Stage Visual Ladder */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[
                  {
                    num: 1,
                    title: "1. Initial Miss",
                    desc: "Family SOS + GPS only (no 108 yet)",
                  },
                  {
                    num: 2,
                    title: "2. Reminder #1 (+30 min)",
                    desc: "Re-sends GPS to family & checks movement",
                  },
                  {
                    num: 3,
                    title: "3. Reminder #2 (+30 min)",
                    desc: "Same GPS? Dispatch 108 + Highway Team",
                  },
                ].map((s) => {
                  const reached = safetyStage >= s.num;
                  const isFinalDispatch =
                    s.num === 3 &&
                    safetyEvents.some(
                      (e) => e.stage === 3 && e.dispatch_triggered
                    );
                  return (
                    <div
                      key={s.num}
                      className={`rounded-2xl border px-3 py-2.5 text-[11px] transition-colors ${
                        isFinalDispatch
                          ? "border-[#C96452] bg-[#C96452]/14"
                          : reached
                            ? "border-[#B8843E] bg-[#B8843E]/14"
                            : "border-[#1B2321]/10 bg-[#D5DDD9]/55"
                      }`}
                    >
                      <div className="font-mono text-[10px] font-extrabold text-[#1B2321]">
                        {s.title}
                      </div>
                      <div className="mt-0.5 text-[#4A5854]">{s.desc}</div>
                    </div>
                  );
                })}
              </div>

              {safetyCheckSec === null && safetyStage === 0 ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { label: "10s Demo Test", sec: 10 },
                      { label: "15 min Ride", sec: 900 },
                      { label: "30 min Ride", sec: 1800 },
                      { label: "60 min Ride", sec: 3600 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => startSafetyCheck(preset.sec)}
                        className="min-h-[46px] rounded-2xl border border-[#3B6E82]/35 bg-[#D5DDD9]/75 hover:bg-[#D5DDD9] px-3 font-mono text-xs font-bold text-[#1B2321] cursor-pointer transition-colors"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#4A5854]">
                    <span className="font-mono text-[10px] font-bold uppercase text-[#3B6E82]">
                      Demo GPS Check:
                    </span>
                    <button
                      type="button"
                      onClick={() => setSafetySimulateMoved(false)}
                      className={`rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold cursor-pointer ${
                        !safetySimulateMoved
                          ? "border-[#C96452] bg-[#C96452]/14 text-[#9E3F2E]"
                          : "border-[#1B2321]/14 bg-[#F2F0EA] text-[#4A5854]"
                      }`}
                    >
                      Same GPS (Stationary → Dispatch 108)
                    </button>
                    <button
                      type="button"
                      onClick={() => setSafetySimulateMoved(true)}
                      className={`rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold cursor-pointer ${
                        safetySimulateMoved
                          ? "border-[#447A68] bg-[#447A68]/14 text-[#2F6150]"
                          : "border-[#1B2321]/14 bg-[#F2F0EA] text-[#4A5854]"
                      }`}
                    >
                      GPS Moved (+850m → Hold 108)
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={endSafetyCheckSafe}
                      className="flex-1 min-h-[50px] rounded-2xl bg-[#447A68] hover:bg-[#356354] px-4 text-sm font-extrabold text-[#F2F0EA] inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <CheckCircle className="h-5 w-5" weight="fill" />
                      <span>I&apos;m Safe — End Check</span>
                    </button>
                    {safetyCheckSec !== null && safetyStage < 3 && (
                      <button
                        type="button"
                        disabled={busyAction === "safety"}
                        onClick={() => {
                          setSafetyCheckSec(null);
                          const nextStage = Math.min(3, safetyStage + 1) as
                            | 1
                            | 2
                            | 3;
                          void triggerSafetyCheckMissed(nextStage);
                        }}
                        className="min-h-[50px] rounded-2xl border border-[#B8843E]/55 bg-[#B8843E]/15 hover:bg-[#B8843E]/25 px-4 font-mono text-xs font-bold text-[#8A5D20] cursor-pointer disabled:opacity-50"
                      >
                        Simulate Next Missed Check-In
                      </button>
                    )}
                  </div>

                  {safetyEvents.length > 0 && (
                    <div className="space-y-1.5">
                      {safetyEvents.map((ev) => (
                        <div
                          key={`${ev.stage}-${ev.status}`}
                          className={`rounded-2xl border px-3.5 py-2.5 text-xs ${
                            ev.dispatch_triggered
                              ? "border-[#C96452] bg-[#C96452]/12 text-[#9E3F2E]"
                              : ev.status === "HELD_GPS_MOVED"
                                ? "border-[#447A68] bg-[#447A68]/12 text-[#2F6150]"
                                : "border-[#B8843E]/45 bg-[#D5DDD9]/65 text-[#1B2321]"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] font-bold">
                            <span>
                              STAGE {ev.stage}/3 ·{" "}
                              {ev.dispatch_triggered
                                ? ev.highway_team_alerted
                                  ? "108 + HIGHWAY TEAM DISPATCHED"
                                  : "108 DISPATCHED"
                                : ev.status === "HELD_GPS_MOVED"
                                  ? "108 HELD — GPS MOVED"
                                  : "FAMILY SOS ONLY (NO 108 YET)"}
                            </span>
                            <span>
                              {ev.family_alerts_sent.length} contact(s) · moved{" "}
                              {Math.round(ev.max_distance_moved_m)}m
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] font-medium">
                            {ev.message}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {safetyCheckSec !== null && (
                    <div className="font-mono text-[10px] font-semibold text-[#4A5854]">
                      {safetyDemoMode
                        ? `Demo timer: ${safetyDurationSec}s per stage (real rides use +30m, then +30m)`
                        : `Timer armed for ${Math.round(safetyDurationSec / 60)}m`}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Dispatched 108 Summary Card (only when Stage 3 dispatches) */}
            {incident && (
              <section className="rounded-3xl border-2 border-[#3B6E82] bg-[#F2F0EA]/96 p-5 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[#2C5566]">
                    <Ambulance
                      className="h-5 w-5 text-[#3B6E82]"
                      weight="bold"
                    />
                    <h2 className="text-base font-extrabold">
                      108 Ambulance Dispatched From Auto Check-In
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQrModalOpen(true)}
                    className="rounded-full bg-[#C96452] hover:bg-[#b55544] px-3.5 py-1.5 font-mono text-xs font-extrabold text-[#F2F0EA] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <QrCode className="h-4 w-4" weight="bold" />
                    <span>Victim Medical QR</span>
                  </button>
                </div>
                <p className="text-xs text-[#4A5854]">
                  Matched Hospital:{" "}
                  <strong className="text-[#1B2321]">
                    {incident.matched_hospital_name || "Assigned Trauma ER"}
                  </strong>
                  {incident.recommended_eta_minutes != null
                    ? ` · ETA ~${incident.recommended_eta_minutes.toFixed(1)} min`
                    : ""}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href="/dispatch"
                    className="inline-flex items-center gap-2 rounded-full bg-[#1B2321] hover:bg-[#2F3B38] px-4 py-2 text-xs font-bold text-[#F2F0EA]"
                  >
                    <span>Track My 108 Ambulance</span>
                    <ArrowRight className="h-3.5 w-3.5" weight="bold" />
                  </Link>
                  <Link
                    href="/responder"
                    className="inline-flex items-center gap-2 rounded-full border border-[#1B2321]/18 bg-white px-4 py-2 text-xs font-bold text-[#1B2321] hover:bg-[#D5DDD9]/60"
                  >
                    <span>Open Field Aid</span>
                  </Link>
                </div>
              </section>
            )}

            {errorMsg && (
              <section className="rounded-2xl border border-[#B8843E]/50 bg-[#F2F0EA]/92 p-4 text-sm font-semibold text-[#8C6229] flex items-center gap-2">
                <WarningOctagon className="h-5 w-5 shrink-0" weight="bold" />
                <span>{errorMsg}</span>
              </section>
            )}
          </>
        )}
      </main>

      <MedicalProfileModal
        key={`${profileModalOpen}-${medicalProfile?.id ?? "new"}`}
        open={profileModalOpen}
        isFirstTime={false}
        initialProfile={medicalProfile}
        saving={savingProfile}
        onSave={handleSaveProfile}
        onSkip={() => setProfileModalOpen(false)}
        onClose={() => setProfileModalOpen(false)}
      />

      <CrashMedicalQrModal
        key={`${qrModalOpen}-${incident?.id ?? "qr"}-${incident?.blood_group ?? "u"}`}
        open={qrModalOpen}
        incident={incident}
        profile={medicalProfile}
        qrValue={qrCardPayload}
        alertsSent={incident?.contact_alerts_sent ?? []}
        busyNotify={busyNotify}
        onClose={() => setQrModalOpen(false)}
        onBystanderUpdate={handleBystanderQrUpdate}
      />

      {/* Explicit Confirmation Pop-up for Each Auto Check-In Escalation */}
      {confirmationPopup && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkin-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1B2321]/55 backdrop-blur-[3px] p-4"
          onClick={() => setConfirmationPopup(null)}
        >
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-[#1B2321]/14 bg-[#F2F0EA] p-6 shadow-[0_28px_60px_-20px_rgba(27,35,33,0.45)] space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-[#F2F0EA] ${
                    confirmationPopup.dispatch_triggered
                      ? "bg-[#C96452]"
                      : confirmationPopup.status === "HELD_GPS_MOVED"
                        ? "bg-[#447A68]"
                        : "bg-[#B8843E]"
                  }`}
                >
                  <CheckCircle className="h-6 w-6" weight="fill" />
                </div>
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#3B6E82]">
                    Stage {confirmationPopup.stage}/3 · PRANA-108 Auto Check-In
                  </div>
                  <h3
                    id="checkin-confirm-title"
                    className="text-base font-extrabold text-[#1B2321]"
                  >
                    {confirmationPopup.dispatch_triggered
                      ? "108 Ambulance Dispatched!"
                      : confirmationPopup.status === "HELD_GPS_MOVED"
                        ? "108 Held — GPS Moved"
                        : "Family SOS Alert Sent!"}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close popup"
                onClick={() => setConfirmationPopup(null)}
                className="rounded-full p-1.5 text-[#4A5854] hover:bg-[#1B2321]/10 cursor-pointer"
              >
                <XCircle className="h-5 w-5" weight="bold" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-[#4A5854]">
              {confirmationPopup.message}
            </p>
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="font-mono text-[10px] text-[#4A5854]">
                {confirmationPopup.family_alerts_sent.length} contact(s) alerted
                · moved {Math.round(confirmationPopup.max_distance_moved_m)}m
              </span>
              <button
                type="button"
                onClick={() => setConfirmationPopup(null)}
                className="rounded-full bg-[#1B2321] hover:bg-[#2F3B38] px-4 py-1.5 text-xs font-bold text-[#F2F0EA] cursor-pointer"
              >
                OK
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
