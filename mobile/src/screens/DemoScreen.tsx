import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { QrCodeSvg } from "../components/QrCodeSvg";
import { CheckCircleIcon, WifiOffIcon, ZapIcon } from "../components/Icons";
import type { CorridorMeta } from "../lib/corridors";
import { encodeOfflineSOSLocal } from "../lib/offlineSos";
import {
  buildDeepPotholeTelemetry,
  buildHighwayCrashTelemetry,
} from "../lib/scenarios";
import { COLORS, RADII } from "../theme/tokens";
import type {
  CrashAssessmentResponse,
  IncidentOut,
  LanguageCode,
  MedicalProfileIn,
  TelemetryIngestRequest,
} from "../types/contracts";

interface DemoScreenProps {
  corridor: CorridorMeta;
  lang: LanguageCode;
  profile: MedicalProfileIn | null;
  onIngestTelemetry: (
    payload: TelemetryIngestRequest
  ) => Promise<CrashAssessmentResponse>;
  onCrashDispatched: (incident: IncidentOut) => void;
}

export function DemoScreen({
  corridor,
  lang,
  profile,
  onIngestTelemetry,
  onCrashDispatched,
}: DemoScreenProps) {
  const [stage, setStage] = useState<0 | 1 | 2 | 3>(0);
  const [useCountdown, setUseCountdown] = useState(true);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [busy, setBusy] = useState<"crash" | "pothole" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pothole, setPothole] = useState<CrashAssessmentResponse | null>(null);
  const [deadZoneEpoch, setDeadZoneEpoch] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  const runCrashDemo = useCallback(async () => {
    setCountdown(null);
    setBusy("crash");
    setError(null);
    setPothole(null);
    setStage(1);
    try {
      const payload = buildHighwayCrashTelemetry(lang, corridor.primaryCrash);
      const res = await onIngestTelemetry({
        ...payload,
        medical_profile: profile,
      });
      if (!res.incident || !res.incident.tracking_token) {
        setStage(0);
        setError("Impact did not trigger a dispatch. Check backend status.");
        return;
      }
      setStage(2);
      setTimeout(() => {
        setStage(3);
        onCrashDispatched(res.incident!);
      }, 650);
    } catch (err) {
      setStage(0);
      setError(
        err instanceof Error ? err.message : "Could not reach PRANA-108 server."
      );
    } finally {
      setBusy(null);
    }
  }, [corridor, lang, onCrashDispatched, onIngestTelemetry, profile]);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      void runCrashDemo();
      return;
    }
    const t = setTimeout(() => setCountdown((c) => (c !== null ? c - 1 : null)), 1000);
    return () => clearTimeout(t);
  }, [countdown, runCrashDemo]);

  const handlePothole = async () => {
    setBusy("pothole");
    setError(null);
    setPothole(null);
    try {
      const res = await onIngestTelemetry(
        buildDeepPotholeTelemetry(lang, corridor.primaryCrash)
      );
      setPothole(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not test filter.");
    } finally {
      setBusy(null);
    }
  };

  const deadZonePacket = useMemo(() => {
    if (deadZoneEpoch === null) return null;
    return encodeOfflineSOSLocal({
      version: 2,
      lat: corridor.primaryCrash.lat,
      lng: corridor.primaryCrash.lng,
      severity: "CRITICAL",
      mechanism: "TWO_WHEELER_COLLISION",
      avpu: "P",
      airway_ok: true,
      heavy_bleeding: true,
      helmet_on: true,
      peak_g: 8.4,
      timestamp_epoch_min: deadZoneEpoch,
      blood_group: profile?.blood_group ?? "UNKNOWN",
      medical_flags: profile?.surgical_red_flags ?? [],
      multi_victim: false,
    });
  }, [corridor, deadZoneEpoch, profile]);

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <View style={styles.headRow}>
          <Text style={styles.badge}>PUBLIC SANDBOX</Text>
          <Text style={styles.corridor}>{corridor.shortLabel}</Text>
        </View>
        <Text style={styles.title}>Crash &amp; ML Demo</Text>
        <Text style={styles.body}>
          Simulate a real highway crash handoff without mixing demo triggers
          into Field Aid. Automatically dispatches a private 108 and opens Field
          Aid with your Victim Medical QR.
        </Text>

        {/* 3-Step Handoff Visualizer */}
        <View style={{ gap: 8 }}>
          {[
            { n: 1, t: "8.4G Impact + Audio Verified", d: "IMU + sound fusion" },
            { n: 2, t: "108 Auto-Dispatched", d: "PHC trap bypassed cleanly" },
            { n: 3, t: "Opening Field Aid + QR", d: "Private tracking_token active" },
          ].map((s) => {
            const done = stage >= s.n;
            const active = (busy === "crash" && s.n === 1) || (stage === 1 && s.n === 2) || (stage === 2 && s.n === 3);
            return (
              <View
                key={s.n}
                style={[
                  styles.step,
                  done && styles.stepDone,
                  active && styles.stepActive,
                ]}
              >
                <View style={styles.stepLeft}>
                  <Text style={styles.stepNum}>STEP {s.n}/3</Text>
                  <Text style={styles.stepTitle}>{s.t}</Text>
                  <Text style={styles.stepDesc}>{s.d}</Text>
                </View>
                {done ? (
                  <CheckCircleIcon size={20} color={COLORS.safe} />
                ) : active ? (
                  <ZapIcon size={20} color={COLORS.alert} />
                ) : null}
              </View>
            );
          })}
        </View>

        <Pressable
          onPress={() => setUseCountdown((v) => !v)}
          style={styles.toggleRow}
        >
          <Text style={styles.toggleLabel}>
            {useCountdown ? "☑ 3s Cancelable Countdown ON" : "☐ Instant Start (No Countdown)"}
          </Text>
        </Pressable>

        {countdown !== null ? (
          <View style={styles.countdownCard}>
            <Text style={styles.countVal}>00:0{countdown}s</Text>
            <View style={styles.row2}>
              <Pressable onPress={() => void runCrashDemo()} style={[styles.primaryBtn, { flex: 1 }]}>
                <Text style={styles.primaryText}>Start Now</Text>
              </Pressable>
              <Pressable onPress={() => setCountdown(null)} style={styles.cancelBtn}>
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <Pressable
            disabled={busy !== null}
            onPress={() => (useCountdown ? setCountdown(3) : void runCrashDemo())}
            style={styles.primaryBtn}
          >
            {busy === "crash" ? (
              <ActivityIndicator color={COLORS.white} />
            ) : (
              <>
                <ZapIcon size={18} color={COLORS.white} />
                <Text style={styles.primaryText}>Start Crash Demo</Text>
              </>
            )}
          </Pressable>
        )}

        {!!error && <Text style={styles.errText}>{error}</Text>}
      </View>

      {/* Secondary ML Tests */}
      <View style={styles.card}>
        <Text style={styles.eyebrow}>SECONDARY ML &amp; FALLBACK TESTS</Text>
        <Text style={styles.subTitle}>Pothole Filter &amp; 2G Dead-Zone Packet</Text>
        <View style={styles.row2}>
          <Pressable
            disabled={busy !== null}
            onPress={() => void handlePothole()}
            style={[styles.secBtn, styles.secWarn]}
          >
            {busy === "pothole" ? (
              <ActivityIndicator color={COLORS.warning} />
            ) : (
              <Text style={styles.secText}>Test Pothole Filter</Text>
            )}
          </Pressable>
          <Pressable
            onPress={() =>
              setDeadZoneEpoch(
                Math.max(0, Math.floor((Math.floor(Date.now() / 1000) - 1735689600) / 60))
              )
            }
            style={[styles.secBtn, styles.secDark]}
          >
            <WifiOffIcon size={16} color={COLORS.white} />
            <Text style={[styles.secText, { color: COLORS.white }]}>2G Dead-Zone</Text>
          </Pressable>
        </View>

        {pothole && (
          <View style={styles.resultSafe}>
            <Text style={styles.resultTitle}>
              {pothole.pothole_rejected
                ? "Pothole Rejected — No 108 Dispatched"
                : pothole.classification}
            </Text>
            <Text style={styles.resultBody}>{pothole.explanation}</Text>
            <Text style={styles.mono}>
              Crash Prob: {(pothole.crash_probability * 100).toFixed(1)}% · IMU:{" "}
              {(pothole.imu_score * 100).toFixed(0)}% · Audio:{" "}
              {(pothole.audio_score * 100).toFixed(0)}%
            </Text>
          </View>
        )}

        {deadZonePacket && (
          <View style={styles.qrCard}>
            <QrCodeSvg value={deadZonePacket.packet_b64} size={140} />
            <Text selectable style={styles.mono}>
              {deadZonePacket.packet_b64}
            </Text>
            <Text style={styles.resultBody}>
              {deadZonePacket.byte_length}B / 160B · CRC-16: 0x{deadZonePacket.crc16_hex}
            </Text>
            <Pressable
              onPress={async () => {
                await Clipboard.setStringAsync(deadZonePacket.packet_b64);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
              style={styles.cancelBtn}
            >
              <Text style={styles.cancelText}>{copied ? "Copied!" : "Copy SMS Payload"}</Text>
            </Pressable>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { padding: 14, gap: 12, paddingBottom: 28 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 12,
  },
  headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  badge: {
    backgroundColor: COLORS.ink,
    color: COLORS.white,
    fontSize: 9,
    fontWeight: "900",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    overflow: "hidden",
  },
  corridor: { color: COLORS.unit108, fontSize: 11, fontWeight: "900" },
  title: { color: COLORS.ink, fontSize: 20, fontWeight: "900" },
  subTitle: { color: COLORS.ink, fontSize: 15, fontWeight: "900" },
  eyebrow: { color: COLORS.unit108, fontSize: 10, fontWeight: "900", letterSpacing: 0.8 },
  body: { color: COLORS.inkMuted, fontSize: 13, lineHeight: 19 },
  step: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: 12,
  },
  stepDone: { backgroundColor: COLORS.safeBg, borderColor: COLORS.safe },
  stepActive: { backgroundColor: COLORS.alertBg, borderColor: COLORS.alert },
  stepLeft: { flex: 1 },
  stepNum: { color: COLORS.unit108, fontSize: 10, fontWeight: "900" },
  stepTitle: { color: COLORS.ink, fontSize: 13, fontWeight: "900" },
  stepDesc: { color: COLORS.inkMuted, fontSize: 11 },
  toggleRow: {
    backgroundColor: COLORS.unit108Bg,
    borderRadius: RADII.pill,
    paddingHorizontal: 14,
    paddingVertical: 9,
    alignSelf: "flex-start",
  },
  toggleLabel: { color: COLORS.ink, fontSize: 12, fontWeight: "800" },
  countdownCard: {
    backgroundColor: COLORS.alertBg,
    borderWidth: 2,
    borderColor: COLORS.alert,
    borderRadius: RADII.lg,
    padding: 14,
    gap: 10,
    alignItems: "center",
  },
  countVal: { color: COLORS.alert, fontSize: 32, fontWeight: "900" },
  row2: { flexDirection: "row", gap: 8, width: "100%" },
  primaryBtn: {
    minHeight: 54,
    borderRadius: RADII.md,
    backgroundColor: COLORS.alert,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
  },
  primaryText: { color: COLORS.white, fontSize: 15, fontWeight: "900" },
  cancelBtn: {
    minHeight: 46,
    paddingHorizontal: 16,
    borderRadius: RADII.md,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelText: { color: COLORS.ink, fontSize: 13, fontWeight: "800" },
  secBtn: {
    flex: 1,
    minHeight: 50,
    borderRadius: RADII.md,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 10,
  },
  secWarn: { backgroundColor: COLORS.warningBg, borderColor: COLORS.warningBorder },
  secDark: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  secText: { color: COLORS.ink, fontSize: 12, fontWeight: "900" },
  resultSafe: {
    backgroundColor: COLORS.safeBg,
    borderWidth: 1,
    borderColor: COLORS.safe,
    borderRadius: RADII.md,
    padding: 12,
    gap: 4,
  },
  resultTitle: { color: COLORS.safe, fontSize: 13, fontWeight: "900" },
  resultBody: { color: COLORS.inkMuted, fontSize: 12 },
  mono: { color: COLORS.ink, fontSize: 11, fontWeight: "800" },
  qrCard: {
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.cardElevated,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
  },
  errText: { color: COLORS.alert, fontSize: 12, fontWeight: "800" },
});
