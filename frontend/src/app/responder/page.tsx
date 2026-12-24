"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import {
  Ambulance,
  ArrowRight,
  Check,
  CheckCircle,
  Copy,
  IdentificationCard,
  Microphone,
  PhoneCall,
  Pulse,
  QrCode,
  ShieldCheck,
  SpeakerHigh,
  SpeakerSlash,
  Users,
  WarningOctagon,
  XCircle,
} from "@phosphor-icons/react";
import { CartographyBackdrop } from "@/components/ui/CartographyBackdrop";
import { CartographyNav } from "@/components/ui/CartographyNav";
import { IncidentLifecycleStrip } from "@/components/ui/IncidentLifecycleStrip";
import { Tilt3DCard } from "@/components/ui/Tilt3DCard";
import { QrCanvas } from "@/components/QrCanvas";
import {
  CrashMedicalQrModal,
  MedicalProfileModal,
} from "@/components/ResponderMedicalModal";
import { useCorridor } from "@/lib/corridor";
import { getMyTrackingToken, saveMyTrackingToken } from "@/lib/tracking";
import { pranaApi } from "@/lib/api";
import { formatRedFlag, formatVehicleType } from "@/lib/format";
import { buildLocalFallbackGuidance, RESPONDER_I18N } from "@/lib/i18n";
import { encodeOfflineSOSLocal } from "@/lib/offline-sos";
import { usePranaWebSocket } from "@/lib/ws";
import type {
  AVPUState,
  BloodGroup,
  EmergencyContactIn,
  IncidentLifecycleOut,
  IncidentOut,
  LanguageCode,
  MedicalProfileIn,
  OfflineSOSDecodeResponse,
  OfflineSOSEncodeResponse,
  TriageGuidanceOut,
  VehicleType,
} from "@/lib/types";

const PROFILE_STORAGE_KEY = "prana108_medical_profile_v3";
const PROFILE_SKIP_KEY = "prana108_medical_setup_dismissed_v3";

