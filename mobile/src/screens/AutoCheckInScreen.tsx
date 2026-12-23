import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { CheckCircleIcon, TimerIcon } from "../components/Icons";
import type { CorridorMeta } from "../lib/corridors";
import { COLORS, RADII } from "../theme/tokens";
import type {
  IncidentOut,
  LanguageCode,
  MedicalProfileIn,
  SafetyCheckGpsPoint,
  SafetyCheckStepRequest,
  SafetyCheckStepResponse,
} from "../types/contracts";

interface AutoCheckInScreenProps {
  corridor: CorridorMeta;
  lang: LanguageCode;
  profile: MedicalProfileIn | null;
  onEditProfile: () => void;
  onStep: (payload: SafetyCheckStepRequest) => Promise<SafetyCheckStepResponse>;
  onDispatchCreated: (incident: IncidentOut) => void;
  onGoToTrack: () => void;
}

export function AutoCheckInScreen({
  corridor,
  lang,
  profile,
  onEditProfile,
  onStep,
  onDispatchCreated,
  onGoToTrack,
}: AutoCheckInScreenProps) {
  const [timerSec, setTimerSec] = useState<number | null>(null);
  const [durationSec, setDurationSec] = useState(0);
  const [stage, setStage] = useState<0 | 1 | 2 | 3>(0);
  const [demoMode, setDemoMode] = useState(false);
  const [simulateMoved, setSimulateMoved] = useState(false);
  const [gpsHistory, setGpsHistory] = useState<SafetyCheckGpsPoint[]>([]);
  const [events, setEvents] = useState<SafetyCheckStepResponse[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [popup, setPopup] = useState<SafetyCheckStepResponse | null>(null);

  const runStage = useCallback(
    async (stageToRun: 1 | 2 | 3) => {
      setBusy(true);
      setError(null);
      const offset = simulateMoved && stageToRun >= 2 ? 0.008 * (stageToRun - 1) : 0;
      const lat = Number((corridor.primaryCrash.lat + offset).toFixed(5));
      const lng = corridor.primaryCrash.lng;
      try {
        const res = await onStep({
          stage: stageToRun,
          lat,
          lng,
          previous_gps: gpsHistory,
          on_highway: true,
          gps_moved_threshold_m: 150,
          profile_id: profile?.id ?? undefined,
          medical_profile: profile,
          victim_count: 1,
          vehicle_type: "TWO_WHEELER",
          lang,
        });
        setStage(stageToRun);
        setGpsHistory((p) => [...p, { lat, lng }]);
        setEvents((p) => [...p, res]);
        setPopup(res);

        if (stageToRun < 3) {
          const nextWait = demoMode ? 10 : 1800;
          setDurationSec(nextWait);
          setTimerSec(nextWait);
        } else {
          setTimerSec(null);
          if (res.dispatch_triggered && res.incident) {
            onDispatchCreated(res.incident);
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not reach backend.");
      } finally {
        setBusy(false);
      }
    },
    [corridor, demoMode, gpsHistory, lang, onDispatchCreated, onStep, profile, simulateMoved]
  );

  useEffect(() => {
    if (timerSec === null || timerSec <= 0) return;
    const t = setTimeout(() => {
      if (timerSec === 1) {
        setTimerSec(null);
        const nextStage = Math.min(3, stage + 1) as 1 | 2 | 3;
        void runStage(nextStage);
      } else {
        setTimerSec((s) => (s !== null ? Math.max(0, s - 1) : null));
      }
    }, 1000);
    return () => clearTimeout(t);
  }, [timerSec, stage, runStage]);

  const startTimer = (seconds: number) => {
    setError(null);
    setDemoMode(seconds < 60);
    setStage(0);
    setGpsHistory([]);
    setEvents([]);
    setDurationSec(seconds);
    setTimerSec(seconds);
  };

  const endSafe = () => {
    setTimerSec(null);
    setStage(0);
    setGpsHistory([]);
    setEvents([]);
  };

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <View style={styles.badgeRow}>
          <Text style={styles.brandBadge}>BY PRANA-108</Text>
          <View style={styles.inline}>
            <TimerIcon size={16} color={COLORS.unit108} />
            <Text style={styles.eyebrow}>3-STAGE ESCALATION</Text>
          </View>
        </View>
        <Text style={styles.title}>Auto Check-In &amp; Auto-SOS</Text>
        <Text style={styles.body}>
          Missing the initial check-in sends an SOS to{" "}
          <Text style={styles.bold}>family / ICE contacts only</Text> (no 108
          yet). Two reminders (+30m, then +30m) re-share GPS. Only if both go
          unanswered <Text style={styles.bold}>and GPS stays stationary</Text>{" "}
          will a 108 ambulance or highway response team be dispatched.
        </Text>

        <Pressable onPress={onEditProfile} style={styles.contactStrip}>
          <Text style={styles.contactText}>
            {profile
              ? `Family ICE: ${profile.contacts.length} contact(s) · ${profile.blood_group}`
              : "Set Up Family Contacts & Medical ID (Optional)"}
          </Text>
          <Text style={styles.contactAction}>EDIT</Text>
        </Pressable>

        {/* 3-Stage Ladder */}
        <View style={styles.ladder}>
          {[
            { n: 1, t: "1. Initial Miss", d: "Family SOS + GPS only" },
            { n: 2, t: "2. Reminder #1 (+30m)", d: "Re-sends GPS & checks move" },
            { n: 3, t: "3. Reminder #2 (+30m)", d: "Same GPS → Dispatch 108" },
          ].map((item) => {
            const reached = stage >= item.n;
            const dispatched =
              item.n === 3 && events.some((e) => e.stage === 3 && e.dispatch_triggered);
            return (
              <View
                key={item.n}
                style={[
                  styles.stepCard,
                  reached && styles.stepActive,
                  dispatched && styles.stepAlert,
                ]}
              >
                <Text style={styles.stepTitle}>{item.t}</Text>
                <Text style={styles.stepDesc}>{item.d}</Text>
              </View>
            );
          })}
        </View>

        {timerSec !== null && (
          <View style={styles.timerBox}>
            <Text style={styles.timerLabel}>
              {stage === 0
                ? "INITIAL CHECK-IN"
                : stage === 1
                  ? "REMINDER #1 (+30M)"
                  : "FINAL REMINDER #2 (+30M)"}
            </Text>
            <Text style={styles.timerValue}>
              {String(Math.floor(timerSec / 60)).padStart(2, "0")}:
              {String(timerSec % 60).padStart(2, "0")}
            </Text>
            <Text style={styles.timerSub}>
              {demoMode
                ? `Demo ${durationSec}s/stage (real rides use +30m)`
                : `Armed for ${Math.round(durationSec / 60)} min`}
            </Text>
          </View>
        )}

        {timerSec === null && stage === 0 ? (
          <View style={{ gap: 10 }}>
            <View style={styles.presetGrid}>
              {[
                { label: "10s Demo", sec: 10 },
                { label: "15m Ride", sec: 900 },
                { label: "30m Ride", sec: 1800 },
                { label: "60m Ride", sec: 3600 },
              ].map((p) => (
                <Pressable
                  key={p.label}
                  onPress={() => startTimer(p.sec)}
                  style={styles.presetBtn}
                >
                  <Text style={styles.presetText}>{p.label}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.subLabel}>DEMO GPS CHECK</Text>
            <View style={styles.row2}>
              <Pressable
                onPress={() => setSimulateMoved(false)}
                style={[styles.gpsToggle, !simulateMoved && styles.gpsToggleAlert]}
              >
                <Text style={[styles.gpsToggleText, !simulateMoved && styles.gpsToggleTextAlert]}>
                  Same GPS → 108
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setSimulateMoved(true)}
                style={[styles.gpsToggle, simulateMoved && styles.gpsToggleSafe]}
              >
                <Text style={[styles.gpsToggleText, simulateMoved && styles.gpsToggleTextSafe]}>
                  Moved +850m → Hold
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            <Pressable onPress={endSafe} style={styles.safeBtn}>
              <CheckCircleIcon size={20} color={COLORS.white} />
              <Text style={styles.safeBtnText}>I&apos;m Safe — End Check</Text>
            </Pressable>
            {timerSec !== null && stage < 3 && (
              <Pressable
                disabled={busy}
                onPress={() => {
                  setTimerSec(null);
                  void runStage(Math.min(3, stage + 1) as 1 | 2 | 3);
                }}
                style={styles.simBtn}
              >
                {busy ? (
                  <ActivityIndicator color={COLORS.warning} />
                ) : (
                  <Text style={styles.simBtnText}>Simulate Next Missed Check-In</Text>
                )}
              </Pressable>
            )}
          </View>
        )}

        {!!error && <Text style={styles.errorText}>{error}</Text>}
      </View>

      {events.map((ev) => (
        <View
          key={`${ev.stage}-${ev.status}`}
          style={[
            styles.eventCard,
            ev.dispatch_triggered
              ? styles.eventAlert
              : ev.status === "HELD_GPS_MOVED"
                ? styles.eventSafe
                : styles.eventWarn,
          ]}
        >
          <Text style={styles.eventHead}>
            STAGE {ev.stage}/3 ·{" "}
            {ev.dispatch_triggered
              ? "108 + HIGHWAY TEAM DISPATCHED"
              : ev.status === "HELD_GPS_MOVED"
                ? "108 HELD — GPS MOVED"
                : "FAMILY SOS ONLY"}
          </Text>
          <Text style={styles.eventBody}>{ev.message}</Text>
          {ev.dispatch_triggered && (
            <Pressable onPress={onGoToTrack} style={styles.trackBtn}>
              <Text style={styles.trackBtnText}>Track My 108 →</Text>
            </Pressable>
          )}
        </View>
      ))}

      <Modal visible={!!popup} transparent animationType="fade" onRequestClose={() => setPopup(null)}>
        <View style={styles.backdrop}>
          <View style={styles.popupCard}>
            <Text style={styles.eyebrow}>
              STAGE {popup?.stage}/3 · AUTO CHECK-IN
            </Text>
            <Text style={styles.title}>
              {popup?.dispatch_triggered
                ? "108 Ambulance Dispatched!"
                : popup?.status === "HELD_GPS_MOVED"
                  ? "108 Held — GPS Moved"
                  : "Family SOS Alert Sent!"}
            </Text>
            <Text style={styles.body}>{popup?.message}</Text>
            <Pressable onPress={() => setPopup(null)} style={styles.okBtn}>
              <Text style={styles.safeBtnText}>OK</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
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
  badgeRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 },
  brandBadge: {
    backgroundColor: COLORS.ink,
    color: COLORS.white,
    fontSize: 9,
    fontWeight: "900",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    overflow: "hidden",
  },
  inline: { flexDirection: "row", alignItems: "center", gap: 5 },
  eyebrow: { color: COLORS.unit108, fontSize: 10, fontWeight: "900", letterSpacing: 0.8 },
  title: { color: COLORS.ink, fontSize: 19, fontWeight: "900" },
  body: { color: COLORS.inkMuted, fontSize: 13, lineHeight: 19 },
  bold: { color: COLORS.ink, fontWeight: "800" },
  contactStrip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.unit108Bg,
    borderWidth: 1,
    borderColor: COLORS.unit108Border,
    borderRadius: RADII.md,
    padding: 12,
  },
  contactText: { color: COLORS.ink, fontSize: 12, fontWeight: "800", flex: 1 },
  contactAction: { color: COLORS.unit108, fontSize: 11, fontWeight: "900" },
  ladder: { gap: 8 },
  stepCard: {
    backgroundColor: COLORS.cardMuted,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
  },
  stepActive: { backgroundColor: COLORS.warningBg, borderColor: COLORS.warningBorder },
  stepAlert: { backgroundColor: COLORS.alertBg, borderColor: COLORS.alertBorder },
  stepTitle: { color: COLORS.ink, fontSize: 12, fontWeight: "900" },
  stepDesc: { color: COLORS.inkMuted, fontSize: 11, marginTop: 2 },
  timerBox: {
    alignItems: "center",
    backgroundColor: COLORS.warningBg,
    borderWidth: 2,
    borderColor: COLORS.warning,
    borderRadius: RADII.lg,
    padding: 14,
  },
  timerLabel: { color: COLORS.warning, fontSize: 10, fontWeight: "900" },
  timerValue: { color: COLORS.ink, fontSize: 34, fontWeight: "900", marginVertical: 2 },
  timerSub: { color: COLORS.inkMuted, fontSize: 11, fontWeight: "700" },
  presetGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  presetBtn: {
    width: "48%",
    minHeight: 48,
    borderRadius: RADII.md,
    backgroundColor: COLORS.unit108Bg,
    borderWidth: 1,
    borderColor: COLORS.unit108Border,
    alignItems: "center",
    justifyContent: "center",
  },
  presetText: { color: COLORS.ink, fontSize: 13, fontWeight: "900" },
  subLabel: { color: COLORS.unit108, fontSize: 10, fontWeight: "900", letterSpacing: 0.8 },
  row2: { flexDirection: "row", gap: 8 },
  gpsToggle: {
    flex: 1,
    minHeight: 44,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.cardElevated,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  gpsToggleAlert: { backgroundColor: COLORS.alertBg, borderColor: COLORS.alert },
  gpsToggleSafe: { backgroundColor: COLORS.safeBg, borderColor: COLORS.safe },
  gpsToggleText: { color: COLORS.inkMuted, fontSize: 11, fontWeight: "800" },
  gpsToggleTextAlert: { color: COLORS.alert },
  gpsToggleTextSafe: { color: COLORS.safe },
  safeBtn: {
    minHeight: 52,
    borderRadius: RADII.md,
    backgroundColor: COLORS.safe,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  safeBtnText: { color: COLORS.white, fontSize: 15, fontWeight: "900" },
  simBtn: {
    minHeight: 48,
    borderRadius: RADII.md,
    backgroundColor: COLORS.warningBg,
    borderWidth: 1,
    borderColor: COLORS.warningBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  simBtnText: { color: COLORS.ink, fontSize: 13, fontWeight: "800" },
  errorText: { color: COLORS.alert, fontSize: 12, fontWeight: "800" },
  eventCard: { borderRadius: RADII.lg, borderWidth: 1, padding: 14, gap: 6 },
  eventWarn: { backgroundColor: COLORS.warningBg, borderColor: COLORS.warningBorder },
  eventSafe: { backgroundColor: COLORS.safeBg, borderColor: COLORS.safeBorder },
  eventAlert: { backgroundColor: COLORS.alertBg, borderColor: COLORS.alert },
  eventHead: { color: COLORS.ink, fontSize: 11, fontWeight: "900" },
  eventBody: { color: COLORS.inkMuted, fontSize: 12, lineHeight: 17 },
  trackBtn: {
    alignSelf: "flex-start",
    backgroundColor: COLORS.ink,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    marginTop: 4,
  },
  trackBtnText: { color: COLORS.white, fontSize: 12, fontWeight: "900" },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(27,35,33,0.58)",
    justifyContent: "center",
    padding: 18,
  },
  popupCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.xl,
    padding: 20,
    gap: 10,
  },
  okBtn: {
    minHeight: 46,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ink,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
});
