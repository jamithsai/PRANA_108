import React, { useEffect } from "react";
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import * as Speech from "expo-speech";
import { COLORS, RADII } from "../theme/tokens";
import { AlertIcon } from "./Icons";

interface CountdownOverlayProps {
  visible: boolean;
  secondsLeft: number;
  title: string;
  cancelLabel: string;
  speechText: string;
  speechLang: string;
  hospitalName?: string | null;
  peakG?: number | null;
  onCancel: () => void;
  onConfirmNow: () => void;
}

export function CountdownOverlay({
  visible,
  secondsLeft,
  title,
  cancelLabel,
  speechText,
  speechLang,
  hospitalName,
  peakG,
  onCancel,
  onConfirmNow,
}: CountdownOverlayProps) {
  useEffect(() => {
    if (!visible) return;
    try {
      Speech.stop();
      Speech.speak(speechText, {
        language: speechLang,
        rate: 0.96,
      });
    } catch {
      // Ignore on environments without TTS
    }
    return () => {
      try {
        Speech.stop();
      } catch {
        // ignore
      }
    };
  }, [visible, speechText, speechLang]);

  useEffect(() => {
    if (!visible || Platform.OS === "web") return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
      () => undefined
    );
  }, [visible, secondsLeft]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.badgeRow}>
            <AlertIcon size={22} color={COLORS.alert} />
            <Text style={styles.badgeText}>10-SECOND FALSE ALARM WINDOW</Text>
          </View>

          <Text style={styles.title}>{title}</Text>

          <View style={styles.counterRing}>
            <Text style={styles.counterNumber}>{secondsLeft}</Text>
            <Text style={styles.counterUnit}>SEC</Text>
          </View>

          {peakG != null && (
            <Text style={styles.metaText}>
              Impact Measured: {peakG.toFixed(1)}G
              {hospitalName ? ` • Routing to ${hospitalName}` : ""}
            </Text>
          )}

          <Pressable
            onPress={onCancel}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.cancelBtn,
              pressed && styles.btnPressed,
            ]}
          >
            <Text style={styles.cancelBtnText}>{cancelLabel}</Text>
          </Pressable>

          <Pressable
            onPress={onConfirmNow}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.confirmBtn,
              pressed && styles.btnPressed,
            ]}
          >
            <Text style={styles.confirmBtnText}>
              Confirm Real Crash — Open Triage & 108 Status
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(27, 35, 33, 0.82)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  card: {
    width: "100%",
    maxWidth: 440,
    backgroundColor: COLORS.card,
    borderRadius: RADII.xl,
    borderWidth: 2,
    borderColor: COLORS.alert,
    padding: 22,
    alignItems: "center",
  },
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.alertBg,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    marginBottom: 14,
  },
  badgeText: {
    color: COLORS.alert,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.7,
  },
  title: {
    color: COLORS.ink,
    fontSize: 20,
    fontWeight: "800",
    textAlign: "center",
    marginBottom: 18,
  },
  counterRing: {
    width: 132,
    height: 132,
    borderRadius: 66,
    borderWidth: 6,
    borderColor: COLORS.alert,
    backgroundColor: COLORS.alertBg,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  counterNumber: {
    fontSize: 54,
    fontWeight: "900",
    color: COLORS.alert,
    lineHeight: 58,
  },
  counterUnit: {
    fontSize: 12,
    fontWeight: "800",
    color: COLORS.inkMuted,
    letterSpacing: 1.4,
  },
  metaText: {
    color: COLORS.inkMuted,
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
    marginBottom: 18,
  },
  cancelBtn: {
    width: "100%",
    minHeight: 72,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.alert,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 12,
  },
  cancelBtnText: {
    color: COLORS.white,
    fontSize: 17,
    fontWeight: "900",
    textAlign: "center",
    letterSpacing: 0.4,
  },
  confirmBtn: {
    width: "100%",
    minHeight: 56,
    borderRadius: RADII.md,
    backgroundColor: COLORS.unit108Bg,
    borderWidth: 1,
    borderColor: COLORS.unit108Border,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  confirmBtnText: {
    color: COLORS.unit108,
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
  },
  btnPressed: {
    opacity: 0.86,
  },
});
