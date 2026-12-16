"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Check,
  CheckCircle,
  Copy,
  Microphone,
  PhoneCall,
  Pulse,
  QrCode,
  ShieldCheck,
  SpeakerHigh,
  SpeakerSlash,
  WarningOctagon,
  WifiSlash,
  XCircle,
} from "@phosphor-icons/react";
import { CartographyBackdrop } from "@/components/ui/CartographyBackdrop";
import { CartographyNav } from "@/components/ui/CartographyNav";
import { Tilt3DCard } from "@/components/ui/Tilt3DCard";
import { QrCanvas } from "@/components/QrCanvas";
import { pranaApi } from "@/lib/api";
import { buildLocalFallbackGuidance, RESPONDER_I18N } from "@/lib/i18n";
import { encodeOfflineSOSLocal } from "@/lib/offline-sos";
import {
  buildDeepPotholeTelemetry,
  buildHighwayCrashTelemetry,
  buildRuralDeadZoneTelemetry,
} from "@/lib/scenarios";
import { usePranaWebSocket } from "@/lib/ws";
import type {
  AVPUState,
  CrashAssessmentResponse,
  IncidentOut,
  LanguageCode,
  OfflineSOSDecodeResponse,
  OfflineSOSEncodeResponse,
  TriageGuidanceOut,
} from "@/lib/types";

