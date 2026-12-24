import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Location from "expo-location";
import * as Speech from "expo-speech";
import {
  AmbulanceIcon,
  MapPinIcon,
  QrIcon,
  ShieldIcon,
  UserIcon,
  VolumeIcon,
  WifiOffIcon,
} from "../components/Icons";
import type { CorridorMeta } from "../lib/corridors";
import { buildLocalFallbackGuidance, type MobileStrings } from "../lib/i18n";
import { COLORS, RADII } from "../theme/tokens";
import type {
  AVPUState,
  IncidentOut,
  LanguageCode,
  MedicalProfileIn,
  TriageGuidanceOut,
  VehicleType,
} from "../types/contracts";

interface FieldAidScreenProps {
  corridor: CorridorMeta;
  lang: LanguageCode;
  strings: MobileStrings;
  profile: MedicalProfileIn | null;
  coords: { lat: number; lng: number; source: "gps" | "fallback" };
  onUpdateCoords: (c: { lat: number; lng: number; source: "gps" | "fallback" }) => void;
  activeIncident: IncidentOut | null;
  victimCount: number;
  vehicleType: VehicleType;
  avpu: AVPUState;
  airwayOk: boolean;
  heavyBleeding: boolean;
  helmetOn: boolean;
  onChangeVictimCount: (v: number) => void;
  onChangeVehicleType: (v: VehicleType) => void;
  onChangeAvpu: (v: AVPUState) => void;
  onChangeAirway: (v: boolean) => void;
  onChangeBleeding: (v: boolean) => void;
  onChangeHelmet: (v: boolean) => void;
  remoteGuidance: TriageGuidanceOut | null;
  busy: "report" | "triage" | null;
  error: string | null;
  onEditProfile: () => void;
  onOpenQr: () => void;
  onOpenOffline: () => void;
  onTrackAmbulance: () => void;
  onReportCrash: () => Promise<void>;
  onSubmitTriage: () => Promise<void>;
}

const AVPU_ORDER: AVPUState[] = ["A", "V", "P", "U"];

