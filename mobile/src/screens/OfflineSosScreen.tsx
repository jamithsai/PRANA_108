import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import * as SMS from "expo-sms";
import { QrCodeSvg } from "../components/QrCodeSvg";
import type { MobileStrings } from "../lib/i18n";
import { decodeOfflineSOSLocal, encodeOfflineSOSLocal } from "../lib/offlineSos";
import { COLORS, RADII } from "../theme/tokens";
import type {
  AVPUState,
  IncidentMechanism,
  OfflineSOSDecodeResponse,
  Severity,
} from "../types/contracts";
import { WifiOffIcon } from "../components/Icons";

interface OfflineSosScreenProps {
  strings: MobileStrings;
  coords: { lat: number; lng: number };
  avpu: AVPUState;
  airwayOk: boolean;
  heavyBleeding: boolean;
  helmetOn: boolean;
  peakG: number;
  onVerifyGatewayDecode: (packetB64: string) => Promise<OfflineSOSDecodeResponse>;
}

const SEVERITIES: Severity[] = ["CRITICAL", "URGENT", "MODERATE"];
const MECHANISMS: { value: IncidentMechanism; label: string }[] = [
  { value: "TWO_WHEELER_COLLISION", label: "2-Wheeler" },
  { value: "HIGHWAY_HIGH_SPEED", label: "Highway" },
  { value: "PEDESTRIAN_STRIKE", label: "Pedestrian" },
  { value: "ROLLOVER", label: "Rollover" },
];