export default function ResponderPage() {
  const prefersReduced = useReducedMotion();
  const [lang, setLang] = useState<LanguageCode>("en");
  const t = RESPONDER_I18N[lang];

  // Live sensor state
  const [sensorsArmed, setSensorsArmed] = useState(false);
  const [sensorStatusMsg, setSensorStatusMsg] = useState<string | null>(null);
  const [liveG, setLiveG] = useState<number>(1.0);
  const [liveMicDb, setLiveMicDb] = useState<number>(-48);
  const micCleanupRef = useRef<(() => void) | null>(null);

  // Crash / Incident / Countdown state
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [assessment, setAssessment] = useState<CrashAssessmentResponse | null>(
    null
  );
  const [incident, setIncident] = useState<IncidentOut | null>(null);
  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const [dispatchLocked, setDispatchLocked] = useState(false);
  const [cancelledNotice, setCancelledNotice] = useState(false);

  // Rural Dead-Zone & Offline SOS state
  const [deadZoneMode, setDeadZoneMode] = useState(false);
  const [deadZoneEpochMin, setDeadZoneEpochMin] = useState<number>(0);
  const [copiedSms, setCopiedSms] = useState(false);
  const [decodeResult, setDecodeResult] =
    useState<OfflineSOSDecodeResponse | null>(null);

  // DR-ABC / AVPU Triage state
  const [avpu, setAvpu] = useState<AVPUState>("P");
  const [airwayOk, setAirwayOk] = useState<boolean>(true);
  const [heavyBleeding, setHeavyBleeding] = useState<boolean>(true);
  const [helmetOn, setHelmetOn] = useState<boolean>(true);
  const [triageGuidance, setTriageGuidance] =
    useState<TriageGuidanceOut | null>(null);
  const [speaking, setSpeaking] = useState(false);

  const { status: wsStatus } = usePranaWebSocket(
    useCallback(
      (env) => {
        if (!incident) return;
        if (
          env.event === "dispatch.assigned" &&
          (env.data as { incident_id?: string }).incident_id === incident.id
        ) {
          pranaApi
            .getIncidentDetail(incident.id)
            .then((d) => setIncident(d))
            .catch(() => {});
        }
      },
      [incident]
    )
  );

  // 10-second false-alarm cancel countdown
  useEffect(() => {
    if (countdownSec === null || countdownSec <= 0) return;
    const timer = setTimeout(() => {
      if (countdownSec === 1) {
        setCountdownSec(0);
        setDispatchLocked(true);
      } else {
        setCountdownSec((prev) =>
          prev !== null ? Math.max(0, prev - 1) : null
        );
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [countdownSec]);

  // Derived <160-byte offline SOS packet
  const offlinePacket = useMemo<OfflineSOSEncodeResponse | null>(() => {
    if (!deadZoneMode) return null;
    const lat = incident?.lat ?? 20.1755;
    const lng = incident?.lng ?? 85.6425;
    const severity =
      avpu === "U" || !airwayOk || heavyBleeding ? "CRITICAL" : "URGENT";

    return encodeOfflineSOSLocal({
      version: 1,
      lat,
      lng,
      severity,
      mechanism: "TWO_WHEELER_COLLISION",
      avpu,
      airway_ok: airwayOk,
      heavy_bleeding: heavyBleeding,
      helmet_on: helmetOn,
      peak_g: assessment?.kinematics?.peak_g ?? 7.6,
      timestamp_epoch_min: deadZoneEpochMin,
    });
  }, [
    deadZoneMode,
    deadZoneEpochMin,
    incident?.lat,
    incident?.lng,
    avpu,
    airwayOk,
    heavyBleeding,
    helmetOn,
    assessment?.kinematics?.peak_g,
  ]);

  useEffect(() => {
    return () => {
      if (micCleanupRef.current) micCleanupRef.current();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (!incident || incident.status === "CANCELLED") return;
    pranaApi
      .getTriage(incident.id, lang)
      .then((g) => setTriageGuidance(g))
      .catch(() => {});
  }, [lang, incident]);

  const toggleLiveSensors = async () => {
    if (sensorsArmed) {
      if (micCleanupRef.current) {
        micCleanupRef.current();
        micCleanupRef.current = null;
      }
      setSensorsArmed(false);
      setSensorStatusMsg(null);
      return;
    }

    setErrorMsg(null);
    let micStop: (() => void) | null = null;

    try {
      if (typeof window !== "undefined" && "DeviceMotionEvent" in window) {
        const dm = window.DeviceMotionEvent as unknown as {
          requestPermission?: () => Promise<"granted" | "denied">;
        };
        if (dm && typeof dm.requestPermission === "function") {
          const perm = await dm.requestPermission();
          if (perm !== "granted") {
            setSensorStatusMsg(
              "Motion permission denied — scenario triggers active."
            );
          }
        }
      }
    } catch {
      // Desktop browsers
    }

    const onMotion = (e: DeviceMotionEvent) => {
      const acc = e.accelerationIncludingGravity || e.acceleration;
      if (!acc) return;
      const ax = acc.x ?? 0;
      const ay = acc.y ?? 0;
      const az = acc.z ?? 9.81;
      const g = Math.sqrt(ax * ax + ay * ay + az * az) / 9.81;
      setLiveG(Number(g.toFixed(2)));
    };
    const hasDeviceMotion =
      typeof window !== "undefined" && "ondevicemotion" in window;
    if (hasDeviceMotion) {
      window.addEventListener("devicemotion", onMotion);
    }

    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.mediaDevices?.getUserMedia
      ) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
        });
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          src.connect(analyser);
          const buf = new Float32Array(analyser.fftSize);

          const interval = setInterval(() => {
            analyser.getFloatTimeDomainData(buf);
            let sumSq = 0;
            for (let i = 0; i < buf.length; i += 1) {
              sumSq += buf[i] * buf[i];
            }
            const rms = Math.sqrt(sumSq / buf.length);
            const db = Math.max(-60, Math.min(0, 20 * Math.log10(rms + 1e-6)));
            setLiveMicDb(Math.round(db));
          }, 180);

          micStop = () => {
            clearInterval(interval);
            stream.getTracks().forEach((tr) => tr.stop());
            ctx.close().catch(() => {});
          };
        } else {
          stream.getTracks().forEach((tr) => tr.stop());
        }
      }
    } catch {
      setSensorStatusMsg(
        "IMU armed (Mic unavailable on this device — scenario triggers active)."
      );
    }

    micCleanupRef.current = () => {
      if (hasDeviceMotion) {
        window.removeEventListener("devicemotion", onMotion);
      }
      if (micStop) micStop();
    };
    setSensorsArmed(true);
  };

  const runScenario = async (mode: "crash" | "pothole" | "deadzone") => {
    setErrorMsg(null);
    setCancelledNotice(false);
    setDecodeResult(null);

    if (mode === "deadzone") {
      setDeadZoneEpochMin(
        Math.max(0, Math.floor((Math.floor(Date.now() / 1000) - 1735689600) / 60))
      );
      setDeadZoneMode(true);
      setBusyAction("deadzone");
      const payload = buildRuralDeadZoneTelemetry(lang);
      setAssessment({
        classification: "CRASH",
        crash_probability: 0.91,
        imu_score: 0.89,
        audio_score: 0.82,
        pothole_rejected: false,
        audio_dominant_class: "crash",
        kinematics: payload.imu_features!,
        failure_flags: ["NETWORK_DEAD_ZONE_OFFLINE_FALLBACK"],
        explanation:
          "Rural 2G dead-zone active: telemetry compressed into <160-byte CRC-16 SMS/QR packet for zero-data transmission.",
        incident: null,
      });
      setBusyAction(null);
      return;
    }

    setBusyAction(mode);
    try {
      const req =
        mode === "crash"
          ? buildHighwayCrashTelemetry(lang)
          : buildDeepPotholeTelemetry(lang);
      const res = await pranaApi.ingestTelemetry(req);
      setAssessment(res);

      if (res.incident) {
        setIncident(res.incident);
        setDispatchLocked(false);
        setCountdownSec(10);
        pranaApi
          .submitTriage(res.incident.id, {
            avpu,
            airway_ok: airwayOk,
            heavy_bleeding: heavyBleeding,
            helmet_on: helmetOn,
            lang,
          })
          .then((g) => setTriageGuidance(g))
          .catch(() => {});
      } else {
        setIncident(null);
        setCountdownSec(null);
        setDispatchLocked(false);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not reach backend API. Toggle Rural 2G Dead-Zone for offline SOS."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancelCountdown = async () => {
    if (!incident) return;
    setBusyAction("cancel");
    try {
      await pranaApi.cancelIncident(incident.id);
      setCountdownSec(null);
      setDispatchLocked(false);
      setCancelledNotice(true);
      setIncident(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to cancel incident."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubmitTriage = async () => {
    if (!incident) return;
    setBusyAction("triage");
    setErrorMsg(null);
    try {
      const guidance = await pranaApi.submitTriage(incident.id, {
        avpu,
        airway_ok: airwayOk,
        heavy_bleeding: heavyBleeding,
        helmet_on: helmetOn,
        lang,
      });
      setTriageGuidance(guidance);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to sync triage with 108 ER."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDecodeTest = async () => {
    if (!offlinePacket) return;
    setBusyAction("decode");
    setErrorMsg(null);
    try {
      const decoded = await pranaApi.decodeOfflineSOS({
        packet_b64: offlinePacket.packet_b64,
        create_incident: true,
      });
      setDecodeResult(decoded);
      if (decoded.incident) {
        setIncident(decoded.incident);
        setDispatchLocked(true);
        setCountdownSec(null);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Gateway decode requires backend on :8000"
      );
    } finally {
      setBusyAction(null);
    }
  };

  const localFallback = useMemo(
    () =>
      buildLocalFallbackGuidance({
        avpu,
        airwayOk,
        heavyBleeding,
        helmetOn,
        lang,
      }),
    [avpu, airwayOk, heavyBleeding, helmetOn, lang]
  );

  const displayedSteps = triageGuidance?.steps ?? localFallback.steps;
  const voiceSummary =
    triageGuidance?.summary_voice_text ?? localFallback.summaryVoice;

  const toggleVoiceReadout = () => {
    if (
      typeof window === "undefined" ||
      !("speechSynthesis" in window) ||
      typeof SpeechSynthesisUtterance === "undefined"
    ) {
      setErrorMsg("SpeechSynthesis is not supported in this browser.");
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(voiceSummary);
    utter.lang = t.speechLang;
    utter.rate = 0.96;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const copyOfflinePayload = async () => {
    if (!offlinePacket) return;
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      return;
    }
    try {
      await navigator.clipboard.writeText(offlinePacket.packet_b64);
      setCopiedSms(true);
      setTimeout(() => setCopiedSms(false), 2000);
    } catch {
      // ignore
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
      className="relative min-h-[100dvh] flex flex-col overflow-x-hidden"
    >
      <CartographyBackdrop />
      <CartographyNav wsStatus={wsStatus} compact />

      <main className="relative z-10 mx-auto w-full max-w-2xl flex-1 px-4 py-5 space-y-5 pb-16">
        {/* Daylight Parchment Header + EN / HI / OR Switcher */}
        <section className="rounded-3xl border border-[#1B2321]/14 bg-[#F2F0EA]/96 p-5 shadow-[0_18px_36px_-22px_rgba(27,35,33,0.28)] space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#3B6E82]">
                {t.badge} · {t.corridorTag}
              </span>
              <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-[#1B2321]">
                {t.title}
              </h1>
              <p className="mt-1 text-sm text-[#1B2321]/78">{t.subtitle}</p>
            </div>

            {/* Oversized EN / HI / OR Switcher */}
            <div
              role="group"
              aria-label="Language switcher"
              className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[#1B2321]/14 bg-[#C9D1CE]/60 p-1 w-full sm:w-auto"
            >
              {(
                [
                  { code: "en", label: "EN" },
                  { code: "hi", label: "हिन्दी" },
                  { code: "or", label: "ଓଡ଼ିଆ" },
                ] as const
              ).map((item) => (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => setLang(item.code)}
                  className={`min-h-[48px] px-4 rounded-xl text-sm font-bold transition-all cursor-pointer ${
                    lang === item.code
                      ? "bg-[#1B2321] text-[#F2F0EA] shadow-sm"
                      : "text-[#1B2321]/80 hover:bg-[#F2F0EA]/70"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* 10-Second Tactile False-Alarm Cancel Countdown */}
        {incident && countdownSec !== null && !dispatchLocked && (
          <motion.section
            initial={prefersReduced ? false : { opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            aria-live="assertive"
            className="rounded-3xl border-2 border-[#C96452] bg-[#F2F0EA]/95 p-5 shadow-[0_24px_45px_-20px_rgba(201,100,82,0.4)] space-y-4"
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="font-mono text-xs font-bold uppercase tracking-wider text-[#9E3F2E]">
                  {t.cancelWindowTitle}
                </div>
                <div className="mt-1 font-mono text-4xl font-extrabold tabular-nums text-[#C96452]">
                  00:{String(countdownSec).padStart(2, "0")}s
                </div>
              </div>
              <WarningOctagon
                className="h-12 w-12 text-[#C96452] shrink-0"
                weight="light"
              />
            </div>

            <button
              type="button"
              onClick={handleCancelCountdown}
              disabled={busyAction === "cancel"}
              className="w-full min-h-[60px] rounded-2xl bg-[#C96452] hover:bg-[#B25342] active:scale-[0.98] px-5 py-3 text-base font-bold text-[#F2F0EA] shadow-sm flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <XCircle className="h-6 w-6" weight="light" />
              <span>{t.cancelBtn}</span>
            </button>
          </motion.section>
        )}

        {/* Dispatch Locked Banner */}
        {incident && dispatchLocked && (
          <section className="rounded-3xl border-2 border-[#3B6E82] bg-[#F2F0EA]/95 p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2.5 text-[#2C5566]">
              <CheckCircle className="h-6 w-6 text-[#3B6E82]" weight="fill" />
              <h2 className="text-lg font-bold">{t.dispatchLockedTitle}</h2>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-2xl border border-[#1B2321]/12 bg-[#C9D1CE]/40 p-3">
                <div className="font-mono text-[10px] font-bold uppercase text-[#1B2321]/60">
                  Trauma Hospital
                </div>
                <div className="font-bold text-[#1B2321]">
                  {incident.matched_hospital_name || "AIIMS Bhubaneswar"}
                </div>
              </div>
              <div className="rounded-2xl border border-[#1B2321]/12 bg-[#C9D1CE]/40 p-3">
                <div className="font-mono text-[10px] font-bold uppercase text-[#1B2321]/60">
                  108 ETA
                </div>
                <div className="font-mono text-lg font-extrabold tabular-nums text-[#3B6E82]">
                  {incident.recommended_eta_minutes != null
                    ? `${incident.recommended_eta_minutes.toFixed(1)} min`
                    : "En Route"}
                </div>
              </div>
            </div>
            {incident.referral_trap_avoided && (
              <div className="rounded-2xl border border-[#B8843E]/40 bg-[#B8843E]/14 px-3.5 py-2.5 text-xs font-semibold text-[#1B2321]">
                Anti-Referral Active: Bypassed {incident.nearest_hospital_name} (
                {incident.referral_trap_reason || "Lacks CT/Trauma readiness"}).
              </div>
            )}
          </section>
        )}

        {assessment?.pothole_rejected && (
          <section className="rounded-3xl border-2 border-[#447A68] bg-[#F2F0EA]/95 p-5 shadow-sm space-y-1.5">
            <div className="flex items-center gap-2 text-[#2F5B4C]">
              <CheckCircle className="h-6 w-6 text-[#447A68]" weight="fill" />
              <h2 className="text-base font-bold">{t.potholeRejectedTitle}</h2>
            </div>
            <p className="text-sm text-[#1B2321]/85">{t.potholeRejectedSub}</p>
            <div className="pt-1 font-mono text-xs text-[#2F5B4C] tabular-nums">
              IMU Score: {(assessment.imu_score * 100).toFixed(0)}% · Audio:{" "}
              {(assessment.audio_score * 100).toFixed(0)}% · Vertical Z:{" "}
              {(assessment.kinematics.vertical_impulse_ratio * 100).toFixed(0)}%
            </div>
          </section>
        )}

        {cancelledNotice && (
          <section className="rounded-2xl border border-[#1B2321]/20 bg-[#F2F0EA]/90 p-4 text-sm font-bold text-[#1B2321]">
            SOS cancelled within 10s guard window. Zero 108 fleet dispatched.
          </section>
        )}

        {errorMsg && (
          <section className="rounded-2xl border border-[#B8843E]/50 bg-[#F2F0EA]/92 p-4 text-sm font-semibold text-[#8C6229]">
            {errorMsg}
          </section>
        )}

        {/* Section 134A Good Samaritan / Rah-Veer + PM-RAHAT ₹1.5L Shield */}
        <section className="rounded-3xl border border-[#447A68]/45 bg-[#F2F0EA]/96 p-5 shadow-[0_18px_36px_-22px_rgba(68,122,104,0.3)] space-y-3">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#447A68] text-[#F2F0EA]">
              <ShieldCheck className="h-6 w-6" weight="light" />
            </div>
            <div className="space-y-1">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#447A68]">
                {t.legalLawRef}
              </div>
              <h2 className="text-base sm:text-lg font-bold text-[#1B2321]">
                {t.legalHeadline}
              </h2>
              <p className="text-sm text-[#1B2321]/80 leading-snug">
                {t.legalBody}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-[#447A68]/25 bg-[#447A68]/12 p-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-wide text-[#2F5B4C]">
                {t.pmRahatTitle}
              </div>
              <p className="text-xs text-[#1B2321]/80 mt-0.5">{t.pmRahatBody}</p>
            </div>
            <span className="shrink-0 rounded-xl bg-[#447A68] px-3 py-1.5 font-mono text-sm font-bold text-[#F2F0EA]">
              ₹1.5L
            </span>
          </div>
        </section>

        {/* STEP 1: Interactive 3D Tilt Sensor & Scenario Card */}
        <Tilt3DCard
          maxTilt={3.5}
          className="rounded-3xl border border-[#1B2321]/14 bg-[#F2F0EA]/96 p-5 shadow-[0_18px_38px_-22px_rgba(27,35,33,0.28)]"
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[#1B2321]">
                {t.sensorTitle}
              </h2>
              <button
                type="button"
                onClick={toggleLiveSensors}
                className={`min-h-[44px] rounded-full px-3.5 py-2 text-xs font-bold border transition-colors flex items-center gap-2 cursor-pointer ${
                  sensorsArmed
                    ? "border-[#3B6E82] bg-[#3B6E82]/16 text-[#2C5566]"
                    : "border-[#1B2321]/18 bg-[#C9D1CE]/50 text-[#1B2321] hover:bg-[#C9D1CE]/80"
                }`}
              >
                <Pulse className="h-4 w-4" weight="light" />
                <span>
                  {sensorsArmed ? t.liveSensorsActive : t.liveSensorsBtn}
                </span>
              </button>
            </div>

            {sensorsArmed && (
              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-[#1B2321]/12 bg-[#C9D1CE]/40 p-3">
                <div>
                  <div className="font-mono text-[10px] uppercase text-[#1B2321]/60">
                    Live IMU Resultant
                  </div>
                  <div className="font-mono text-xl font-bold tabular-nums text-[#1B2321]">
                    {liveG.toFixed(2)} G
                  </div>
                </div>
                <div>
                  <div className="font-mono text-[10px] uppercase text-[#1B2321]/60 flex items-center gap-1">
                    <Microphone className="h-3.5 w-3.5" weight="light" /> Mic
                    Peak
                  </div>
                  <div className="font-mono text-xl font-bold tabular-nums text-[#1B2321]">
                    {liveMicDb} dBFS
                  </div>
                </div>
                {sensorStatusMsg && (
                  <p className="col-span-2 text-xs text-[#1B2321]/75">
                    {sensorStatusMsg}
                  </p>
                )}
              </div>
            )}

            {/* 3 Oversized >=56px Scenario Triggers */}
            <div className="grid gap-3">
              <button
                type="button"
                onClick={() => runScenario("crash")}
                disabled={busyAction !== null}
                className="w-full min-h-[58px] rounded-2xl bg-[#C96452] hover:bg-[#B45443] active:scale-[0.98] px-5 py-3 text-base font-bold text-[#F2F0EA] shadow-sm flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
              >
                <PhoneCall className="h-5 w-5" weight="light" />
                <span>
                  {busyAction === "crash"
                    ? "Detecting & Routing..."
                    : t.simCrashBtn}
                </span>
              </button>

              <div className="grid sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => runScenario("pothole")}
                  disabled={busyAction !== null}
                  className="w-full min-h-[56px] rounded-2xl border border-[#B8843E]/45 bg-[#B8843E]/15 hover:bg-[#B8843E]/24 active:scale-[0.98] px-4 py-3 text-sm font-bold text-[#1B2321] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <WarningOctagon
                    className="h-5 w-5 text-[#B8843E] shrink-0"
                    weight="light"
                  />
                  <span>
                    {busyAction === "pothole"
                      ? "Filtering..."
                      : t.simPotholeBtn}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => runScenario("deadzone")}
                  disabled={busyAction !== null}
                  className="w-full min-h-[56px] rounded-2xl bg-[#1B2321] hover:bg-[#2A3532] active:scale-[0.98] px-4 py-3 text-sm font-bold text-[#F2F0EA] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <WifiSlash
                    className="h-5 w-5 text-[#C9D1CE] shrink-0"
                    weight="light"
                  />
                  <span>{t.simDeadZoneBtn}</span>
                </button>
              </div>
            </div>

            {/* Rural Dead-Zone Toggle */}
            <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#1B2321]/12 bg-[#C9D1CE]/40 p-3.5">
              <div>
                <div className="text-sm font-bold text-[#1B2321]">
                  {t.deadZoneToggle}
                </div>
                <div className="text-xs text-[#1B2321]/70">
                  {t.deadZoneSub}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={deadZoneMode}
                onClick={() => {
                  setDeadZoneEpochMin(
                    Math.max(
                      0,
                      Math.floor(
                        (Math.floor(Date.now() / 1000) - 1735689600) / 60
                      )
                    )
                  );
                  setDeadZoneMode((v) => !v);
                }}
                className={`min-h-[48px] min-w-[84px] rounded-xl px-4 font-mono text-xs font-bold transition-colors cursor-pointer ${
                  deadZoneMode
                    ? "bg-[#1B2321] text-[#F2F0EA]"
                    : "bg-[#F2F0EA] text-[#1B2321] border border-[#1B2321]/20"
                }`}
              >
                {deadZoneMode ? "ON (2G)" : "OFF"}
              </button>
            </div>
          </div>
        </Tilt3DCard>

        {/* Rural Dead-Zone <160B Offline SMS / QR SOS Panel */}
        {deadZoneMode && offlinePacket && (
          <section className="rounded-3xl border border-[#1B2321]/25 bg-[#F2F0EA]/95 p-5 shadow-md space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-[#3B6E82]">
                  <QrCode className="h-4 w-4" weight="light" />
                  <span>{t.offlineCardTitle}</span>
                </div>
                <p className="text-xs text-[#1B2321]/75 mt-0.5">
                  {t.offlineCardSub}
                </p>
              </div>
              <span className="rounded-full bg-[#447A68]/18 px-3 py-1 font-mono text-xs font-bold text-[#2F5B4C] tabular-nums shrink-0">
                {offlinePacket.byte_length} / 160 B
              </span>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-4 rounded-2xl border border-[#1B2321]/12 bg-[#C9D1CE]/40 p-4">
              <QrCanvas value={offlinePacket.packet_b64} size={144} />
              <div className="flex-1 w-full space-y-2.5">
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase text-[#1B2321]/60">
                    Compressed SMS Wire Packet
                  </div>
                  <div className="mt-1 break-all rounded-xl border border-[#1B2321]/14 bg-[#F2F0EA] p-2.5 font-mono text-sm font-bold text-[#1B2321]">
                    {offlinePacket.packet_b64}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-[#F2F0EA] border border-[#1B2321]/10 px-2.5 py-1.5">
                    <span className="text-[#1B2321]/65">{t.bytesLabel}: </span>
                    <span className="font-mono font-bold text-[#1B2321]">
                      {offlinePacket.byte_length} B
                    </span>
                  </div>
                  <div className="rounded-xl bg-[#F2F0EA] border border-[#1B2321]/10 px-2.5 py-1.5">
                    <span className="text-[#1B2321]/65">
                      {t.checksumLabel}:{" "}
                    </span>
                    <span className="font-mono font-bold text-[#1B2321]">
                      0x{offlinePacket.crc16_hex}
                    </span>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={copyOfflinePayload}
                    className="min-h-[48px] rounded-xl border border-[#1B2321]/20 bg-[#F2F0EA] hover:bg-white px-3 text-xs font-bold text-[#1B2321] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedSms ? (
                      <>
                        <Check className="h-4 w-4 text-[#447A68]" />
                        <span>{t.copiedLabel}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" weight="light" />
                        <span>{t.copySmsBtn}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleDecodeTest}
                    disabled={busyAction === "decode"}
                    className="min-h-[48px] rounded-xl bg-[#1B2321] hover:bg-[#2A3532] px-3 text-xs font-bold text-[#F2F0EA] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>
                      {busyAction === "decode"
                        ? "Decoding..."
                        : t.decodeTestBtn}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {decodeResult && (
              <div className="rounded-2xl border border-[#447A68]/45 bg-[#447A68]/14 p-3.5 text-xs font-semibold text-[#1B2321] space-y-1">
                <div className="font-bold text-[#2F5B4C]">
                  Gateway CRC-16 Verified (0x{decodeResult.crc16_hex}) —
                  Incident {decodeResult.incident?.id || "Decoded"}
                </div>
                <div className="font-mono">
                  Lat {decodeResult.payload.lat.toFixed(4)}, Lng{" "}
                  {decodeResult.payload.lng.toFixed(4)} · Severity:{" "}
                  {decodeResult.payload.severity} · AVPU:{" "}
                  {decodeResult.payload.avpu}
                  {decodeResult.incident?.matched_hospital_name
                    ? ` → Routed to ${decodeResult.incident.matched_hospital_name}`
                    : ""}
                </div>
              </div>
            )}
          </section>
        )}

        {/* STEP 2: Big-Button DR-ABC / AVPU Triage + Voice Readout */}
        <section className="rounded-3xl border border-[#1B2321]/14 bg-[#F2F0EA]/96 p-5 shadow-[0_18px_38px_-22px_rgba(27,35,33,0.28)] space-y-5">
          <div>
            <h2 className="text-lg font-bold text-[#1B2321]">
              {t.triageTitle}
            </h2>
            <p className="text-sm text-[#1B2321]/75">{t.triageSubtitle}</p>
          </div>

          {/* Q1: AVPU */}
          <div className="space-y-2">
            <label className="block text-sm font-bold text-[#1B2321]">
              {t.qAvpu}
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              {(["A", "V", "P", "U"] as AVPUState[]).map((code) => {
                const isSel = avpu === code;
                const isSevere = code === "U" || code === "P";
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setAvpu(code)}
                    className={`min-h-[60px] rounded-2xl border p-3 text-left transition-all active:scale-[0.98] cursor-pointer ${
                      isSel
                        ? isSevere
                          ? "border-[#C96452] bg-[#C96452]/18 text-[#1B2321]"
                          : "border-[#1B2321] bg-[#1B2321] text-[#F2F0EA]"
                        : "border-[#1B2321]/14 bg-[#C9D1CE]/40 text-[#1B2321] hover:bg-[#C9D1CE]/70"
                    }`}
                  >
                    <div className="text-sm font-bold">
                      {t.avpuLabels[code].short}
                    </div>
                    <div
                      className={`text-xs ${
                        isSel && !isSevere
                          ? "text-[#F2F0EA]/75"
                          : "text-[#1B2321]/70"
                      }`}
                    >
                      {t.avpuLabels[code].desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Q2: Breathing / Airway */}
          <div className="space-y-2">
            <span className="block text-sm font-bold text-[#1B2321]">
              {t.qAirway}
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setAirwayOk(true)}
                className={`min-h-[56px] rounded-2xl border text-base font-bold cursor-pointer active:scale-[0.98] ${
                  airwayOk
                    ? "border-[#447A68] bg-[#447A68] text-[#F2F0EA]"
                    : "border-[#1B2321]/16 bg-[#C9D1CE]/40 text-[#1B2321]"
                }`}
              >
                {t.yes}
              </button>
              <button
                type="button"
                onClick={() => setAirwayOk(false)}
                className={`min-h-[56px] rounded-2xl border text-base font-bold cursor-pointer active:scale-[0.98] ${
                  !airwayOk
                    ? "border-[#C96452] bg-[#C96452] text-[#F2F0EA]"
                    : "border-[#1B2321]/16 bg-[#C9D1CE]/40 text-[#1B2321]"
                }`}
              >
                {t.no}
              </button>
            </div>
          </div>

          {/* Q3: Heavy Bleeding */}
          <div className="space-y-2">
            <span className="block text-sm font-bold text-[#1B2321]">
              {t.qBleeding}
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setHeavyBleeding(true)}
                className={`min-h-[56px] rounded-2xl border text-base font-bold cursor-pointer active:scale-[0.98] ${
                  heavyBleeding
                    ? "border-[#C96452] bg-[#C96452] text-[#F2F0EA]"
                    : "border-[#1B2321]/16 bg-[#C9D1CE]/40 text-[#1B2321]"
                }`}
              >
                {t.yes}
              </button>
              <button
                type="button"
                onClick={() => setHeavyBleeding(false)}
                className={`min-h-[56px] rounded-2xl border text-base font-bold cursor-pointer active:scale-[0.98] ${
                  !heavyBleeding
                    ? "border-[#447A68] bg-[#447A68] text-[#F2F0EA]"
                    : "border-[#1B2321]/16 bg-[#C9D1CE]/40 text-[#1B2321]"
                }`}
              >
                {t.no}
              </button>
            </div>
          </div>

          {/* Q4: Helmet / Spinal */}
          <div className="space-y-2">
            <span className="block text-sm font-bold text-[#1B2321]">
              {t.qHelmet}
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setHelmetOn(true)}
                className={`min-h-[56px] rounded-2xl border text-base font-bold cursor-pointer active:scale-[0.98] ${
                  helmetOn
                    ? "border-[#B8843E] bg-[#B8843E] text-[#F2F0EA]"
                    : "border-[#1B2321]/16 bg-[#C9D1CE]/40 text-[#1B2321]"
                }`}
              >
                {t.yes}
              </button>
              <button
                type="button"
                onClick={() => setHelmetOn(false)}
                className={`min-h-[56px] rounded-2xl border text-base font-bold cursor-pointer active:scale-[0.98] ${
                  !helmetOn
                    ? "border-[#1B2321] bg-[#1B2321] text-[#F2F0EA]"
                    : "border-[#1B2321]/16 bg-[#C9D1CE]/40 text-[#1B2321]"
                }`}
              >
                {t.no}
              </button>
            </div>
          </div>

          {/* Sync + Voice Readout */}
          <div className="grid sm:grid-cols-2 gap-3 pt-1">
            {incident && (
              <button
                type="button"
                onClick={handleSubmitTriage}
                disabled={busyAction === "triage"}
                className="min-h-[56px] rounded-2xl bg-[#1B2321] hover:bg-[#2A3532] px-4 text-sm font-bold text-[#F2F0EA] cursor-pointer"
              >
                {busyAction === "triage" ? "Syncing..." : t.submitTriageBtn}
              </button>
            )}

            <button
              type="button"
              onClick={toggleVoiceReadout}
              className={`min-h-[56px] rounded-2xl border px-4 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer ${
                incident ? "" : "sm:col-span-2"
              } ${
                speaking
                  ? "border-[#C96452] bg-[#C96452]/16 text-[#9E3F2E]"
                  : "border-[#3B6E82] bg-[#3B6E82]/14 text-[#1B2321] hover:bg-[#3B6E82]/22"
              }`}
            >
              {speaking ? (
                <>
                  <SpeakerSlash className="h-5 w-5" weight="light" />
                  <span>{t.voiceStopBtn}</span>
                </>
              ) : (
                <>
                  <SpeakerHigh className="h-5 w-5" weight="light" />
                  <span>{t.voiceReadBtn}</span>
                </>
              )}
            </button>
          </div>

          {/* Ordered Tailored Stabilization Cards */}
          <div className="space-y-3 pt-3 border-t border-[#1B2321]/12">
            {displayedSteps.map((step) => (
              <div
                key={step.order}
                className="rounded-2xl border border-[#1B2321]/12 bg-[#C9D1CE]/35 p-4 space-y-1.5"
              >
                <div className="text-base font-bold text-[#1B2321]">
                  {step.title}
                </div>
                <p className="text-sm text-[#1B2321]/82 leading-relaxed">
                  {step.instruction}
                </p>
                {step.critical_warning && (
                  <div className="rounded-xl bg-[#C96452]/18 border border-[#C96452]/35 px-3 py-2 text-xs font-bold text-[#8B2F21]">
                    WARNING: {step.critical_warning}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