export function FieldAidScreen({
  corridor,
  lang,
  strings,
  profile,
  coords,
  onUpdateCoords,
  activeIncident,
  victimCount,
  vehicleType,
  avpu,
  airwayOk,
  heavyBleeding,
  helmetOn,
  onChangeVictimCount,
  onChangeVehicleType,
  onChangeAvpu,
  onChangeAirway,
  onChangeBleeding,
  onChangeHelmet,
  remoteGuidance,
  busy,
  error,
  onEditProfile,
  onOpenQr,
  onOpenOffline,
  onTrackAmbulance,
  onReportCrash,
  onSubmitTriage,
}: FieldAidScreenProps) {
  const [speaking, setSpeaking] = useState(false);
  const [gpsStatus, setGpsStatus] = useState(corridor.primaryCrash.label);
  const [gpsBusy, setGpsBusy] = useState(false);

  useEffect(() => {
    setGpsStatus(corridor.primaryCrash.label);
  }, [corridor.id, corridor.primaryCrash.label]);

  const fallback = buildLocalFallbackGuidance({
    avpu,
    airwayOk,
    heavyBleeding,
    helmetOn,
    lang,
  });

  const steps =
    remoteGuidance && remoteGuidance.lang === lang
      ? remoteGuidance.steps
      : fallback.steps;
  const voiceSummary =
    remoteGuidance && remoteGuidance.lang === lang
      ? remoteGuidance.summary_voice_text
      : fallback.summaryVoice;

  const toggleVoice = () => {
    if (speaking) {
      Speech.stop();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    try {
      Speech.stop();
      Speech.speak(voiceSummary, {
        language: strings.speechLang,
        rate: 0.94,
        onDone: () => setSpeaking(false),
        onStopped: () => setSpeaking(false),
        onError: () => setSpeaking(false),
      });
    } catch {
      setSpeaking(false);
    }
  };

  const lockGps = async () => {
    setGpsBusy(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") {
        setGpsStatus(`Permission denied — using ${corridor.primaryCrash.label}`);
        onUpdateCoords({
          lat: corridor.primaryCrash.lat,
          lng: corridor.primaryCrash.lng,
          source: "fallback",
        });
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      onUpdateCoords({
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
        source: "gps",
      });
      setGpsStatus("Live device GPS locked");
    } catch {
      setGpsStatus(`GPS unavailable — using ${corridor.primaryCrash.label}`);
    } finally {
      setGpsBusy(false);
    }
  };

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {/* Medical ID Quick Card */}
      <Pressable onPress={onEditProfile} style={styles.profileCard}>
        <View style={styles.inline}>
          <UserIcon size={20} color={COLORS.alert} />
          <View style={{ flex: 1 }}>
            <Text style={styles.profileTitle}>
              {profile
                ? `${profile.full_name} · Blood ${profile.blood_group}`
                : "Set Up Medical ID & ICE Contacts"}
            </Text>
            <Text style={styles.profileSub}>
              {profile
                ? `${profile.contacts.length} emergency contact(s) · Tap to edit`
                : "Blood group, allergies & family alert contacts"}
            </Text>
          </View>
        </View>
        <Text style={styles.editPill}>{profile ? "EDIT" : "SET UP"}</Text>
      </Pressable>

      {/* Real Bystander Report / Active 108 Card (ZERO demo triggers here!) */}
      <View style={styles.card}>
        <View style={styles.headRow}>
          <Text style={styles.eyebrow}>{corridor.shortLabel} · BYSTANDER AID</Text>
          <Pressable onPress={onOpenOffline} style={styles.offlineMini}>
            <WifiOffIcon size={14} color={COLORS.ink} />
            <Text style={styles.offlineMiniText}>2G SOS</Text>
          </Pressable>
        </View>

        <View style={styles.gpsStrip}>
          <MapPinIcon size={16} color={COLORS.safe} />
          <Text style={styles.gpsText} numberOfLines={1}>
            {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)} · {gpsStatus}
          </Text>
          <Pressable onPress={() => void lockGps()} disabled={gpsBusy}>
            <Text style={styles.gpsAction}>{gpsBusy ? "..." : "GPS"}</Text>
          </Pressable>
        </View>

        {/* Victim Count & Vehicle Type */}
        <Text style={styles.label}>Number of Victims</Text>
        <View style={styles.row3}>
          {[
            { count: 1, label: "1 Victim" },
            { count: 2, label: "2 Victims" },
            { count: 3, label: "3+ Multi" },
          ].map((opt) => (
            <Pressable
              key={opt.count}
              onPress={() => onChangeVictimCount(opt.count)}
              style={[
                styles.selBtn,
                victimCount === opt.count && styles.selAlert,
              ]}
            >
              <Text
                style={[
                  styles.selText,
                  victimCount === opt.count && styles.textLight,
                ]}
              >
                {opt.label}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Vehicle Involved</Text>
        <View style={styles.row3}>
          {(
            [
              { code: "TWO_WHEELER", label: "2-Wheeler" },
              { code: "CAR", label: "Car" },
              { code: "HEAVY_VEHICLE", label: "Truck" },
            ] as const
          ).map((v) => (
            <Pressable
              key={v.code}
              onPress={() => onChangeVehicleType(v.code)}
              style={[
                styles.selBtn,
                vehicleType === v.code && styles.selDark,
              ]}
            >
              <Text
                style={[
                  styles.selText,
                  vehicleType === v.code && styles.textLight,
                ]}
              >
                {v.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {!activeIncident ? (
          <Pressable
            disabled={busy !== null}
            onPress={() => void onReportCrash()}
            style={styles.reportBtn}
          >
            {busy === "report" ? (
              <ActivityIndicator color={COLORS.white} />
            ) : (
              <>
                <AmbulanceIcon size={20} color={COLORS.white} />
                <Text style={styles.reportText}>Report Crash &amp; Call 108</Text>
              </>
            )}
          </Pressable>
        ) : (
          <View style={styles.activeRow}>
            <Pressable onPress={onTrackAmbulance} style={[styles.trackBtn, { flex: 1 }]}>
              <AmbulanceIcon size={18} color={COLORS.white} />
              <Text style={styles.reportText}>Track Assigned 108</Text>
            </Pressable>
            <Pressable onPress={onOpenQr} style={styles.qrBtn}>
              <QrIcon size={18} color={COLORS.white} />
              <Text style={styles.qrBtnText}>QR</Text>
            </Pressable>
          </View>
        )}

        {activeIncident && (
          <Text style={styles.helper}>
            Linked to {activeIncident.id} ·{" "}
            {activeIncident.matched_hospital_name || "Routing to Trauma ER"}
          </Text>
        )}
        {!!error && <Text style={styles.errText}>{error}</Text>}
      </View>

      {/* Section 134A & PM-RAHAT Shield */}
      <View style={styles.legalCard}>
        <View style={styles.inline}>
          <ShieldIcon size={20} color={COLORS.safe} />
          <Text style={styles.legalTitle}>{strings.legalHeadline}</Text>
        </View>
        <Text style={styles.legalRef}>{strings.legalLawRef}</Text>
        <Text style={styles.legalBody}>{strings.legalBody}</Text>
        <View style={styles.pmBox}>
          <Text style={styles.pmTitle}>{strings.pmRahatTitle}</Text>
          <Text style={styles.pmBody}>{strings.pmRahatBody}</Text>
        </View>
      </View>

      {/* 4 Big-Button Triage Checks + Update Triage + Voice */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>{strings.triageTitle}</Text>
        <Text style={styles.helper}>{strings.triageSubtitle}</Text>

        <Text style={styles.label}>{strings.qAvpu}</Text>
        <View style={styles.avpuGrid}>
          {AVPU_ORDER.map((code) => {
            const active = avpu === code;
            return (
              <Pressable
                key={code}
                onPress={() => onChangeAvpu(code)}
                style={[styles.avpuBtn, active && styles.selDark]}
              >
                <Text style={[styles.avpuShort, active && styles.textLight]}>
                  {strings.avpuLabels[code].short}
                </Text>
                <Text
                  style={[
                    styles.avpuDesc,
                    active && { color: "#D6DFDC" },
                  ]}
                >
                  {strings.avpuLabels[code].desc}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>{strings.qAirway}</Text>
        <View style={styles.row2}>
          <Pressable
            onPress={() => onChangeAirway(true)}
            style={[styles.ynBtn, airwayOk && styles.ynSafe]}
          >
            <Text style={[styles.ynText, airwayOk && styles.textLight]}>
              {strings.yes}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => onChangeAirway(false)}
            style={[styles.ynBtn, !airwayOk && styles.selAlert]}
          >
            <Text style={[styles.ynText, !airwayOk && styles.textLight]}>
              {strings.no}
            </Text>
          </Pressable>
        </View>

        <Text style={styles.label}>{strings.qBleeding}</Text>
        <View style={styles.row2}>
          <Pressable
            onPress={() => onChangeBleeding(true)}
            style={[styles.ynBtn, heavyBleeding && styles.selAlert]}
          >
            <Text style={[styles.ynText, heavyBleeding && styles.textLight]}>
              {strings.yes}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => onChangeBleeding(false)}
            style={[styles.ynBtn, !heavyBleeding && styles.ynSafe]}
          >
            <Text style={[styles.ynText, !heavyBleeding && styles.textLight]}>
              {strings.no}
            </Text>
          </Pressable>
        </View>

        <Text style={styles.label}>{strings.qHelmet}</Text>
        <View style={styles.row2}>
          <Pressable
            onPress={() => onChangeHelmet(true)}
            style={[styles.ynBtn, helmetOn && styles.ynWarn]}
          >
            <Text style={[styles.ynText, helmetOn && styles.textLight]}>
              {strings.yes}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => onChangeHelmet(false)}
            style={[styles.ynBtn, !helmetOn && styles.selDark]}
          >
            <Text style={[styles.ynText, !helmetOn && styles.textLight]}>
              {strings.no}
            </Text>
          </Pressable>
        </View>

        <View style={styles.row2}>
          {activeIncident && (
            <Pressable
              disabled={busy !== null}
              onPress={() => void onSubmitTriage()}
              style={[styles.updateBtn, { flex: 1 }]}
            >
              {busy === "triage" ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <Text style={styles.reportText}>{strings.submitTriageBtn}</Text>
              )}
            </Pressable>
          )}
          <Pressable
            onPress={toggleVoice}
            style={[styles.voiceBtn, !activeIncident && { flex: 1 }]}
          >
            <VolumeIcon size={18} color={speaking ? COLORS.alert : COLORS.unit108} />
            <Text style={[styles.voiceText, speaking && { color: COLORS.alert }]}>
              {speaking ? strings.voiceStopBtn : strings.voiceReadBtn}
            </Text>
          </Pressable>
        </View>

        <View style={{ gap: 8, marginTop: 4 }}>
          {steps.map((step) => (
            <View key={step.order} style={styles.stepBox}>
              <Text style={styles.stepTitle}>{step.title}</Text>
              <Text style={styles.stepBody}>{step.instruction}</Text>
              {!!step.critical_warning && (
                <Text style={styles.warnBox}>WARNING: {step.critical_warning}</Text>
              )}
            </View>
          ))}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { padding: 14, gap: 12, paddingBottom: 28 },
  profileCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.card,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.unit108Border,
    padding: 12,
    gap: 10,
  },
  inline: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  profileTitle: { color: COLORS.ink, fontSize: 13, fontWeight: "900" },
  profileSub: { color: COLORS.inkMuted, fontSize: 11 },
  editPill: {
    backgroundColor: COLORS.ink,
    color: COLORS.white,
    fontSize: 10,
    fontWeight: "900",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    overflow: "hidden",
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 10,
  },
  headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  eyebrow: { color: COLORS.unit108, fontSize: 10, fontWeight: "900", letterSpacing: 0.8 },
  offlineMini: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.cardMuted,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  offlineMiniText: { color: COLORS.ink, fontSize: 10, fontWeight: "900" },
  gpsStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.safeBg,
    borderRadius: RADII.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  gpsText: { flex: 1, color: COLORS.ink, fontSize: 11, fontWeight: "700" },
  gpsAction: { color: COLORS.safe, fontSize: 11, fontWeight: "900" },
  label: { color: COLORS.ink, fontSize: 12, fontWeight: "800", marginTop: 2 },
  row3: { flexDirection: "row", gap: 6 },
  row2: { flexDirection: "row", gap: 8 },
  selBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: RADII.md,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  selAlert: { backgroundColor: COLORS.alert, borderColor: COLORS.alert },
  selDark: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  ynSafe: { backgroundColor: COLORS.safe, borderColor: COLORS.safe },
  ynWarn: { backgroundColor: COLORS.warning, borderColor: COLORS.warning },
  selText: { color: COLORS.ink, fontSize: 12, fontWeight: "800" },
  textLight: { color: COLORS.white },
  reportBtn: {
    minHeight: 56,
    borderRadius: RADII.md,
    backgroundColor: COLORS.alert,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 4,
  },
  reportText: { color: COLORS.white, fontSize: 14, fontWeight: "900" },
  activeRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  trackBtn: {
    minHeight: 52,
    borderRadius: RADII.md,
    backgroundColor: COLORS.unit108,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  qrBtn: {
    minHeight: 52,
    paddingHorizontal: 16,
    borderRadius: RADII.md,
    backgroundColor: COLORS.alert,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  qrBtnText: { color: COLORS.white, fontSize: 13, fontWeight: "900" },
  helper: { color: COLORS.inkMuted, fontSize: 12 },
  errText: { color: COLORS.alert, fontSize: 12, fontWeight: "800" },
  legalCard: {
    backgroundColor: COLORS.safeBg,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.safeBorder,
    padding: 15,
    gap: 6,
  },
  legalTitle: { color: COLORS.ink, fontSize: 14, fontWeight: "900", flex: 1 },
  legalRef: { color: COLORS.safe, fontSize: 10, fontWeight: "900" },
  legalBody: { color: COLORS.inkMuted, fontSize: 12, lineHeight: 17 },
  pmBox: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.md,
    padding: 10,
    marginTop: 2,
  },
  pmTitle: { color: COLORS.safe, fontSize: 11, fontWeight: "900" },
  pmBody: { color: COLORS.inkMuted, fontSize: 11 },
  cardTitle: { color: COLORS.ink, fontSize: 17, fontWeight: "900" },
  avpuGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  avpuBtn: {
    width: "48%",
    minHeight: 58,
    borderRadius: RADII.md,
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 10,
    justifyContent: "center",
  },
  avpuShort: { color: COLORS.ink, fontSize: 13, fontWeight: "900" },
  avpuDesc: { color: COLORS.inkMuted, fontSize: 11, marginTop: 1 },
  ynBtn: {
    flex: 1,
    minHeight: 50,
    borderRadius: RADII.md,
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  ynText: { color: COLORS.ink, fontSize: 14, fontWeight: "900" },
  updateBtn: {
    minHeight: 52,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ink,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  voiceBtn: {
    minHeight: 52,
    borderRadius: RADII.md,
    backgroundColor: COLORS.unit108Bg,
    borderWidth: 1,
    borderColor: COLORS.unit108Border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 12,
  },
  voiceText: { color: COLORS.unit108, fontSize: 12, fontWeight: "900" },
  stepBox: {
    backgroundColor: COLORS.cardMuted,
    borderRadius: RADII.md,
    padding: 12,
    gap: 4,
  },
  stepTitle: { color: COLORS.ink, fontSize: 13, fontWeight: "900" },
  stepBody: { color: COLORS.inkMuted, fontSize: 12, lineHeight: 17 },
  warnBox: {
    color: COLORS.alert,
    backgroundColor: COLORS.alertBg,
    borderRadius: RADII.sm,
    paddingHorizontal: 8,
    paddingVertical: 5,
    fontSize: 11,
    fontWeight: "900",
    marginTop: 2,
  },
});