export function OfflineSosScreen({
  strings,
  coords,
  avpu,
  airwayOk,
  heavyBleeding,
  helmetOn,
  peakG,
  onVerifyGatewayDecode,
}: OfflineSosScreenProps) {
  const [severity, setSeverity] = useState<Severity>("CRITICAL");
  const [mechanism, setMechanism] = useState<IncidentMechanism>(
    "TWO_WHEELER_COLLISION"
  );
  const [copied, setCopied] = useState(false);
  const [smsNote, setSmsNote] = useState<string | null>(null);
  const [gatewayBusy, setGatewayBusy] = useState(false);
  const [gatewayResult, setGatewayResult] = useState<string | null>(null);

  const encoded = useMemo(
    () =>
      encodeOfflineSOSLocal({
        version: 2,
        lat: coords.lat,
        lng: coords.lng,
        severity,
        mechanism,
        avpu,
        airway_ok: airwayOk,
        heavy_bleeding: heavyBleeding,
        helmet_on: helmetOn,
        peak_g: peakG,
      }),
    [coords.lat, coords.lng, severity, mechanism, avpu, airwayOk, heavyBleeding, helmetOn, peakG]
  );

  const localDecoded = useMemo(() => {
    try {
      return decodeOfflineSOSLocal(encoded.packet_b64);
    } catch {
      return null;
    }
  }, [encoded.packet_b64]);

  const handleSendSms = async () => {
    setSmsNote(null);
    try {
      const available = await SMS.isAvailableAsync();
      if (!available) {
        await Clipboard.setStringAsync(encoded.packet_b64);
        const msg =
          Platform.OS === "web"
            ? "SMS composer is only on Android/iOS phones. Payload copied to clipboard for testing."
            : "Device SMS is unavailable (simulator). Payload copied to clipboard.";
        setSmsNote(msg);
        if (Platform.OS !== "web") {
          Alert.alert("SMS Unavailable on Simulator", msg);
        }
        return;
      }
      const res = await SMS.sendSMSAsync(["108"], encoded.packet_b64);
      setSmsNote(`SMS composer closed with status: ${res.result}`);
    } catch (err) {
      setSmsNote(err instanceof Error ? err.message : "Could not open SMS composer");
    }
  };

  const handleCopy = async () => {
    await Clipboard.setStringAsync(encoded.packet_b64);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleGatewayVerify = async () => {
    setGatewayBusy(true);
    setGatewayResult(null);
    try {
      const res = await onVerifyGatewayDecode(encoded.packet_b64);
      setGatewayResult(
        `Gateway verified CRC ${res.crc16_hex} (${res.byte_length}B) & created incident ${res.incident?.id.slice(0, 8) ?? ""}`
      );
    } catch (err) {
      setGatewayResult(
        err instanceof Error
          ? `Server offline/error: ${err.message}`
          : "Gateway verification failed"
      );
    } finally {
      setGatewayBusy(false);
    }
  };

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {/* Header + Packet Summary */}
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <WifiOffIcon size={20} color={COLORS.unit108} />
          <Text style={styles.cardTitle}>{strings.offlineCardTitle}</Text>
        </View>
        <Text style={styles.helperText}>{strings.offlineCardSub}</Text>

        {/* Quick Severity & Mechanism selectors */}
        <Text style={styles.label}>Severity</Text>
        <View style={styles.chipRow}>
          {SEVERITIES.map((sev) => {
            const active = sev === severity;
            return (
              <Pressable
                key={sev}
                onPress={() => setSeverity(sev)}
                style={[styles.chip, active && styles.chipActiveAlert]}
              >
                <Text style={[styles.chipText, active && styles.chipTextWhite]}>
                  {sev}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>Crash Mechanism</Text>
        <View style={styles.chipRow}>
          {MECHANISMS.map((m) => {
            const active = m.value === mechanism;
            return (
              <Pressable
                key={m.value}
                onPress={() => setMechanism(m.value)}
                style={[styles.chip, active && styles.chipActiveDark]}
              >
                <Text style={[styles.chipText, active && styles.chipTextWhite]}>
                  {m.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Encoded Token Box */}
        <View style={styles.tokenBox}>
          <Text style={styles.tokenLabel}>SMS PAYLOAD (ASCII)</Text>
          <Text selectable style={styles.tokenText}>
            {encoded.packet_b64}
          </Text>
          <View style={styles.statsRow}>
            <Text style={styles.statBadge}>
              {strings.bytesLabel}: {encoded.byte_length}B / 160B
            </Text>
            <Text style={styles.statBadge}>
              {strings.checksumLabel}: {encoded.crc16_hex}
            </Text>
          </View>
          {localDecoded && (
            <Text style={styles.crcVerified}>
              Local CRC-16-CCITT Verified ({localDecoded.payload.lat},{" "}
              {localDecoded.payload.lng} • {localDecoded.payload.peak_g}G)
            </Text>
          )}
        </View>

        {/* Primary SMS Button */}
        <Pressable
          onPress={handleSendSms}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.primaryBtn,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.primaryBtnText}>{strings.sendSmsBtn}</Text>
        </Pressable>

        <View style={styles.twoCol}>
          <Pressable
            onPress={handleCopy}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.secondaryBtn,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.secondaryBtnText}>
              {copied ? strings.copiedLabel : strings.copySmsBtn}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleGatewayVerify}
            disabled={gatewayBusy}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.secondaryBtn,
              styles.secondaryBtnUnit,
              pressed && styles.pressed,
            ]}
          >
            {gatewayBusy ? (
              <ActivityIndicator color={COLORS.unit108} />
            ) : (
              <Text style={styles.secondaryBtnUnitText}>
                {strings.decodeTestBtn}
              </Text>
            )}
          </Pressable>
        </View>

        {!!smsNote && <Text style={styles.noteText}>{smsNote}</Text>}
        {!!gatewayResult && (
          <View style={styles.gatewayBanner}>
            <Text style={styles.gatewayBannerText}>{gatewayResult}</Text>
          </View>
        )}
      </View>

      {/* Scannable QR Code Card */}
      <View style={styles.qrCard}>
        <Text style={styles.cardTitle}>Relay QR Code for Passing Vehicles</Text>
        <Text style={styles.helperText}>
          If your phone has zero signal, a passing driver or responder can scan
          this QR code to forward your exact GPS + trauma packet to 108.
        </Text>
        <QrCodeSvg value={encoded.packet_b64} size={196} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { padding: 14, gap: 14, paddingBottom: 28 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 10,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  cardTitle: {
    color: COLORS.ink,
    fontSize: 16,
    fontWeight: "800",
    flexShrink: 1,
  },
  helperText: {
    color: COLORS.inkMuted,
    fontSize: 13,
    lineHeight: 18,
  },
  label: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: "800",
    marginTop: 2,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    minHeight: 42,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.cardElevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    justifyContent: "center",
  },
  chipActiveAlert: {
    backgroundColor: COLORS.alert,
    borderColor: COLORS.alert,
  },
  chipActiveDark: {
    backgroundColor: COLORS.ink,
    borderColor: COLORS.ink,
  },
  chipText: {
    fontSize: 12,
    fontWeight: "800",
    color: COLORS.ink,
  },
  chipTextWhite: {
    color: COLORS.white,
  },
  tokenBox: {
    backgroundColor: COLORS.ink,
    borderRadius: RADII.md,
    padding: 14,
    gap: 6,
  },
  tokenLabel: {
    color: "#9DB0AA",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
  },
  tokenText: {
    color: "#F2F0EA",
    fontSize: 15,
    fontWeight: "700",
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
  },
  statsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 4,
  },
  statBadge: {
    color: "#C9D1CE",
    fontSize: 12,
    fontWeight: "700",
  },
  crcVerified: {
    color: "#7BD3B5",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 2,
  },
  primaryBtn: {
    minHeight: 60,
    borderRadius: RADII.md,
    backgroundColor: COLORS.alert,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  primaryBtnText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "900",
    textAlign: "center",
  },
  twoCol: {
    flexDirection: "row",
    gap: 8,
  },
  secondaryBtn: {
    flex: 1,
    minHeight: 56,
    borderRadius: RADII.md,
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  secondaryBtnText: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: "800",
    textAlign: "center",
  },
  secondaryBtnUnit: {
    backgroundColor: COLORS.unit108Bg,
    borderColor: COLORS.unit108Border,
  },
  secondaryBtnUnitText: {
    color: COLORS.unit108,
    fontSize: 13,
    fontWeight: "800",
    textAlign: "center",
  },
  noteText: {
    color: COLORS.inkMuted,
    fontSize: 12,
    fontWeight: "600",
  },
  gatewayBanner: {
    backgroundColor: COLORS.safeBg,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.safeBorder,
    padding: 10,
  },
  gatewayBannerText: {
    color: COLORS.safe,
    fontSize: 12,
    fontWeight: "800",
  },
  qrCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    alignItems: "center",
    gap: 10,
  },
  pressed: { opacity: 0.85 },
});
