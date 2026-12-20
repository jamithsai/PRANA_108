import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { CountdownOverlay } from "./src/components/CountdownOverlay";
import {
  ActivityIcon,
  AmbulanceIcon,
  HeartPulseIcon,
  WifiOffIcon,
} from "./src/components/Icons";
import { createPranaClient, DEFAULT_SERVER_URL } from "./src/lib/api";
import { MOBILE_I18N } from "./src/lib/i18n";
import {
  buildDeepPotholeTelemetry,
  buildHighwayCrashTelemetry,
  buildRuralDeadZoneTelemetry,
} from "./src/lib/scenarios";
import { GuardScreen } from "./src/screens/GuardScreen";
import { OfflineSosScreen } from "./src/screens/OfflineSosScreen";
import { StatusScreen } from "./src/screens/StatusScreen";
import { TriageScreen } from "./src/screens/TriageScreen";
import { COLORS, RADII } from "./src/theme/tokens";
import type {
  AVPUState,
  IncidentDetailOut,
  IncidentOut,
  LanguageCode,
  TriageGuidanceOut,
} from "./src/types/contracts";

type TabKey = "guard" | "triage" | "offline" | "status";

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>("guard");
  const [lang, setLang] = useState<LanguageCode>("en");
  const [serverUrl, setServerUrl] = useState<string>(DEFAULT_SERVER_URL);
  const [connectionState, setConnectionState] = useState<{
    status: "idle" | "checking" | "online" | "offline";
    detail: string;
  }>({ status: "idle", detail: "" });

  const [coords, setCoords] = useState<{
    lat: number;
    lng: number;
    source: "gps" | "fallback";
  }>({
    lat: 20.2362,
    lng: 85.7248,
    source: "fallback",
  });

  const [busyTrigger, setBusyTrigger] = useState(false);
  const [potholeBanner, setPotholeBanner] = useState<{
    title: string;
    subtitle: string;
    explanation?: string;
  } | null>(null);

  const [activeIncident, setActiveIncident] = useState<IncidentOut | null>(null);
  const [incidentDetail, setIncidentDetail] = useState<IncidentDetailOut | null>(
    null
  );
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  // 10-second False Alarm Countdown
  const [countdownVisible, setCountdownVisible] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(10);
  const [lastPeakG, setLastPeakG] = useState(8.4);

  // Bystander Triage state
  const [avpu, setAvpu] = useState<AVPUState>("P");
  const [airwayOk, setAirwayOk] = useState(true);
  const [heavyBleeding, setHeavyBleeding] = useState(true);
  const [helmetOn, setHelmetOn] = useState(true);
  const [submittingTriage, setSubmittingTriage] = useState(false);
  const [remoteGuidance, setRemoteGuidance] =
    useState<TriageGuidanceOut | null>(null);

  const strings = MOBILE_I18N[lang];
  const api = useMemo(() => createPranaClient(serverUrl), [serverUrl]);

  const handleTestConnection = useCallback(async () => {
    setConnectionState({ status: "checking", detail: "Pinging /api/health..." });
    try {
      const health = await api.getHealth();
      setConnectionState({
        status: "online",
        detail: `Connected (${health.hospitals_seeded} hospitals, ${health.ambulances_seeded} 108 units)`,
      });
    } catch (err) {
      setConnectionState({
        status: "offline",
        detail:
          err instanceof Error
            ? `Could not reach ${serverUrl}: ${err.message}`
            : "Server unreachable — offline SOS still works.",
      });
    }
  }, [api, serverUrl]);

  const refreshStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      let targetId = activeIncident?.id ?? null;
      if (!targetId) {
        const list = await api.listIncidents();
        if (list.length > 0) {
          targetId = list[0].id;
          setActiveIncident(list[0]);
        }
      }
      if (!targetId) {
        setIncidentDetail(null);
        return;
      }
      const detail = await api.getIncidentDetail(targetId);
      setActiveIncident(detail);
      setIncidentDetail(detail);
      if (detail.triage_guidance) {
        setRemoteGuidance(detail.triage_guidance);
      }
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : "Could not load dispatch status"
      );
    } finally {
      setStatusLoading(false);
    }
  }, [activeIncident?.id, api]);

  // Countdown tick
  useEffect(() => {
    if (!countdownVisible) return;
    if (secondsLeft <= 0) {
      setCountdownVisible(false);
      setActiveTab("status");
      refreshStatus();
      return;
    }
    const timer = setTimeout(() => {
      setSecondsLeft((s) => s - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [countdownVisible, secondsLeft, refreshStatus]);

  // Poll active incident detail when viewing Status tab
  useEffect(() => {
    if (activeTab !== "status" || !activeIncident?.id) return;
    refreshStatus();
    const interval = setInterval(() => {
      refreshStatus();
    }, 3000);
    return () => clearInterval(interval);
  }, [activeTab, activeIncident?.id, refreshStatus]);

  const startCrashFlow = useCallback(
    async (peakGOverride?: number) => {
      setBusyTrigger(true);
      setPotholeBanner(null);
      const peakG = peakGOverride ?? 8.4;
      setLastPeakG(peakG);

      const payload = buildHighwayCrashTelemetry(lang, coords);
      if (peakGOverride && payload.imu_features) {
        payload.imu_features.peak_g = peakGOverride;
      }

      try {
        const res = await api.ingestTelemetry(payload);
        setConnectionState((prev) => ({
          ...prev,
          status: "online",
          detail: "Crash telemetry accepted by 108 Command Center",
        }));
        if (res.incident) {
          setActiveIncident(res.incident);
          setIncidentDetail(null);
        }
      } catch {
        setConnectionState((prev) => ({
          ...prev,
          status: "offline",
          detail: "Server unreachable — using local SOS countdown & offline packet",
        }));
      } finally {
        setBusyTrigger(false);
        setSecondsLeft(10);
        setCountdownVisible(true);
      }
    },
    [api, coords, lang]
  );

  const handleCancelCountdown = useCallback(async () => {
    setCountdownVisible(false);
    if (activeIncident?.id) {
      try {
        const cancelled = await api.cancelIncident(activeIncident.id);
        setActiveIncident(cancelled);
        setIncidentDetail(null);
      } catch {
        // Ignore network failure on local cancel
      }
    }
  }, [activeIncident?.id, api]);

  const handleConfirmNow = useCallback(() => {
    setCountdownVisible(false);
    setActiveTab("triage");
    refreshStatus();
  }, [refreshStatus]);

  const handleTriggerPothole = useCallback(async () => {
    setBusyTrigger(true);
    setPotholeBanner(null);
    const payload = buildDeepPotholeTelemetry(lang, coords);
    try {
      const res = await api.ingestTelemetry(payload);
      setPotholeBanner({
        title: strings.potholeRejectedTitle,
        subtitle: strings.potholeRejectedSub,
        explanation: res.explanation,
      });
    } catch {
      setPotholeBanner({
        title: strings.potholeRejectedTitle,
        subtitle: strings.potholeRejectedSub,
        explanation:
          "Local kinematics gate: 89% vertical Z-impulse, 48ms duration -> classified POTHOLE_BUMP (no dispatch).",
      });
    } finally {
      setBusyTrigger(false);
    }
  }, [api, coords, lang, strings]);

  const handleTriggerDeadZone = useCallback(async () => {
    const deadZonePayload = buildRuralDeadZoneTelemetry(lang, null);
    setCoords({
      lat: deadZonePayload.lat,
      lng: deadZonePayload.lng,
      source: "fallback",
    });
    setLastPeakG(deadZonePayload.imu_features?.peak_g ?? 7.6);
    setPotholeBanner(null);
    setActiveTab("offline");
  }, [lang]);

  const handleSubmitTriage = useCallback(async () => {
    if (!activeIncident?.id) {
      setRemoteGuidance(null);
      return;
    }
    setSubmittingTriage(true);
    try {
      const guidance = await api.submitTriage(activeIncident.id, {
        avpu,
        airway_ok: airwayOk,
        heavy_bleeding: heavyBleeding,
        helmet_on: helmetOn,
        lang,
      });
      setRemoteGuidance(guidance);
    } catch {
      setRemoteGuidance(null);
    } finally {
      setSubmittingTriage(false);
    }
  }, [activeIncident?.id, airwayOk, api, avpu, heavyBleeding, helmetOn, lang]);

  const handleGatewayDecode = useCallback(
    async (packetB64: string) => {
      const decoded = await api.decodeOfflineSOS(packetB64, true);
      if (decoded.incident) {
        setActiveIncident(decoded.incident);
        setIncidentDetail(null);
      }
      return decoded;
    },
    [api]
  );

  const tabs: {
    key: TabKey;
    label: string;
    renderIcon: (color: string) => React.ReactNode;
  }[] = [
    {
      key: "guard",
      label: strings.tabs.guard,
      renderIcon: (c) => <ActivityIcon size={20} color={c} />,
    },
    {
      key: "triage",
      label: strings.tabs.triage,
      renderIcon: (c) => <HeartPulseIcon size={20} color={c} />,
    },
    {
      key: "offline",
      label: strings.tabs.offline,
      renderIcon: (c) => <WifiOffIcon size={20} color={c} />,
    },
    {
      key: "status",
      label: strings.tabs.status,
      renderIcon: (c) => <AmbulanceIcon size={20} color={c} />,
    },
  ];

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
        <StatusBar style="dark" />

        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.badge}>{strings.badge}</Text>
            <Text style={styles.title}>{strings.title}</Text>
            <Text style={styles.corridor}>{strings.corridorTag}</Text>
          </View>
          <View style={styles.headerRight}>
            {(["en", "hi", "or"] as LanguageCode[]).map((code) => (
              <Pressable
                key={code}
                onPress={() => setLang(code)}
                style={[styles.miniLang, lang === code && styles.miniLangActive]}
              >
                <Text
                  style={[
                    styles.miniLangText,
                    lang === code && styles.miniLangTextActive,
                  ]}
                >
                  {code === "en" ? "EN" : code === "hi" ? "हि" : "ଓ"}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Active Screen */}
        <View style={styles.body}>
          {activeTab === "guard" && (
            <GuardScreen
              strings={strings}
              serverUrl={serverUrl}
              onChangeServerUrl={setServerUrl}
              onTestConnection={handleTestConnection}
              connectionState={connectionState}
              coords={coords}
              onUpdateCoords={setCoords}
              potholeBanner={potholeBanner}
              busyTrigger={busyTrigger}
              onTriggerCrash={() => startCrashFlow(8.4)}
              onTriggerPothole={handleTriggerPothole}
              onTriggerDeadZone={handleTriggerDeadZone}
              onLiveHighGDetected={(g) => startCrashFlow(g)}
            />
          )}

          {activeTab === "triage" && (
            <TriageScreen
              lang={lang}
              onChangeLang={setLang}
              strings={strings}
              activeIncidentId={activeIncident?.id ?? null}
              avpu={avpu}
              airwayOk={airwayOk}
              heavyBleeding={heavyBleeding}
              helmetOn={helmetOn}
              onChangeAvpu={setAvpu}
              onChangeAirway={setAirwayOk}
              onChangeBleeding={setHeavyBleeding}
              onChangeHelmet={setHelmetOn}
              remoteGuidance={remoteGuidance}
              submitting={submittingTriage}
              onSubmitTriage={handleSubmitTriage}
            />
          )}

          {activeTab === "offline" && (
            <OfflineSosScreen
              strings={strings}
              coords={coords}
              avpu={avpu}
              airwayOk={airwayOk}
              heavyBleeding={heavyBleeding}
              helmetOn={helmetOn}
              peakG={lastPeakG}
              onVerifyGatewayDecode={handleGatewayDecode}
            />
          )}

          {activeTab === "status" && (
            <StatusScreen
              strings={strings}
              activeIncident={activeIncident}
              detail={incidentDetail}
              loading={statusLoading}
              error={statusError}
              onRefresh={refreshStatus}
              onGoToGuard={() => setActiveTab("guard")}
            />
          )}
        </View>

        {/* Bottom Tab Bar (>= 56px touch targets) */}
        <View style={styles.tabBar}>
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            const iconColor = active ? COLORS.white : COLORS.inkMuted;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setActiveTab(tab.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[styles.tabBtn, active && styles.tabBtnActive]}
              >
                {tab.renderIcon(iconColor)}
                <Text
                  style={[styles.tabLabel, active && styles.tabLabelActive]}
                  numberOfLines={1}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* 10-Second False-Alarm Countdown Modal */}
        <CountdownOverlay
          visible={countdownVisible}
          secondsLeft={secondsLeft}
          title={strings.cancelWindowTitle}
          cancelLabel={strings.cancelBtn}
          speechText={strings.countdownSpeech}
          speechLang={strings.speechLang}
          hospitalName={activeIncident?.matched_hospital_name}
          peakG={lastPeakG}
          onCancel={handleCancelCountdown}
          onConfirmNow={handleConfirmNow}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.card,
  },
  headerLeft: {
    flex: 1,
    paddingRight: 8,
  },
  badge: {
    color: COLORS.unit108,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
  },
  title: {
    color: COLORS.ink,
    fontSize: 17,
    fontWeight: "900",
  },
  corridor: {
    color: COLORS.inkMuted,
    fontSize: 11,
    fontWeight: "600",
  },
  headerRight: {
    flexDirection: "row",
    gap: 4,
  },
  miniLang: {
    minWidth: 36,
    minHeight: 38,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  miniLangActive: {
    backgroundColor: COLORS.ink,
    borderColor: COLORS.ink,
  },
  miniLangText: {
    color: COLORS.ink,
    fontSize: 12,
    fontWeight: "800",
  },
  miniLangTextActive: {
    color: COLORS.white,
  },
  body: {
    flex: 1,
  },
  tabBar: {
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: COLORS.card,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderStrong,
  },
  tabBtn: {
    flex: 1,
    minHeight: 58,
    borderRadius: RADII.md,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingHorizontal: 4,
  },
  tabBtnActive: {
    backgroundColor: COLORS.unit108,
  },
  tabLabel: {
    color: COLORS.inkMuted,
    fontSize: 11,
    fontWeight: "800",
  },
  tabLabelActive: {
    color: COLORS.white,
  },
});