export default function ResponderPage() {
  const prefersReduced = useReducedMotion();
  const { meta: corridorMeta } = useCorridor();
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
  const [incident, setIncident] = useState<IncidentOut | null>(null);
  const [lifecycle, setLifecycle] = useState<IncidentLifecycleOut | null>(null);
  const [countdownSec, setCountdownSec] = useState<number | null>(null);
  const [dispatchLocked, setDispatchLocked] = useState(false);
  const [cancelledNotice, setCancelledNotice] = useState(false);
  const [demoNotice, setDemoNotice] = useState(false);
  const autoOpenedQrRef = useRef(false);

  // Rural Dead-Zone & Offline SOS state
  const [deadZoneMode, setDeadZoneMode] = useState(false);
  const [deadZoneEpochMin, setDeadZoneEpochMin] = useState<number>(0);
  const [copiedSms, setCopiedSms] = useState(false);
  const [decodeResult, setDecodeResult] =
    useState<OfflineSOSDecodeResponse | null>(null);

  // DR-ABC / AVPU Triage + Multi-Victim / Vehicle state
  const [avpu, setAvpu] = useState<AVPUState>("P");
  const [airwayOk, setAirwayOk] = useState<boolean>(true);
  const [heavyBleeding, setHeavyBleeding] = useState<boolean>(true);
  const [helmetOn, setHelmetOn] = useState<boolean>(true);
  const [victimCount, setVictimCount] = useState<number>(1);
  const [vehicleType, setVehicleType] = useState<VehicleType>("TWO_WHEELER");
  const [triageGuidance, setTriageGuidance] =
    useState<TriageGuidanceOut | null>(null);
  const [triageSentPopup, setTriageSentPopup] =
    useState<TriageGuidanceOut | null>(null);
  const [speaking, setSpeaking] = useState(false);

  // Medical ID & Contacts + Auto QR Pop-up (v3)
  const [medicalProfile, setMedicalProfile] =
    useState<MedicalProfileIn | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [isFirstTimePrompt, setIsFirstTimePrompt] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [busyNotify, setBusyNotify] = useState(false);

  // Hydrate saved Medical ID (localStorage) + active incident via tracking_token
  useEffect(() => {
    const timer = setTimeout(() => {
      if (typeof window === "undefined") return;
      const params = new URLSearchParams(window.location.search);
      const fromDemo = params.get("from") === "demo";
      const openQr = params.get("qr") === "1";

      try {
        const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as MedicalProfileIn;
          setMedicalProfile(parsed);
        } else {
          const skipped = window.localStorage.getItem(PROFILE_SKIP_KEY);
          if (!skipped && !openQr) {
            setIsFirstTimePrompt(true);
            setProfileModalOpen(true);
          }
        }
      } catch {
        // ignore localStorage read errors
      }

      const savedToken = getMyTrackingToken();
      if (savedToken) {
        pranaApi
          .trackIncident(savedToken)
          .then((data) => {
            if (!data.incident || data.incident.status === "CANCELLED") {
              if (data.incident?.status === "CANCELLED") {
                saveMyTrackingToken(null);
              }
              return;
            }
            setIncident(data.incident);
            setDispatchLocked(true);
            setVictimCount(data.incident.victim_count || 1);
            if (
              data.incident.vehicle_type === "TWO_WHEELER" ||
              data.incident.vehicle_type === "CAR" ||
              data.incident.vehicle_type === "HEAVY_VEHICLE"
            ) {
              setVehicleType(data.incident.vehicle_type);
            }
            if (fromDemo) {
              setDemoNotice(true);
            }
            if (openQr && !autoOpenedQrRef.current) {
              autoOpenedQrRef.current = true;
              setQrModalOpen(true);
              window.history.replaceState({}, "", window.location.pathname);
            }
          })
          .catch(() => {
            // Token expired/invalid on server — clear quietly
            saveMyTrackingToken(null);
          });
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const { status: wsStatus } = usePranaWebSocket(
    useCallback(
      (env) => {
        if (!incident) return;
        if (
          env.event === "dispatch.assigned" &&
          (env.data as { incident_id?: string }).incident_id === incident.id
        ) {
          pranaApi
            .getIncidentDetail(incident.id, incident.tracking_token)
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
        setQrModalOpen(true);
      } else {
        setCountdownSec((prev) =>
          prev !== null ? Math.max(0, prev - 1) : null
        );
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [countdownSec]);

  // Derived <160-byte offline SOS packet (v2 31B with 1-byte Medical & Multi-Victim bitfield)
  const offlinePacket = useMemo<OfflineSOSEncodeResponse | null>(() => {
    if (!deadZoneMode) return null;
    const lat = incident?.lat ?? 20.1755;
    const lng = incident?.lng ?? 85.6425;
    const severity =
      avpu === "U" || !airwayOk || heavyBleeding ? "CRITICAL" : "URGENT";

    return encodeOfflineSOSLocal({
      version: 2,
      lat,
      lng,
      severity,
      mechanism: "TWO_WHEELER_COLLISION",
      avpu,
      airway_ok: airwayOk,
      heavy_bleeding: heavyBleeding,
      helmet_on: helmetOn,
      peak_g: 7.6,
      timestamp_epoch_min: deadZoneEpochMin,
      blood_group: medicalProfile?.blood_group ?? "UNKNOWN",
      medical_flags: medicalProfile?.surgical_red_flags ?? [],
      multi_victim: victimCount >= 2,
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
    medicalProfile?.blood_group,
    medicalProfile?.surgical_red_flags,
    victimCount,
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
      .getTriage(incident.id, lang, incident.tracking_token)
      .then((g) => setTriageGuidance(g))
      .catch(() => {});
  }, [lang, incident]);

  useEffect(() => {
    const incId = incident?.id;
    const tok = incident?.tracking_token ?? getMyTrackingToken();
    if (!incId || !tok || incident?.status === "CANCELLED") return;
    let cancelled = false;
    const fetchLc = () => {
      pranaApi
        .getIncidentLifecycle(incId, tok)
        .then((lc) => {
          if (!cancelled) setLifecycle(lc);
        })
        .catch(() => {});
    };
    fetchLc();
    const timer = setInterval(fetchLc, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [incident?.id, incident?.tracking_token, incident?.status]);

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
        "Motion sensor armed (Mic unavailable on this device — use Report Crash & Call 108 below)."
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

  const handleReportCrash = async () => {
    setErrorMsg(null);
    setCancelledNotice(false);
    setDemoNotice(false);
    setDecodeResult(null);
    setBusyAction("report");

    try {
      const computedSeverity =
        avpu === "U" || !airwayOk || heavyBleeding
          ? "CRITICAL"
          : avpu === "P"
            ? "URGENT"
            : "MODERATE";
      const created = await pranaApi.createIncident({
        lat: corridorMeta.crashPresets.primary.lat,
        lng: corridorMeta.crashPresets.primary.lng,
        severity: computedSeverity,
        mechanism:
          vehicleType === "TWO_WHEELER"
            ? "TWO_WHEELER_COLLISION"
            : "HIGHWAY_HIGH_SPEED",
        avpu,
        airway_ok: airwayOk,
        heavy_bleeding: heavyBleeding,
        helmet_on: helmetOn,
        lang,
        victim_count: victimCount,
        vehicle_type: vehicleType,
        blood_group: medicalProfile?.blood_group ?? "UNKNOWN",
        pre_op_red_flags: medicalProfile?.surgical_red_flags ?? [],
        abha_id: medicalProfile?.abha_id ?? null,
        medical_profile: medicalProfile,
      });

      setIncident(created);
      saveMyTrackingToken(created.tracking_token);
      setDispatchLocked(false);
      setCountdownSec(10);

      pranaApi
        .submitTriage(created.id, {
          avpu,
          airway_ok: airwayOk,
          heavy_bleeding: heavyBleeding,
          helmet_on: helmetOn,
          lang,
        })
        .then((g) => setTriageGuidance(g))
        .catch(() => {});
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Could not reach backend API. Toggle Rural 2G Dead-Zone for offline SMS/QR SOS."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancelCountdown = async () => {
    if (!incident) return;
    setBusyAction("cancel");
    try {
      await pranaApi.cancelIncident(incident.id, incident.tracking_token);
      saveMyTrackingToken(null);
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

  useEffect(() => {
    if (!triageSentPopup) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTriageSentPopup(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [triageSentPopup]);

  const handleSubmitTriage = async () => {
    if (!incident) return;
    setBusyAction("triage");
    setErrorMsg(null);
    try {
      const guidance = await pranaApi.submitTriage(
        incident.id,
        {
          avpu,
          airway_ok: airwayOk,
          heavy_bleeding: heavyBleeding,
          helmet_on: helmetOn,
          lang,
          victim_count: victimCount,
          vehicle_type: vehicleType,
        },
        incident.tracking_token
      );
      setTriageGuidance(guidance);
      setIncident((prev) =>
        prev
          ? { ...prev, victim_count: victimCount, vehicle_type: vehicleType }
          : prev
      );
      setTriageSentPopup(guidance);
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
        saveMyTrackingToken(decoded.incident.tracking_token);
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
        window.localStorage.setItem(PROFILE_SKIP_KEY, "1");
      }
      setMedicalProfile(persisted);
      setIsFirstTimePrompt(false);
      setProfileModalOpen(false);
      setSavingProfile(false);
    }
  };

  const handleSkipFirstTimeSetup = () => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(PROFILE_SKIP_KEY, "1");
    }
    setIsFirstTimePrompt(false);
    setProfileModalOpen(false);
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
      medical_notes: payload.medicalSummary || medicalProfile?.medical_notes || "",
      contacts: mergedContacts,
      auto_alert_contacts: true,
    };
    if (typeof window !== "undefined") {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(nextLocal));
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
      const flags =
        incident.pre_op_red_flags?.length
          ? incident.pre_op_red_flags.join(",")
          : (medicalProfile?.surgical_red_flags ?? []).join(",");
      return `${incident.offline_packet_b64}|ID:${incident.id}|BG:${bg}|FLAGS:${flags || "NONE"}|ABHA:${incident.abha_id || medicalProfile?.abha_id || "NONE"}`;
    }
    return (
      offlinePacket?.packet_b64 ||
      `PRANA108|BG:${medicalProfile?.blood_group || "UNKNOWN"}|FLAGS:${(medicalProfile?.surgical_red_flags ?? []).join(",") || "NONE"}`
    );
  }, [incident, medicalProfile, offlinePacket]);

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

            {/* Oversized EN / HI / OR / TE Switcher */}
            <div
              role="group"
              aria-label="Language switcher"
              className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-2xl border border-[#1B2321]/14 bg-[#C9D1CE]/60 p-1 w-full sm:w-auto"
            >
              {(
                [
                  { code: "en", label: "EN" },
                  { code: "hi", label: "हिन्दी" },
                  { code: "or", label: "ଓଡ଼ିଆ" },
                  { code: "te", label: "తెలుగు" },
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
            <button
              type="button"
              onClick={() => {
                setIsFirstTimePrompt(false);
                setProfileModalOpen(true);
              }}
              className="w-full flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#3B6E82]/35 bg-[#D5DDD9]/75 hover:bg-[#D5DDD9] px-4 py-2.5 text-left transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 text-xs font-extrabold text-[#1B2321]">
                <IdentificationCard
                  className="h-4 w-4 text-[#C96452]"
                  weight="bold"
                />
                <span>
                  {medicalProfile
                    ? `My Medical ID: ${medicalProfile.full_name} · Blood ${medicalProfile.blood_group}`
                    : "My Medical ID & ICE Contacts (Not Set Up)"}
                </span>
              </span>
              <span className="rounded-full bg-[#1B2321] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#F2F0EA]">
                {medicalProfile
                  ? `${medicalProfile.contacts.length} ICE · Edit`
                  : "Set Up Now"}
              </span>
            </button>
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

            <div className="grid sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleCancelCountdown}
                disabled={busyAction === "cancel"}
                className="w-full min-h-[60px] rounded-2xl bg-[#C96452] hover:bg-[#B25342] active:scale-[0.98] px-5 py-3 text-base font-bold text-[#F2F0EA] shadow-sm flex items-center justify-center gap-2.5 cursor-pointer"
              >
                <XCircle className="h-6 w-6" weight="light" />
                <span>{t.cancelBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCountdownSec(0);
                  setDispatchLocked(true);
                  setQrModalOpen(true);
                }}
                className="w-full min-h-[60px] rounded-2xl bg-[#1B2321] hover:bg-[#2A3532] px-5 py-3 text-sm font-bold text-[#F2F0EA] flex items-center justify-center gap-2 cursor-pointer"
              >
                <QrCode className="h-5 w-5" weight="bold" />
                <span>Confirm Crash &amp; Open Medical QR</span>
              </button>
            </div>
          </motion.section>
        )}

        {/* Dispatch Locked Banner */}
        {incident && dispatchLocked && (
          <section className="rounded-3xl border-2 border-[#3B6E82] bg-[#F2F0EA]/96 p-5 shadow-sm space-y-3">
            {demoNotice && (
              <div className="rounded-xl border border-[#447A68]/30 bg-[#447A68]/12 px-3 py-1.5 font-mono text-[10px] font-bold text-[#2F5B4C]">
                DEMO HANDOFF COMPLETE · 108 auto-dispatched &amp; linked to your
                private tracking code.
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 text-[#2C5566]">
                <CheckCircle className="h-6 w-6 text-[#3B6E82]" weight="fill" />
                <h2 className="text-lg font-bold">{t.dispatchLockedTitle}</h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/dispatch"
                  className="rounded-full bg-[#1B2321] hover:bg-[#2F3B38] px-3.5 py-1.5 font-mono text-xs font-extrabold text-[#F2F0EA] inline-flex items-center gap-1.5"
                >
                  <Ambulance className="h-4 w-4" weight="bold" />
                  <span>Track Assigned 108</span>
                  <ArrowRight className="h-3.5 w-3.5" weight="bold" />
                </Link>
                <button
                  type="button"
                  onClick={() => setQrModalOpen(true)}
                  className="rounded-full bg-[#C96452] hover:bg-[#b55544] px-3.5 py-1.5 font-mono text-xs font-extrabold text-[#F2F0EA] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <QrCode className="h-4 w-4" weight="bold" />
                  <span>Victim Medical QR</span>
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-2xl border border-[#1B2321]/12 bg-[#C9D1CE]/40 p-3">
                <div className="font-mono text-[10px] font-bold uppercase text-[#1B2321]/60">
                  Trauma Hospital
                </div>
                <div className="font-bold text-[#1B2321]">
                  {incident.matched_hospital_name || "Assigned Trauma ER"}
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
            <IncidentLifecycleStrip
              lifecycle={lifecycle}
              incidentId={incident.id}
              compact
            />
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
                    Impact Force (G-Force)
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

            {/* Victim Count + Vehicle Type Selectors (Multi-Victim & Ambulance Dispatch) */}
            <div className="grid sm:grid-cols-2 gap-3 rounded-2xl border border-[#1B2321]/12 bg-[#D5DDD9]/55 p-3.5">
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-[#4A5854]">
                  <Users className="h-3.5 w-3.5 text-[#C96452]" weight="bold" />
                  <span>Number of Victims</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { count: 1, label: "1 Victim" },
                    { count: 2, label: "2 Victims" },
                    { count: 3, label: "3+ Multi" },
                  ].map((opt) => (
                    <button
                      key={opt.count}
                      type="button"
                      onClick={() => setVictimCount(opt.count)}
                      className={`min-h-[42px] rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                        victimCount === opt.count
                          ? "border-[#C96452] bg-[#C96452] text-[#F2F0EA]"
                          : "border-[#1B2321]/14 bg-[#F2F0EA] text-[#1B2321]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="font-mono text-[10px] font-bold uppercase text-[#4A5854]">
                  Vehicle Involved
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { code: "TWO_WHEELER", label: "2-Wheeler" },
                      { code: "CAR", label: "Car" },
                      { code: "HEAVY_VEHICLE", label: "Truck" },
                    ] as const
                  ).map((v) => (
                    <button
                      key={v.code}
                      type="button"
                      onClick={() => setVehicleType(v.code)}
                      className={`min-h-[42px] rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                        vehicleType === v.code
                          ? "border-[#1B2321] bg-[#1B2321] text-[#F2F0EA]"
                          : "border-[#1B2321]/14 bg-[#F2F0EA] text-[#1B2321]"
                      }`}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Single Real Bystander Action: Report Crash & Call 108 */}
            <div className="grid gap-2.5">
              {!incident ? (
                <button
                  type="button"
                  onClick={() => void handleReportCrash()}
                  disabled={busyAction !== null}
                  className="w-full min-h-[58px] rounded-2xl bg-[#C96452] hover:bg-[#B45443] active:scale-[0.98] px-5 py-3 text-base font-bold text-[#F2F0EA] shadow-sm flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
                >
                  <PhoneCall className="h-5 w-5" weight="fill" />
                  <span>
                    {busyAction === "report"
                      ? "Dispatching 108 Ambulance..."
                      : "Report Crash & Call 108"}
                  </span>
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2.5">
                  <Link
                    href="/dispatch"
                    className="flex-1 min-w-[200px] min-h-[54px] rounded-2xl bg-[#3B6E82] hover:bg-[#315D6E] px-5 py-3 text-sm font-extrabold text-[#F2F0EA] inline-flex items-center justify-center gap-2"
                  >
                    <Ambulance className="h-5 w-5" weight="fill" />
                    <span>Track Assigned 108</span>
                    <ArrowRight className="h-4 w-4" weight="bold" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setQrModalOpen(true)}
                    className="min-h-[54px] rounded-2xl bg-[#C96452] hover:bg-[#B45443] px-4 py-3 text-sm font-bold text-[#F2F0EA] inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <QrCode className="h-5 w-5" weight="bold" />
                    <span>Open Medical QR</span>
                  </button>
                </div>
              )}
              {incident && (
                <p className="text-[11px] text-[#4A5854]">
                  Victim count, vehicle type, triage &amp; Medical ID updates
                  sync directly to this active incident (
                  <code className="font-mono">{incident.id}</code>) when you tap{" "}
                  <strong>Update Triage</strong>.
                </p>
              )}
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
                <p className="text-[11px] font-mono font-semibold text-[#8A5D20] mt-1">
                  Channel limits: SMS needs cellular signal · QR needs a nearby scanner · BLE/LoRa needs a reachable gateway.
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
                      {offlinePacket.byte_length} B (v2 Medical)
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

                {/* Decoded 1-Byte Medical & Multi-Victim Flags Preview */}
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#C96452]/30 bg-[#F2F0EA] px-3 py-2 text-[11px] font-mono">
                  <span className="font-bold text-[#A94938]">
                    1-BYTE MEDICAL BITFIELD:
                  </span>
                  <span className="rounded-full bg-[#C96452]/15 px-2 py-0.5 font-bold text-[#A94938]">
                    Blood: {offlinePacket.payload.blood_group || "UNKNOWN"}
                  </span>
                  {offlinePacket.payload.multi_victim && (
                    <span className="rounded-full bg-[#B8843E]/18 px-2 py-0.5 font-bold text-[#8A5D20]">
                      MULTI-VICTIM ({victimCount})
                    </span>
                  )}
                  {(offlinePacket.payload.medical_flags ?? []).map((flag) => (
                    <span
                      key={flag}
                      className="rounded-full bg-[#1B2321] px-2 py-0.5 font-bold text-[#F2F0EA]"
                    >
                      {formatRedFlag(flag)}
                    </span>
                  ))}
                  <span className="text-[#4A5854]">
                    · {formatVehicleType(vehicleType)}
                  </span>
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
                  {decodeResult.payload.lng.toFixed(4)} · Blood:{" "}
                  {decodeResult.blood_group} · Multi-Victim:{" "}
                  {decodeResult.multi_victim ? "YES" : "NO"}
                  {decodeResult.medical_flags.length > 0
                    ? ` · Flags: ${decodeResult.medical_flags.map(formatRedFlag).join(", ")}`
                    : ""}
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

      <MedicalProfileModal
        key={`${profileModalOpen}-${medicalProfile?.id ?? "new"}`}
        open={profileModalOpen}
        isFirstTime={isFirstTimePrompt}
        initialProfile={medicalProfile}
        saving={savingProfile}
        onSave={handleSaveProfile}
        onSkip={handleSkipFirstTimeSetup}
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

      {/* Triage Sent Confirmation Pop-up */}
      {triageSentPopup && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="triage-sent-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1B2321]/55 backdrop-blur-[3px] p-4"
          onClick={() => setTriageSentPopup(null)}
        >
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-[#447A68]/40 bg-[#F2F0EA] p-6 shadow-[0_28px_60px_-20px_rgba(27,35,33,0.45)] space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#447A68] text-[#F2F0EA]">
                  <CheckCircle className="h-7 w-7" weight="fill" />
                </div>
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#447A68]">
                    Synced Live · PRANA-108
                  </div>
                  <h3
                    id="triage-sent-title"
                    className="text-lg font-extrabold text-[#1B2321]"
                  >
                    Triage Update Sent!
                  </h3>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close popup"
                onClick={() => setTriageSentPopup(null)}
                className="rounded-full p-1.5 text-[#4A5854] hover:bg-[#1B2321]/10 cursor-pointer"
              >
                <XCircle className="h-5 w-5" weight="bold" />
              </button>
            </div>

            <p className="text-sm text-[#4A5854] leading-relaxed">
              Your updated victim triage has been sent to the{" "}
              <strong className="text-[#1B2321]">108 ambulance crew</strong> and{" "}
              <strong className="text-[#1B2321]">
                {incident?.matched_hospital_name || "assigned Trauma ER"}
              </strong>
              .
            </p>

            <div className="grid grid-cols-2 gap-2 rounded-2xl border border-[#1B2321]/10 bg-[#D5DDD9]/65 p-3.5 text-xs">
              <div>
                <div className="font-mono text-[10px] uppercase text-[#4A5854]">
                  Severity
                </div>
                <div className="mt-0.5 font-mono font-extrabold text-[#C96452]">
                  {triageSentPopup.computed_severity}
                </div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase text-[#4A5854]">
                  Response (AVPU)
                </div>
                <div className="mt-0.5 font-bold text-[#1B2321]">
                  {avpu} · {t.avpuLabels[avpu].short}
                </div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase text-[#4A5854]">
                  Breathing / Airway
                </div>
                <div className="mt-0.5 font-bold text-[#1B2321]">
                  {airwayOk ? "Clear / Breathing" : "Blocked / Urgent"}
                </div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase text-[#4A5854]">
                  Heavy Bleeding
                </div>
                <div className="mt-0.5 font-bold text-[#1B2321]">
                  {heavyBleeding ? "Yes — Control Active" : "No"}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="font-mono text-[10px] text-[#4A5854]">
                Ref: {triageSentPopup.incident_id} · Helmet:{" "}
                {helmetOn ? "ON (Do Not Remove)" : "OFF"}
              </span>
              <button
                type="button"
                onClick={() => setTriageSentPopup(null)}
                className="rounded-full bg-[#1B2321] hover:bg-[#2F3B38] px-5 py-2 text-xs font-bold text-[#F2F0EA] cursor-pointer"
              >
                Done
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
