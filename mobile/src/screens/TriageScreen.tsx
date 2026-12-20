import React, { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Speech from "expo-speech";
import { buildLocalFallbackGuidance, type MobileStrings } from "../lib/i18n";
import { COLORS, RADII } from "../theme/tokens";
import type {
  AVPUState,
  LanguageCode,
  TriageGuidanceOut,
  TriageStepOut,
} from "../types/contracts";
import { ShieldIcon, VolumeIcon } from "../components/Icons";

interface TriageScreenProps {
  lang: LanguageCode;
  onChangeLang: (lang: LanguageCode) => void;
  strings: MobileStrings;
  activeIncidentId: string | null;
  avpu: AVPUState;
  airwayOk: boolean;
  heavyBleeding: boolean;
  helmetOn: boolean;
  onChangeAvpu: (v: AVPUState) => void;
  onChangeAirway: (v: boolean) => void;
  onChangeBleeding: (v: boolean) => void;
  onChangeHelmet: (v: boolean) => void;
  remoteGuidance: TriageGuidanceOut | null;
  submitting: boolean;
  onSubmitTriage: () => Promise<void>;
}

const LANG_OPTIONS: { code: LanguageCode; label: string }[] = [
  { code: "en", label: "EN" },
  { code: "hi", label: "हिन्दी" },
  { code: "or", label: "ଓଡ଼ିଆ" },
];

const AVPU_ORDER: AVPUState[] = ["A", "V", "P", "U"];

export function TriageScreen({
  lang,
  onChangeLang,
  strings,
  activeIncidentId,
  avpu,
  airwayOk,
  heavyBleeding,
  helmetOn,
  onChangeAvpu,
  onChangeAirway,
  onChangeBleeding,
  onChangeHelmet,
  remoteGuidance,
  submitting,
  onSubmitTriage,
}: TriageScreenProps) {
  const [speaking, setSpeaking] = useState(false);

  const fallback = buildLocalFallbackGuidance({
    avpu,
    airwayOk,
    heavyBleeding,
    helmetOn,
    lang,
  });

  const steps: TriageStepOut[] =
    remoteGuidance && remoteGuidance.lang === lang
      ? remoteGuidance.steps
      : fallback.steps;
  const voiceSummary =
    remoteGuidance && remoteGuidance.lang === lang
      ? remoteGuidance.summary_voice_text
      : fallback.summaryVoice;

  const handleToggleVoice = () => {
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

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
    >
      {/* Language Switcher */}
      <View style={styles.langRow}>
        {LANG_OPTIONS.map((opt) => {
          const active = opt.code === lang;
          return (
            <Pressable
              key={opt.code}
              onPress={() => onChangeLang(opt.code)}
              accessibilityRole="button"
              style={[styles.langBtn, active && styles.langBtnActive]}
            >
              <Text
                style={[styles.langBtnText, active && styles.langBtnTextActive]}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Section 134A & PM-RAHAT Legal Shield */}
      <View style={styles.legalCard}>
        <View style={styles.legalHeader}>
          <ShieldIcon size={22} color={COLORS.safe} />
          <Text style={styles.legalHeadline}>{strings.legalHeadline}</Text>
        </View>
        <Text style={styles.legalRef}>{strings.legalLawRef}</Text>
        <Text style={styles.legalBody}>{strings.legalBody}</Text>
        <View style={styles.pmBox}>
          <Text style={styles.pmTitle}>{strings.pmRahatTitle}</Text>
          <Text style={styles.pmBody}>{strings.pmRahatBody}</Text>
        </View>
      </View>

      {/* 4 Big-Button Triage Checks */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>{strings.triageTitle}</Text>
        <Text style={styles.helperText}>{strings.triageSubtitle}</Text>

        {/* 1. AVPU */}
        <Text style={styles.question}>{strings.qAvpu}</Text>
        <View style={styles.avpuGrid}>
          {AVPU_ORDER.map((code) => {
            const selected = avpu === code;
            const info = strings.avpuLabels[code];
            return (
              <Pressable
                key={code}
                onPress={() => onChangeAvpu(code)}
                accessibilityRole="button"
                style={[
                  styles.avpuBtn,
                  selected && styles.choiceActive,
                ]}
              >
                <Text
                  style={[
                    styles.avpuShort,
                    selected && styles.choiceTextActive,
                  ]}
                >
                  {info.short}
                </Text>
                <Text
                  style={[
                    styles.avpuDesc,
                    selected && styles.choiceSubActive,
                  ]}
                >
                  {info.desc}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* 2. Breathing */}
        <Text style={styles.question}>{strings.qAirway}</Text>
        <View style={styles.ynRow}>
          <Pressable
            onPress={() => onChangeAirway(true)}
            style={[styles.ynBtn, airwayOk && styles.ynSafeActive]}
          >
            <Text style={[styles.ynText, airwayOk && styles.choiceTextActive]}>
              {strings.yes} (OK)
            </Text>
          </Pressable>
          <Pressable
            onPress={() => onChangeAirway(false)}
            style={[styles.ynBtn, !airwayOk && styles.ynAlertActive]}
          >
            <Text style={[styles.ynText, !airwayOk && styles.choiceTextActive]}>
              {strings.no} (Blocked)
            </Text>
          </Pressable>
        </View>

        {/* 3. Bleeding */}
        <Text style={styles.question}>{strings.qBleeding}</Text>
        <View style={styles.ynRow}>
          <Pressable
            onPress={() => onChangeBleeding(true)}
            style={[styles.ynBtn, heavyBleeding && styles.ynAlertActive]}
          >
            <Text
              style={[styles.ynText, heavyBleeding && styles.choiceTextActive]}
            >
              {strings.yes}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => onChangeBleeding(false)}
            style={[styles.ynBtn, !heavyBleeding && styles.ynSafeActive]}
          >
            <Text
              style={[styles.ynText, !heavyBleeding && styles.choiceTextActive]}
            >
              {strings.no}
            </Text>
          </Pressable>
        </View>

        {/* 4. Helmet / Spine */}
        <Text style={styles.question}>{strings.qHelmet}</Text>
        <View style={styles.ynRow}>
          <Pressable
            onPress={() => onChangeHelmet(true)}
            style={[styles.ynBtn, helmetOn && styles.ynWarningActive]}
          >
            <Text style={[styles.ynText, helmetOn && styles.choiceTextActive]}>
              {strings.yes}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => onChangeHelmet(false)}
            style={[styles.ynBtn, !helmetOn && styles.ynSafeActive]}
          >
            <Text style={[styles.ynText, !helmetOn && styles.choiceTextActive]}>
              {strings.no}
            </Text>
          </Pressable>
        </View>

        <Pressable
          onPress={onSubmitTriage}
          disabled={submitting}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.submitBtn,
            pressed && styles.pressed,
          ]}
        >
          {submitting ? (
            <ActivityIndicator color={COLORS.white} />
          ) : (
            <Text style={styles.submitBtnText}>
              {activeIncidentId
                ? strings.submitTriageBtn
                : "Generate Local Guidance (No Active Crash Yet)"}
            </Text>
          )}
        </Pressable>
      </View>

      {/* Voice + Step-by-Step Stabilization Guidance */}
      <View style={styles.card}>
        <Pressable
          onPress={handleToggleVoice}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.voiceBtn,
            speaking ? styles.voiceBtnStop : styles.voiceBtnPlay,
            pressed && styles.pressed,
          ]}
        >
          <VolumeIcon size={20} color={COLORS.white} />
          <Text style={styles.voiceBtnText}>
            {speaking ? strings.voiceStopBtn : strings.voiceReadBtn}
          </Text>
        </Pressable>

        {steps.map((step) => (
          <View key={step.order} style={styles.stepCard}>
            <Text style={styles.stepTitle}>{step.title}</Text>
            <Text style={styles.stepBody}>{step.instruction}</Text>
            {!!step.critical_warning && (
              <View style={styles.warningBox}>
                <Text style={styles.warningText}>
                  WARNING: {step.critical_warning}
                </Text>
              </View>
            )}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { padding: 14, gap: 14, paddingBottom: 28 },
  langRow: {
    flexDirection: "row",
    gap: 8,
  },
  langBtn: {
    flex: 1,
    minHeight: 56,
    borderRadius: RADII.md,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  langBtnActive: {
    backgroundColor: COLORS.ink,
    borderColor: COLORS.ink,
  },
  langBtnText: {
    color: COLORS.ink,
    fontSize: 15,
    fontWeight: "800",
  },
  langBtnTextActive: {
    color: COLORS.white,
  },
  legalCard: {
    backgroundColor: COLORS.safeBg,
    borderRadius: RADII.lg,
    borderWidth: 1.5,
    borderColor: COLORS.safe,
    padding: 16,
    gap: 8,
  },
  legalHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  legalHeadline: {
    flex: 1,
    color: COLORS.ink,
    fontSize: 15,
    fontWeight: "900",
  },
  legalRef: {
    color: COLORS.safe,
    fontSize: 12,
    fontWeight: "800",
  },
  legalBody: {
    color: COLORS.ink,
    fontSize: 13,
    lineHeight: 18,
  },
  pmBox: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.safeBorder,
    padding: 10,
    gap: 2,
  },
  pmTitle: {
    color: COLORS.safe,
    fontSize: 13,
    fontWeight: "800",
  },
  pmBody: {
    color: COLORS.inkMuted,
    fontSize: 12,
    lineHeight: 17,
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 10,
  },
  cardTitle: {
    color: COLORS.ink,
    fontSize: 16,
    fontWeight: "800",
  },
  helperText: {
    color: COLORS.inkMuted,
    fontSize: 13,
  },
  question: {
    color: COLORS.ink,
    fontSize: 14,
    fontWeight: "800",
    marginTop: 4,
  },
  avpuGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  avpuBtn: {
    width: "48.5%",
    minHeight: 62,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.cardElevated,
    padding: 10,
    justifyContent: "center",
  },
  choiceActive: {
    backgroundColor: COLORS.unit108,
    borderColor: COLORS.unit108,
  },
  avpuShort: {
    color: COLORS.ink,
    fontSize: 14,
    fontWeight: "800",
  },
  avpuDesc: {
    color: COLORS.inkMuted,
    fontSize: 11,
    marginTop: 2,
  },
  choiceTextActive: {
    color: COLORS.white,
  },
  choiceSubActive: {
    color: "#E0ECF1",
  },
  ynRow: {
    flexDirection: "row",
    gap: 8,
  },
  ynBtn: {
    flex: 1,
    minHeight: 56,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.cardElevated,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  ynSafeActive: {
    backgroundColor: COLORS.safe,
    borderColor: COLORS.safe,
  },
  ynAlertActive: {
    backgroundColor: COLORS.alert,
    borderColor: COLORS.alert,
  },
  ynWarningActive: {
    backgroundColor: COLORS.warning,
    borderColor: COLORS.warning,
  },
  ynText: {
    color: COLORS.ink,
    fontSize: 14,
    fontWeight: "800",
  },
  submitBtn: {
    minHeight: 58,
    borderRadius: RADII.md,
    backgroundColor: COLORS.unit108,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    marginTop: 6,
  },
  submitBtnText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "800",
    textAlign: "center",
  },
  voiceBtn: {
    minHeight: 58,
    borderRadius: RADII.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
  },
  voiceBtnPlay: {
    backgroundColor: COLORS.safe,
  },
  voiceBtnStop: {
    backgroundColor: COLORS.alert,
  },
  voiceBtnText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "800",
  },
  stepCard: {
    backgroundColor: COLORS.cardElevated,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 4,
  },
  stepTitle: {
    color: COLORS.ink,
    fontSize: 14,
    fontWeight: "800",
  },
  stepBody: {
    color: COLORS.inkMuted,
    fontSize: 13,
    lineHeight: 19,
  },
  warningBox: {
    backgroundColor: COLORS.alertBg,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: COLORS.alertBorder,
    padding: 8,
    marginTop: 4,
  },
  warningText: {
    color: COLORS.alert,
    fontSize: 12,
    fontWeight: "800",
  },
  pressed: { opacity: 0.85 },
});
