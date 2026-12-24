"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import {
  Ambulance,
  ArrowRight,
  Check,
  CheckCircle,
  Copy,
  Lightning,
  LockKey,
  Play,
  QrCode,
  ShieldCheck,
  WarningOctagon,
  WifiSlash,
  XCircle,
} from "@phosphor-icons/react";
import { CartographyBackdrop } from "@/components/ui/CartographyBackdrop";
import { CartographyNav } from "@/components/ui/CartographyNav";
import { MeshRelayCard } from "@/components/demo/MeshRelayCard";
import { QrCanvas } from "@/components/QrCanvas";
import { pranaApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useCorridor } from "@/lib/corridor";
import { formatRedFlag } from "@/lib/format";
import { encodeOfflineSOSLocal } from "@/lib/offline-sos";
import {
  buildDeepPotholeTelemetry,
  buildHighwayCrashTelemetry,
} from "@/lib/scenarios";
import { saveMyTrackingToken } from "@/lib/tracking";
import type {
  CrashAssessmentResponse,
  MedicalProfileIn,
  OfflineSOSEncodeResponse,
} from "@/lib/types";

const PROFILE_STORAGE_KEY = "prana108_medical_profile_v3";

type DemoStage = 0 | 1 | 2 | 3;

export default function DemoPage() {
  const router = useRouter();
  const prefersReduced = useReducedMotion();
  const { user, loading: authLoading } = useAuth();
  const { meta: corridorMeta } = useCorridor();

  const [medicalProfile, setMedicalProfile] =
    useState<MedicalProfileIn | null>(null);
  const [useCountdown, setUseCountdown] = useState(true);
  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const [stage, setStage] = useState<DemoStage>(0);
  const [busy, setBusy] = useState<"crash" | "pothole" | "deadzone" | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [crashSummary, setCrashSummary] = useState<{
    hospitalName: string;
    bypassedName: string | null;
    etaMin: number | null;
    crashProb: number;
  } | null>(null);

  // Secondary ML test results
  const [potholeResult, setPotholeResult] =
    useState<CrashAssessmentResponse | null>(null);
  const [deadZoneEpochMin, setDeadZoneEpochMin] = useState<number | null>(null);
  const [copiedSms, setCopiedSms] = useState(false);

  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
        // ignore storage errors
      }
    });
    return () => {
      active = false;
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

  const executeCrashDemo = useCallback(async () => {
    setCountdownSec(null);
    setBusy("crash");
    setErrorMsg(null);
    setPotholeResult(null);
    setCrashSummary(null);
    setStage(1);

    try {
      const baseReq = buildHighwayCrashTelemetry(corridorMeta.defaultLang);
      const res = await pranaApi.ingestTelemetry({
        ...baseReq,
        lat: corridorMeta.crashPresets.primary.lat,
        lng: corridorMeta.crashPresets.primary.lng,
        auto_create_incident: true,
        medical_profile: medicalProfile,
      });

      if (!res.incident || !res.incident.tracking_token) {
        setStage(0);
        setErrorMsg(
          "Telemetry did not trigger a crash dispatch. Ensure FastAPI backend is running."
        );
        return;
      }

      saveMyTrackingToken(res.incident.tracking_token);
      setStage(2);
      setCrashSummary({
        hospitalName:
          res.incident.matched_hospital_name || "Equipped Trauma Hospital",
        bypassedName: res.incident.referral_trap_avoided
          ? res.incident.nearest_hospital_name
          : null,
        etaMin: res.incident.recommended_eta_minutes,
        crashProb: res.crash_probability,
      });

      // Brief visual beat so the user sees all 3 handoff stages before smooth redirect
      await new Promise((resolve) => setTimeout(resolve, 650));
      setStage(3);
      redirectTimerRef.current = setTimeout(() => {
        router.push("/responder?from=demo&qr=1");
      }, 750);
    } catch (err) {
      setStage(0);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not reach backend API on :8000 for the crash demo."
      );
    } finally {
      setBusy(null);
    }
  }, [corridorMeta, medicalProfile, router]);

  useEffect(() => {
    if (countdownSec === null) return;
    if (countdownSec <= 0) {
      const fire = setTimeout(() => {
        void executeCrashDemo();
      }, 0);
      return () => clearTimeout(fire);
    }
    const timer = setTimeout(() => {
      setCountdownSec((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [countdownSec, executeCrashDemo]);

  const handleStartClick = () => {
    setErrorMsg(null);
    if (useCountdown) {
      setCountdownSec(3);
    } else {
      void executeCrashDemo();
    }
  };

  const handleCancelCountdown = () => {
    setCountdownSec(null);
    setStage(0);
  };

  const handleTestPothole = async () => {
    setBusy("pothole");
    setErrorMsg(null);
    setPotholeResult(null);
    try {
      const baseReq = buildDeepPotholeTelemetry(corridorMeta.defaultLang);
      const res = await pranaApi.ingestTelemetry({
        ...baseReq,
        lat: corridorMeta.crashPresets.primary.lat,
        lng: corridorMeta.crashPresets.primary.lng,
      });
      setPotholeResult(res);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not reach backend API to test the pothole filter."
      );
    } finally {
      setBusy(null);
    }
  };

  const handleTestDeadZone = () => {
    setErrorMsg(null);
    setDeadZoneEpochMin(
      Math.max(0, Math.floor((Math.floor(Date.now() / 1000) - 1735689600) / 60))
    );
  };

  const deadZonePacket = useMemo<OfflineSOSEncodeResponse | null>(() => {
    if (deadZoneEpochMin === null) return null;
    return encodeOfflineSOSLocal({
      version: 2,
      lat: corridorMeta.crashPresets.primary.lat,
      lng: corridorMeta.crashPresets.primary.lng,
      severity: "CRITICAL",
      mechanism: "TWO_WHEELER_COLLISION",
      avpu: "P",
      airway_ok: true,
      heavy_bleeding: true,
      helmet_on: true,
      peak_g: 8.4,
      timestamp_epoch_min: deadZoneEpochMin,
      blood_group: medicalProfile?.blood_group ?? "UNKNOWN",
      medical_flags: medicalProfile?.surgical_red_flags ?? [],
      multi_victim: false,
    });
  }, [corridorMeta, deadZoneEpochMin, medicalProfile]);

  const copyDeadZonePacket = async () => {
    if (!deadZonePacket || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(deadZonePacket.packet_b64);
      setCopiedSms(true);
      setTimeout(() => setCopiedSms(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const staffRedirectHref =
    user?.role === "hospital_er" ? "/hospital" : "/dispatch";

  const handoffSteps = [
    {
      num: 1 as const,
      title: "8.4G Impact + Audio Verified",
      desc: "Multi-modal IMU + acoustic crunch fusion passes threshold",
    },
    {
      num: 2 as const,
      title: "108 Auto-Dispatched (PHC Trap Bypassed)",
      desc: crashSummary
        ? crashSummary.bypassedName
          ? `Bypassed ${crashSummary.bypassedName} → ${crashSummary.hospitalName}`
          : `Assigned → ${crashSummary.hospitalName}`
        : "Anti-referral routing selects trauma-ready hospital & issues tracking token",
    },
    {
      num: 3 as const,
      title: "Opening Field Aid + Victim Medical QR",
      desc: "Lands straight in /responder with your private incident & Medical QR open",
    },
  ];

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

      <main className="relative z-10 mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:py-8 space-y-5 pb-16">
        {!authLoading && user ? (
          <section className="rounded-3xl border border-[#1B2321]/14 bg-[#F2F0EA]/96 p-6 sm:p-8 shadow-[0_18px_36px_-22px_rgba(27,35,33,0.28)] space-y-4">
            <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#3B6E82]">
              <LockKey className="h-4 w-4" weight="bold" />
              <span>Public Citizen Feature Only</span>
            </div>
            <h1 className="text-xl font-extrabold text-[#1B2321]">
              Public Crash Demo is reserved for signed-out citizens
            </h1>
            <p className="text-sm text-[#4A5854] leading-relaxed">
              You are signed in as{" "}
              <strong className="text-[#1B2321]">{user.full_name}</strong> (
              <code className="font-mono text-xs">{user.role}</code>). Staff
              accounts use their dedicated operational console instead.
            </p>
            <Link
              href={staffRedirectHref}
              className="inline-flex items-center gap-2 rounded-full bg-[#1B2321] px-4 py-2 text-xs font-bold text-[#F2F0EA] hover:bg-[#2F3B38]"
            >
              <span>Return to Staff Console</span>
              <ArrowRight className="h-3.5 w-3.5" weight="bold" />
            </Link>
          </section>
        ) : (
          <>
            {/* Hero Crash Demo Trigger */}
            <section className="rounded-3xl border border-[#1B2321]/14 bg-[#F2F0EA]/96 p-6 shadow-[0_20px_44px_-24px_rgba(27,35,33,0.28)] space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 max-w-xl">
                  <div className="inline-flex items-center gap-2">
                    <span className="rounded-full bg-[#1B2321] px-2.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#F2F0EA]">
                      Public Sandbox
                    </span>
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#3B6E82]">
                      {corridorMeta.crashPresets.primary.label}
                    </span>
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1B2321]">
                    PRANA-108 Crash &amp; ML Demo
                  </h1>
                  <p className="text-sm text-[#4A5854]">
                    Simulate an automatic highway crash handoff without touching
                    real emergencies in Field Aid. Creates a private, single-unit{" "}
                    <code className="font-mono text-xs">tracking_token</code>{" "}
                    and opens Field Aid with your Victim Medical QR.
                  </p>
                </div>

                <label className="inline-flex items-center gap-2 rounded-full border border-[#1B2321]/14 bg-[#D5DDD9]/70 px-3 py-1.5 text-[11px] font-bold text-[#1B2321] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={useCountdown}
                    onChange={(e) => setUseCountdown(e.target.checked)}
                    disabled={countdownSec !== null || busy === "crash" || stage === 3}
                    className="accent-[#C96452]"
                  />
                  <span>3s Cancelable Countdown</span>
                </label>
              </div>

              {/* 3-Step Live Handoff Visualizer */}
              <div className="grid gap-2.5 sm:grid-cols-3">
                {handoffSteps.map((step) => {
                  const done = stage >= step.num;
                  const active =
                    (stage === 0 && busy === "crash" && step.num === 1) ||
                    (stage === 1 && step.num === 2) ||
                    (stage === 2 && step.num === 3);
                  return (
                    <motion.div
                      key={step.num}
                      animate={
                        prefersReduced
                          ? undefined
                          : { scale: active ? 1.02 : 1 }
                      }
                      className={`rounded-2xl border p-3.5 transition-colors ${
                        done
                          ? "border-[#447A68] bg-[#447A68]/12"
                          : active
                            ? "border-[#C96452] bg-[#C96452]/10"
                            : "border-[#1B2321]/10 bg-[#D5DDD9]/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-extrabold text-[#1B2321]">
                          STEP {step.num}/3
                        </span>
                        {done ? (
                          <CheckCircle
                            className="h-4 w-4 text-[#447A68]"
                            weight="fill"
                          />
                        ) : active ? (
                          <Lightning
                            className="h-4 w-4 text-[#C96452]"
                            weight="fill"
                          />
                        ) : null}
                      </div>
                      <div className="mt-1 text-xs font-extrabold text-[#1B2321]">
                        {step.title}
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#4A5854]">
                        {step.desc}
                      </p>
                    </motion.div>
                  );
                })}
              </div>

              {/* Countdown or Start CTA */}
              {countdownSec !== null ? (
                <div className="rounded-2xl border-2 border-[#C96452] bg-[#C96452]/10 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-mono text-[10px] font-bold uppercase text-[#9E3F2E]">
                      Starting Crash Demo in
                    </div>
                    <div className="font-mono text-3xl font-extrabold tabular-nums text-[#C96452]">
                      00:0{countdownSec}s
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void executeCrashDemo()}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#C96452] hover:bg-[#b55544] px-4 py-2 text-xs font-bold text-[#F2F0EA] cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5" weight="fill" />
                      <span>Start Now</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelCountdown}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#1B2321]/20 bg-white px-4 py-2 text-xs font-bold text-[#1B2321] hover:bg-[#D5DDD9] cursor-pointer"
                    >
                      <XCircle className="h-3.5 w-3.5" weight="bold" />
                      <span>Cancel</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={busy !== null || stage === 3}
                    onClick={handleStartClick}
                    className="flex-1 min-w-[220px] min-h-[56px] rounded-2xl bg-[#C96452] hover:bg-[#B45443] active:scale-[0.99] px-5 py-3 text-base font-extrabold text-[#F2F0EA] shadow-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Lightning className="h-5 w-5" weight="fill" />
                    <span>
                      {busy === "crash"
                        ? "Detecting & Auto-Dispatching..."
                        : stage === 3
                          ? "Opening Field Aid..."
                          : "Start Crash Demo"}
                    </span>
                  </button>
                  <Link
                    href="/responder"
                    className="min-h-[56px] rounded-2xl border border-[#1B2321]/16 bg-white/85 hover:bg-white px-4 text-xs font-bold text-[#1B2321] inline-flex items-center gap-1.5"
                  >
                    <span>Open Field Aid</span>
                    <ArrowRight className="h-3.5 w-3.5" weight="bold" />
                  </Link>
                </div>
              )}

              {medicalProfile && (
                <div className="rounded-2xl border border-[#447A68]/30 bg-[#447A68]/10 px-3.5 py-2 text-[11px] font-semibold text-[#2F5B4C] flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0" weight="fill" />
                  <span>
                    Saved Medical ID ({medicalProfile.full_name} · Blood{" "}
                    {medicalProfile.blood_group}) will be attached automatically.
                  </span>
                </div>
              )}

              {crashSummary && (
                <div className="rounded-2xl border border-[#3B6E82]/35 bg-[#D5DDD9]/70 px-4 py-3 text-xs text-[#1B2321] flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-bold">
                    <Ambulance
                      className="h-4 w-4 text-[#3B6E82]"
                      weight="bold"
                    />
                    <span>
                      Crash {(crashSummary.crashProb * 100).toFixed(0)}% verified
                      → {crashSummary.hospitalName}
                      {crashSummary.etaMin != null
                        ? ` (~${crashSummary.etaMin.toFixed(1)} min ETA)`
                        : ""}
                    </span>
                  </span>
                  <span className="font-mono text-[10px] font-bold text-[#3B6E82]">
                    Redirecting to Field Aid + Medical QR…
                  </span>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-2xl border border-[#B8843E]/55 bg-[#B8843E]/12 px-4 py-3 text-xs font-semibold text-[#8A5D20] flex items-center gap-2">
                  <WarningOctagon className="h-4 w-4 shrink-0" weight="bold" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </section>

            {/* Secondary ML & Low-Signal Tests (moved out of Field Aid) */}
            <section className="rounded-3xl border border-[#1B2321]/14 bg-[#F2F0EA]/96 p-5 shadow-[0_18px_36px_-22px_rgba(27,35,33,0.24)] space-y-4">
              <div>
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#3B6E82]">
                  Secondary ML &amp; Fallback Checks
                </div>
                <h2 className="text-base font-extrabold text-[#1B2321]">
                  Test False-Alarm Filtering &amp; 2G Dead-Zone Packet
                </h2>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleTestPothole()}
                  className="min-h-[54px] rounded-2xl border border-[#B8843E]/45 bg-[#B8843E]/14 hover:bg-[#B8843E]/24 px-4 py-3 text-sm font-bold text-[#1B2321] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <WarningOctagon
                    className="h-5 w-5 text-[#B8843E]"
                    weight="bold"
                  />
                  <span>
                    {busy === "pothole"
                      ? "Checking Filter..."
                      : "Test Deep Pothole Filter"}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={handleTestDeadZone}
                  className="min-h-[54px] rounded-2xl bg-[#1B2321] hover:bg-[#2A3532] px-4 py-3 text-sm font-bold text-[#F2F0EA] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <WifiSlash className="h-5 w-5 text-[#C9D1CE]" weight="bold" />
                  <span>Test Rural 2G Dead-Zone</span>
                </button>
              </div>

              {potholeResult && (
                <div className="rounded-2xl border-2 border-[#447A68] bg-[#447A68]/10 p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-[#2F5B4C]">
                    <CheckCircle className="h-5 w-5 text-[#447A68]" weight="fill" />
                    <span>
                      {potholeResult.pothole_rejected
                        ? "Pothole Rejected — No 108 Dispatched"
                        : `Classification: ${potholeResult.classification}`}
                    </span>
                  </div>
                  <p className="text-xs text-[#1B2321]/80">
                    {potholeResult.explanation}
                  </p>
                  <div className="font-mono text-[11px] font-bold text-[#2F5B4C] tabular-nums">
                    Crash Prob: {(potholeResult.crash_probability * 100).toFixed(1)}% ·
                    IMU: {(potholeResult.imu_score * 100).toFixed(0)}% · Audio:{" "}
                    {(potholeResult.audio_score * 100).toFixed(0)}% · Vertical:{" "}
                    {(potholeResult.kinematics.vertical_impulse_ratio * 100).toFixed(0)}%
                  </div>
                </div>
              )}

              {deadZonePacket && (
                <div className="rounded-2xl border border-[#1B2321]/18 bg-[#D5DDD9]/60 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-[#3B6E82]">
                      <QrCode className="h-4 w-4" weight="bold" />
                      <span>&lt;160B Offline SMS / QR Preview (v2)</span>
                    </div>
                    <span className="rounded-full bg-[#447A68]/18 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#2F5B4C] tabular-nums">
                      {deadZonePacket.byte_length} / 160 B
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <QrCanvas value={deadZonePacket.packet_b64} size={132} />
                    <div className="flex-1 w-full space-y-2">
                      <div className="break-all rounded-xl border border-[#1B2321]/12 bg-[#F2F0EA] p-2.5 font-mono text-xs font-bold text-[#1B2321]">
                        {deadZonePacket.packet_b64}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                        <span className="rounded-full bg-white px-2 py-0.5 font-bold text-[#1B2321]">
                          CRC-16: 0x{deadZonePacket.crc16_hex}
                        </span>
                        <span className="rounded-full bg-[#C96452]/14 px-2 py-0.5 font-bold text-[#A94938]">
                          Blood: {deadZonePacket.payload.blood_group || "UNKNOWN"}
                        </span>
                        {(deadZonePacket.payload.medical_flags ?? []).map(
                          (flag) => (
                            <span
                              key={flag}
                              className="rounded-full bg-[#1B2321] px-2 py-0.5 font-bold text-[#F2F0EA]"
                            >
                              {formatRedFlag(flag)}
                            </span>
                          )
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyDeadZonePacket()}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#1B2321]/20 bg-[#F2F0EA] hover:bg-white px-3.5 py-1.5 text-xs font-bold text-[#1B2321] cursor-pointer"
                      >
                        {copiedSms ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#447A68]" />
                            <span>Copied Packet</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" weight="bold" />
                            <span>Copy SMS Payload</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Offline BLE / LoRa IN865 Mesh Relay Simulator (Public Sandbox) */}
            <MeshRelayCard
              lat={corridorMeta.crashPresets.primary.lat}
              lng={corridorMeta.crashPresets.primary.lng}
              corridorLabel={corridorMeta.crashPresets.primary.label}
              medicalProfile={medicalProfile}
            />
          </>
        )}
      </main>
    </div>
  );
}
