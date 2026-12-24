import React, { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { AmbulanceIcon, HospitalIcon, LockIcon, ShieldIcon } from "../components/Icons";
import { COLORS, RADII } from "../theme/tokens";
import type { PublicIncidentTrackOut } from "../types/contracts";

interface PublicTrackScreenProps {
  trackingToken: string | null;
  trackData: PublicIncidentTrackOut | null;
  loading: boolean;
  error: string | null;
  onLookupToken: (code: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  onCancel: () => Promise<void>;
  onClear: () => void;
  onGoToDemo: () => void;
  onGoToAid: () => void;
}

export function PublicTrackScreen({
  trackingToken,
  trackData,
  loading,
  error,
  onLookupToken,
  onRefresh,
  onCancel,
  onClear,
  onGoToDemo,
  onGoToAid,
}: PublicTrackScreenProps) {
  const [inputCode, setInputCode] = useState("");
  const [copied, setCopied] = useState(false);

  if (!trackData) {
    return (
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <View style={styles.inline}>
            <LockIcon size={18} color={COLORS.unit108} />
            <Text style={styles.eyebrow}>PRIVATE CITIZEN TRACKER</Text>
          </View>
          <Text style={styles.title}>Track Your 108 Ambulance</Text>
          <Text style={styles.body}>
            For privacy, public users see <Text style={styles.bold}>only their own 108 dispatch</Text> — never other people&apos;s crashes or the city-wide fleet.
          </Text>

          {!!error && <Text style={styles.errText}>{error}</Text>}

          <Pressable onPress={onGoToDemo} style={styles.alertBtn}>
            <Text style={styles.btnTextLight}>Start Crash Demo (Auto-Dispatch 108)</Text>
          </Pressable>
          <Pressable onPress={onGoToAid} style={styles.secBtn}>
            <Text style={styles.secText}>Report Crash / Field Aid</Text>
          </Pressable>

          <View style={styles.divider} />
          <Text style={styles.label}>Have a family tracking code? (trk-...)</Text>
          <View style={styles.row}>
            <TextInput
              value={inputCode}
              onChangeText={setInputCode}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="trk-..."
              placeholderTextColor={COLORS.inkSubtle}
              style={[styles.input, { flex: 1 }]}
            />
            <Pressable
              disabled={loading || !inputCode.trim()}
              onPress={async () => {
                await onLookupToken(inputCode.trim());
                setInputCode("");
              }}
              style={[styles.lookupBtn, { cursor: "pointer" } as object]}
            >
              {loading ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <Text style={styles.btnTextLight}>Track</Text>
              )}
            </Pressable>
          </View>
        </View>
      </ScrollView>
    );
  }

  const { incident, assigned_ambulance: amb, destination_hospital: hosp } = trackData;

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <View style={styles.headRow}>
          <Text style={styles.eyebrow}>YOUR PRIVATE 108 DISPATCH</Text>
          <Text style={styles.sevBadge}>{incident.severity}</Text>
        </View>
        <Text style={styles.title}>
          {amb ? `${amb.callsign} is assigned` : "Assigning nearest 108 unit..."}
        </Text>
        <Text style={styles.meta}>
          Status: {incident.status.replace(/_/g, " ")}
          {incident.recommended_eta_minutes != null
            ? ` · ETA ~${incident.recommended_eta_minutes.toFixed(0)} min`
            : ""}
        </Text>

        {amb && (
          <View style={styles.ambBox}>
            <View style={styles.inline}>
              <AmbulanceIcon size={20} color={COLORS.unit108} />
              <Text style={styles.boldText}>
                {amb.callsign} ({amb.vehicle_type}) · {amb.base_station}
              </Text>
            </View>
            <View style={styles.track}>
              <View
                style={[
                  styles.fill,
                  { width: `${Math.min(100, Math.max(8, amb.progress_pct))}%` },
                ]}
              />
            </View>
            <Text style={styles.meta}>
              Route progress: {Math.round(amb.progress_pct)}%
            </Text>
          </View>
        )}

        {hosp && (
          <View style={styles.hospBox}>
            <View style={styles.inline}>
              <HospitalIcon size={18} color={COLORS.safe} />
              <Text style={styles.hospLabel}>DESTINATION TRAUMA HOSPITAL</Text>
            </View>
            <Text style={styles.hospName}>{hosp.name}</Text>
            {incident.referral_trap_avoided && incident.referral_trap_reason ? (
              <Text style={styles.trapNote}>
                Anti-Referral: {incident.referral_trap_reason}
              </Text>
            ) : null}
          </View>
        )}

        <View style={styles.row}>
          <Pressable onPress={onRefresh} disabled={loading} style={[styles.secBtn, { flex: 1 }]}>
            {loading ? (
              <ActivityIndicator color={COLORS.unit108} />
            ) : (
              <Text style={styles.secText}>Refresh</Text>
            )}
          </Pressable>
          <Pressable
            onPress={async () => {
              if (!trackingToken) return;
              await Clipboard.setStringAsync(trackingToken);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
            style={[styles.secBtn, { flex: 1 }]}
          >
            <Text style={styles.secText}>{copied ? "Copied!" : "Share Code"}</Text>
          </Pressable>
        </View>

        <View style={styles.row}>
          {incident.status !== "CANCELLED" && (
            <Pressable onPress={onCancel} style={[styles.cancelBtn, { flex: 1 }]}>
              <Text style={styles.cancelText}>False Alarm — Cancel</Text>
            </Pressable>
          )}
          <Pressable onPress={onClear} style={styles.clearBtn}>
            <Text style={styles.secText}>Close</Text>
          </Pressable>
        </View>

        {!!error && <Text style={styles.errText}>{error}</Text>}

        <View style={styles.shieldNote}>
          <ShieldIcon size={15} color={COLORS.safe} />
          <Text style={styles.shieldText}>
            PII redacted on public tracking links. Only this single alert is visible.
          </Text>
        </View>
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
  inline: { flexDirection: "row", alignItems: "center", gap: 6 },
  eyebrow: { color: COLORS.unit108, fontSize: 10, fontWeight: "900", letterSpacing: 0.8 },
  title: { color: COLORS.ink, fontSize: 20, fontWeight: "900" },
  body: { color: COLORS.inkMuted, fontSize: 13, lineHeight: 19 },
  bold: { color: COLORS.ink, fontWeight: "800" },
  boldText: { color: COLORS.ink, fontSize: 13, fontWeight: "900", flex: 1 },
  meta: { color: COLORS.inkMuted, fontSize: 12, fontWeight: "700" },
  sevBadge: {
    backgroundColor: COLORS.alert,
    color: COLORS.white,
    fontSize: 10,
    fontWeight: "900",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    overflow: "hidden",
  },
  ambBox: {
    backgroundColor: COLORS.unit108Bg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.unit108Border,
    padding: 12,
    gap: 8,
  },
  track: {
    height: 10,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.white,
    overflow: "hidden",
  },
  fill: { height: "100%", borderRadius: RADII.pill, backgroundColor: COLORS.safe },
  hospBox: {
    backgroundColor: COLORS.safeBg,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.safeBorder,
    padding: 12,
    gap: 4,
  },
  hospLabel: { color: COLORS.safe, fontSize: 10, fontWeight: "900" },
  hospName: { color: COLORS.ink, fontSize: 15, fontWeight: "900" },
  trapNote: { color: COLORS.inkMuted, fontSize: 11, lineHeight: 16 },
  alertBtn: {
    minHeight: 50,
    borderRadius: RADII.md,
    backgroundColor: COLORS.alert,
    alignItems: "center",
    justifyContent: "center",
  },
  btnTextLight: { color: COLORS.white, fontSize: 14, fontWeight: "900" },
  secBtn: {
    minHeight: 46,
    borderRadius: RADII.md,
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  secText: { color: COLORS.ink, fontSize: 13, fontWeight: "800" },
  divider: { height: 1, backgroundColor: COLORS.border },
  label: { color: COLORS.ink, fontSize: 12, fontWeight: "800" },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  input: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: COLORS.ink,
  },
  lookupBtn: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelBtn: {
    minHeight: 44,
    borderRadius: RADII.md,
    backgroundColor: COLORS.alertBg,
    borderWidth: 1,
    borderColor: COLORS.alertBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelText: { color: COLORS.alert, fontSize: 12, fontWeight: "900" },
  clearBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: RADII.md,
    backgroundColor: COLORS.cardMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  errText: { color: COLORS.alert, fontSize: 12, fontWeight: "800" },
  shieldNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingTop: 4,
  },
  shieldText: { color: COLORS.inkSubtle, fontSize: 11, flex: 1 },
});
