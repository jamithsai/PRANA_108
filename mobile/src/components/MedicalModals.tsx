import React, { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { QrCodeSvg } from "./QrCodeSvg";
import { CheckCircleIcon, QrIcon } from "./Icons";
import { BLOOD_GROUPS, SURGICAL_RED_FLAGS } from "../lib/corridors";
import { COLORS, RADII } from "../theme/tokens";
import type {
  AVPUState,
  BloodGroup,
  IncidentOut,
  MedicalProfileIn,
  TriageGuidanceOut,
} from "../types/contracts";

interface MedicalProfileModalProps {
  visible: boolean;
  isFirstTime?: boolean;
  initialProfile: MedicalProfileIn | null;
  saving: boolean;
  onSave: (profile: MedicalProfileIn) => Promise<void>;
  onSkip: () => void;
  onClose: () => void;
}

export function MedicalProfileModal({
  visible,
  isFirstTime,
  initialProfile,
  saving,
  onSave,
  onSkip,
  onClose,
}: MedicalProfileModalProps) {
  const [fullName, setFullName] = useState(initialProfile?.full_name ?? "");
  const [phone, setPhone] = useState(initialProfile?.phone ?? "");
  const [bloodGroup, setBloodGroup] = useState<BloodGroup>(
    initialProfile?.blood_group ?? "O+"
  );
  const [abhaId, setAbhaId] = useState(initialProfile?.abha_id ?? "");
  const [redFlags, setRedFlags] = useState<string[]>(
    initialProfile?.surgical_red_flags ?? []
  );
  const [allergies, setAllergies] = useState(initialProfile?.allergies ?? "");
  const [contactName, setContactName] = useState(
    initialProfile?.contacts?.[0]?.name ?? ""
  );
  const [contactRelation, setContactRelation] = useState(
    initialProfile?.contacts?.[0]?.relation ?? "Family"
  );
  const [contactPhone, setContactPhone] = useState(
    initialProfile?.contacts?.[0]?.phone ?? ""
  );

  const toggleFlag = (code: string) => {
    setRedFlags((prev) =>
      prev.includes(code) ? prev.filter((f) => f !== code) : [...prev, code]
    );
  };

  const handleSave = async () => {
    const contacts =
      contactName.trim() && contactPhone.trim()
        ? [
            {
              name: contactName.trim(),
              relation: contactRelation.trim() || "Family",
              phone: contactPhone.trim(),
            },
          ]
        : initialProfile?.contacts ?? [];
    await onSave({
      id: initialProfile?.id ?? null,
      full_name: fullName.trim() || "PRANA-108 Rider",
      age: initialProfile?.age ?? null,
      phone: phone.trim() || null,
      blood_group: bloodGroup,
      abha_id: abhaId.trim() || null,
      surgical_red_flags: redFlags,
      allergies: allergies.trim(),
      medications: initialProfile?.medications ?? "",
      medical_notes: initialProfile?.medical_notes ?? "",
      contacts,
      auto_alert_contacts: true,
    });
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>
                {isFirstTime ? "ONE-TIME SAFETY SETUP" : "EDIT MEDICAL ID & ICE"}
              </Text>
              <Text style={styles.sheetTitle}>Your Emergency Medical Card</Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>

          <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: 10 }}>
            <Text style={styles.label}>Full Name</Text>
            <TextInput
              value={fullName}
              onChangeText={setFullName}
              placeholder="e.g. Subham Mohanty"
              placeholderTextColor={COLORS.inkSubtle}
              style={styles.input}
            />

            <Text style={styles.label}>Blood Group</Text>
            <View style={styles.chipWrap}>
              {BLOOD_GROUPS.map((bg) => {
                const active = bg === bloodGroup;
                return (
                  <Pressable
                    key={bg}
                    onPress={() => setBloodGroup(bg)}
                    style={[styles.chip, active && styles.chipAlert]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextLight]}>
                      {bg}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>Pre-Op Surgical Red Flags</Text>
            <View style={styles.chipWrap}>
              {SURGICAL_RED_FLAGS.map((flag) => {
                const active = redFlags.includes(flag.code);
                return (
                  <Pressable
                    key={flag.code}
                    onPress={() => toggleFlag(flag.code)}
                    style={[styles.chip, active && styles.chipDark]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextLight]}>
                      {flag.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>Allergies / Critical Notes</Text>
            <TextInput
              value={allergies}
              onChangeText={setAllergies}
              placeholder="e.g. Penicillin allergy, pacemaker"
              placeholderTextColor={COLORS.inkSubtle}
              style={styles.input}
            />

            <Text style={styles.label}>ABHA Health ID (Optional · PM-RAHAT)</Text>
            <TextInput
              value={abhaId}
              onChangeText={setAbhaId}
              placeholder="91-XXXX-XXXX-XXXX"
              placeholderTextColor={COLORS.inkSubtle}
              style={styles.input}
            />

            <View style={styles.divider} />
            <Text style={styles.eyebrow}>FAMILY EMERGENCY CONTACT (ICE)</Text>
            <TextInput
              value={contactName}
              onChangeText={setContactName}
              placeholder="Contact Name"
              placeholderTextColor={COLORS.inkSubtle}
              style={styles.input}
            />
            <View style={styles.row2}>
              <TextInput
                value={contactRelation}
                onChangeText={setContactRelation}
                placeholder="Relation"
                placeholderTextColor={COLORS.inkSubtle}
                style={[styles.input, { flex: 1 }]}
              />
              <TextInput
                value={contactPhone}
                onChangeText={setContactPhone}
                placeholder="+91 Phone"
                keyboardType="phone-pad"
                placeholderTextColor={COLORS.inkSubtle}
                style={[styles.input, { flex: 1.4 }]}
              />
            </View>

            <Text style={styles.label}>Your Phone (Optional)</Text>
            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder="+91 Phone"
              keyboardType="phone-pad"
              placeholderTextColor={COLORS.inkSubtle}
              style={styles.input}
            />
          </ScrollView>

          <View style={styles.footerRow}>
            {isFirstTime && (
              <Pressable onPress={onSkip} style={styles.skipBtn}>
                <Text style={styles.skipText}>Skip for now</Text>
              </Pressable>
            )}
            <Pressable
              onPress={handleSave}
              disabled={saving}
              style={[styles.saveBtn, { flex: 1 }]}
            >
              {saving ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <Text style={styles.saveText}>Save Medical ID</Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

interface CrashMedicalQrModalProps {
  visible: boolean;
  incident: IncidentOut | null;
  profile: MedicalProfileIn | null;
  qrValue: string;
  onClose: () => void;
  onTrackAmbulance?: () => void;
}

export function CrashMedicalQrModal({
  visible,
  incident,
  profile,
  qrValue,
  onClose,
  onTrackAmbulance,
}: CrashMedicalQrModalProps) {
  const blood =
    (incident?.blood_group && incident.blood_group !== "UNKNOWN"
      ? incident.blood_group
      : profile?.blood_group) || "UNKNOWN";
  const flags =
    profile?.surgical_red_flags?.length
      ? profile.surgical_red_flags
      : incident?.pre_op_red_flags ?? [];

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <View style={styles.iconRow}>
              <QrIcon size={22} color={COLORS.alert} />
              <Text style={styles.sheetTitle}>Victim Medical QR Card</Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>✕</Text>
            </Pressable>
          </View>
          <Text style={styles.helper}>
            Scan for blood group, pre-op surgical flags, and emergency packet
            even without internet.
          </Text>

          <View style={styles.qrBox}>
            <QrCodeSvg value={qrValue} size={172} />
            <Text style={styles.qrBlood}>BLOOD GROUP: {blood}</Text>
            {flags.length > 0 && (
              <Text style={styles.qrFlags}>
                RED FLAGS: {flags.join(" · ").replace(/_/g, " ")}
              </Text>
            )}
            {profile?.full_name ? (
              <Text style={styles.qrMeta}>Patient: {profile.full_name}</Text>
            ) : null}
            {incident?.matched_hospital_name ? (
              <Text style={styles.qrMeta}>
                Routing → {incident.matched_hospital_name}
              </Text>
            ) : null}
          </View>

          <View style={styles.footerRow}>
            {onTrackAmbulance && incident && (
              <Pressable onPress={onTrackAmbulance} style={[styles.saveBtn, { flex: 1, backgroundColor: COLORS.unit108 }]}>
                <Text style={styles.saveText}>Track My 108 →</Text>
              </Pressable>
            )}
            <Pressable onPress={onClose} style={styles.skipBtn}>
              <Text style={styles.skipText}>Done</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

interface TriageSentModalProps {
  guidance: TriageGuidanceOut | null;
  avpu: AVPUState;
  airwayOk: boolean;
  heavyBleeding: boolean;
  helmetOn: boolean;
  hospitalName?: string | null;
  onClose: () => void;
}

export function TriageSentModal({
  guidance,
  avpu,
  airwayOk,
  heavyBleeding,
  helmetOn,
  hospitalName,
  onClose,
}: TriageSentModalProps) {
  return (
    <Modal visible={!!guidance} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.iconRow}>
            <CheckCircleIcon size={28} color={COLORS.safe} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.eyebrow, { color: COLORS.safe }]}>
                SYNCED LIVE · PRANA-108
              </Text>
              <Text style={styles.sheetTitle}>Triage Update Sent!</Text>
            </View>
          </View>
          <Text style={styles.helper}>
            Sent to the 108 ambulance crew and{" "}
            {hospitalName || "the assigned Trauma ER"}.
          </Text>
          {guidance && (
            <View style={styles.summaryGrid}>
              <View style={styles.summaryCell}>
                <Text style={styles.sumLabel}>SEVERITY</Text>
                <Text style={[styles.sumVal, { color: COLORS.alert }]}>
                  {guidance.computed_severity}
                </Text>
              </View>
              <View style={styles.summaryCell}>
                <Text style={styles.sumLabel}>AVPU</Text>
                <Text style={styles.sumVal}>{avpu}</Text>
              </View>
              <View style={styles.summaryCell}>
                <Text style={styles.sumLabel}>AIRWAY</Text>
                <Text style={styles.sumVal}>{airwayOk ? "Clear" : "Blocked"}</Text>
              </View>
              <View style={styles.summaryCell}>
                <Text style={styles.sumLabel}>BLEEDING</Text>
                <Text style={styles.sumVal}>{heavyBleeding ? "Heavy" : "No"}</Text>
              </View>
            </View>
          )}
          <Text style={styles.qrMeta}>
            Helmet: {helmetOn ? "ON (Do NOT Remove)" : "OFF"} · Ref:{" "}
            {guidance?.incident_id}
          </Text>
          <Pressable onPress={onClose} style={styles.saveBtn}>
            <Text style={styles.saveText}>Done</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(27,35,33,0.58)",
    justifyContent: "center",
    padding: 16,
  },
  sheet: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    padding: 18,
    gap: 12,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  iconRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  eyebrow: {
    color: COLORS.unit108,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
  },
  sheetTitle: { color: COLORS.ink, fontSize: 18, fontWeight: "900" },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.cardMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: { color: COLORS.ink, fontSize: 15, fontWeight: "900" },
  helper: { color: COLORS.inkMuted, fontSize: 13, lineHeight: 18 },
  label: { color: COLORS.ink, fontSize: 12, fontWeight: "800", marginTop: 2 },
  input: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.ink,
  },
  row2: { flexDirection: "row", gap: 8 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipAlert: { backgroundColor: COLORS.alert, borderColor: COLORS.alert },
  chipDark: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  chipText: { color: COLORS.ink, fontSize: 12, fontWeight: "800" },
  chipTextLight: { color: COLORS.white },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: 4 },
  footerRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  skipBtn: {
    minHeight: 48,
    paddingHorizontal: 18,
    borderRadius: RADII.md,
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  skipText: { color: COLORS.ink, fontSize: 13, fontWeight: "800" },
  saveBtn: {
    minHeight: 48,
    paddingHorizontal: 18,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  saveText: { color: COLORS.white, fontSize: 14, fontWeight: "900" },
  qrBox: {
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
  },
  qrBlood: {
    color: COLORS.alert,
    fontSize: 14,
    fontWeight: "900",
    marginTop: 4,
  },
  qrFlags: {
    color: COLORS.ink,
    fontSize: 11,
    fontWeight: "800",
    textAlign: "center",
  },
  qrMeta: {
    color: COLORS.inkMuted,
    fontSize: 11,
    fontWeight: "700",
    textAlign: "center",
  },
  summaryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  summaryCell: {
    width: "48%",
    backgroundColor: COLORS.cardMuted,
    borderRadius: RADII.md,
    padding: 10,
  },
  sumLabel: { color: COLORS.inkSubtle, fontSize: 10, fontWeight: "800" },
  sumVal: { color: COLORS.ink, fontSize: 14, fontWeight: "900", marginTop: 2 },
});
