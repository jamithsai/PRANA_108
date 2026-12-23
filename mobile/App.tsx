import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { CountdownOverlay } from "./src/components/CountdownOverlay";
import {
  AmbulanceIcon,
  HeartPulseIcon,
  HospitalIcon,
  LockIcon,
  TimerIcon,
  ZapIcon,
} from "./src/components/Icons";
import {
  CrashMedicalQrModal,
  MedicalProfileModal,
  TriageSentModal,
} from "./src/components/MedicalModals";
import { createPranaClient, DEFAULT_SERVER_URL } from "./src/lib/api";
import { MOBILE_CORRIDORS } from "./src/lib/corridors";
import { MOBILE_I18N } from "./src/lib/i18n";
import { STORAGE_KEYS, storageGet, storageSet } from "./src/lib/storage";
import { AutoCheckInScreen } from "./src/screens/AutoCheckInScreen";
import { DemoScreen } from "./src/screens/DemoScreen";
import { FieldAidScreen } from "./src/screens/FieldAidScreen";
import { LoginSettingsScreen } from "./src/screens/LoginSettingsScreen";
import { OfflineSosScreen } from "./src/screens/OfflineSosScreen";
import { PublicTrackScreen } from "./src/screens/PublicTrackScreen";
import {
  StaffControlScreen,
  StaffHospitalScreen,
} from "./src/screens/StaffConsoleScreen";
import { COLORS, RADII } from "./src/theme/tokens";
import type {
  AVPUState,
  AuthUser,
  CorridorId,
  IncidentOut,
  LanguageCode,
  MedicalProfileIn,
  PublicIncidentTrackOut,
  TriageGuidanceOut,
  VehicleType,
} from "./src/types/contracts";

type TabKey =
  | "aid"
  | "checkin"
  | "demo"
  | "track"
  | "staff"
  | "control"
  | "er";

export default function App() {
  const [corridorId, setCorridorId] = useState<CorridorId>(() => {
    const saved = storageGet(STORAGE_KEYS.CORRIDOR);
    return saved === "hyderabad-nh65" ? "hyderabad-nh65" : "odisha-nh16";
  });
  const corridor = MOBILE_CORRIDORS[corridorId];

  const [lang, setLang] = useState<LanguageCode>("en");
  const [serverUrl, setServerUrl] = useState<string>(
    () => storageGet(STORAGE_KEYS.SERVER_URL) || DEFAULT_SERVER_URL
  );
  const [connectionState, setConnectionState] = useState<{
    status: "idle" | "checking" | "online" | "offline";
    detail: string;
  }>({ status: "idle", detail: "" });

  // Auth (strictly isolates staff vs public surfaces!)
  const [authToken, setAuthToken] = useState<string | null>(() =>
    storageGet(STORAGE_KEYS.AUTH_TOKEN)
  );
  const [authUser, setAuthUser] = useState<AuthUser | null>(() => {
    const raw = storageGet(STORAGE_KEYS.AUTH_USER);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as AuthUser;
    } catch {
      return null;
    }
  });

  const [activeTab, setActiveTab] = useState<TabKey>(() => {
    const raw = storageGet(STORAGE_KEYS.AUTH_USER);
    if (raw) {
      try {
        const u = JSON.parse(raw) as AuthUser;
        return u.role === "hospital_er" ? "er" : "control";
      } catch {
        // ignore
      }
    }
    return "aid";
  });

  // Citizen Medical ID & active capability-tracked incident
  const [profile, setProfile] = useState<MedicalProfileIn | null>(() => {
    const raw = storageGet(STORAGE_KEYS.MEDICAL_PROFILE);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as MedicalProfileIn;
    } catch {
      return null;
    }
  });
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [isFirstTimePrompt, setIsFirstTimePrompt] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const [trackingToken, setTrackingToken] = useState<string | null>(() =>
    storageGet(STORAGE_KEYS.TRACKING_TOKEN)
  );
  const [trackData, setTrackData] = useState<PublicIncidentTrackOut | null>(null);
  const [activeIncident, setActiveIncident] = useState<IncidentOut | null>(null);
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [offlineModalOpen, setOfflineModalOpen] = useState(false);

  // Field Aid state
  const [coords, setCoords] = useState<{
    lat: number;
    lng: number;
    source: "gps" | "fallback";
  }>({
    lat: corridor.primaryCrash.lat,
    lng: corridor.primaryCrash.lng,
    source: "fallback",
  });
  const [victimCount, setVictimCount] = useState(1);
  const [vehicleType, setVehicleType] = useState<VehicleType>("TWO_WHEELER");
  const [avpu, setAvpu] = useState<AVPUState>("P");
  const [airwayOk, setAirwayOk] = useState(true);
  const [heavyBleeding, setHeavyBleeding] = useState(true);
  const [helmetOn, setHelmetOn] = useState(true);
  const [aidBusy, setAidBusy] = useState<"report" | "triage" | null>(null);
  const [aidError, setAidError] = useState<string | null>(null);
  const [remoteGuidance, setRemoteGuidance] = useState<TriageGuidanceOut | null>(
    null
  );
  const [triageSentPopup, setTriageSentPopup] =
    useState<TriageGuidanceOut | null>(null);

  // 10s cancelable countdown
  const [countdownVisible, setCountdownVisible] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(10);

  const strings = MOBILE_I18N[lang];
  const api = useMemo(
    () => createPranaClient(serverUrl, authToken),
    [serverUrl, authToken]
  );

  // First-time medical ID onboarding for public users
  useEffect(() => {
    if (!authUser && !profile && !storageGet(STORAGE_KEYS.MEDICAL_SKIPPED)) {
      setIsFirstTimePrompt(true);
      setProfileModalOpen(true);
    }
  }, [authUser, profile]);

  const handleChangeCorridor = (nextId: CorridorId) => {
    setCorridorId(nextId);
    storageSet(STORAGE_KEYS.CORRIDOR, nextId);
    const meta = MOBILE_CORRIDORS[nextId];
    setCoords({
      lat: meta.primaryCrash.lat,
      lng: meta.primaryCrash.lng,
      source: "fallback",
    });
  };

  const handleChangeServerUrl = (url: string) => {
    setServerUrl(url);
    storageSet(STORAGE_KEYS.SERVER_URL, url);
  };

  const handleTestConnection = useCallback(async () => {
    setConnectionState({ status: "checking", detail: "Pinging /api/health..." });
    try {
      const h = await api.getHealth();
      setConnectionState({
        status: "online",
        detail: `Connected (${h.hospitals_seeded} hospitals, ${h.ambulances_seeded} 108 units)`,
      });
    } catch (err) {
      setConnectionState({
        status: "offline",
        detail:
          err instanceof Error
            ? `Unreachable: ${err.message}`
            : "Server unreachable — offline 2G SOS still works.",
      });
    }
  }, [api]);

  const loadTracked = useCallback(
    async (tok: string) => {
      setTrackLoading(true);
      setTrackError(null);
      try {
        const data = await api.trackIncident(tok);
        setTrackData(data);
        setActiveIncident(data.incident);
        setTrackingToken(tok);
        storageSet(STORAGE_KEYS.TRACKING_TOKEN, tok);
      } catch {
        setTrackError("Tracking code not found or expired.");
        setTrackData(null);
      } finally {
        setTrackLoading(false);
      }
    },
    [api]
  );

  // Hydrate active citizen incident on mount when tracking_token exists
  useEffect(() => {
    if (authUser || !trackingToken) return;
    void loadTracked(trackingToken);
  }, [authUser, trackingToken, loadTracked]);

  // Poll private 108 tracker every 4s while on Track tab
  useEffect(() => {
    if (authUser || activeTab !== "track" || !trackingToken) return;
    const iv = setInterval(() => {
      void loadTracked(trackingToken);
    }, 4000);
    return () => clearInterval(iv);
  }, [authUser, activeTab, trackingToken, loadTracked]);

  // 10s cancel guard ticker
  useEffect(() => {
    if (!countdownVisible) return;
    if (secondsLeft <= 0) {
      setCountdownVisible(false);
      setQrModalOpen(true);
      return;
    }
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdownVisible, secondsLeft]);

  const attachNewIncident = useCallback((inc: IncidentOut, openQr: boolean) => {
    setActiveIncident(inc);
    if (inc.tracking_token) {
      setTrackingToken(inc.tracking_token);
      storageSet(STORAGE_KEYS.TRACKING_TOKEN, inc.tracking_token);
      void loadTracked(inc.tracking_token);
    }
    if (openQr) {
      setActiveTab("aid");
      setQrModalOpen(true);
    }
  }, [loadTracked]);

  const handleSaveProfile = async (next: MedicalProfileIn) => {
    setSavingProfile(true);
    let savedProfile = next;
    try {
      const saved = await api.saveProfile(next);
      savedProfile = { ...next, id: saved.id };
    } catch {
      // Save locally even when offline
    } finally {
      setProfile(savedProfile);
      storageSet(STORAGE_KEYS.MEDICAL_PROFILE, JSON.stringify(savedProfile));
      storageSet(STORAGE_KEYS.MEDICAL_SKIPPED, "1");
      setIsFirstTimePrompt(false);
      setProfileModalOpen(false);
      setSavingProfile(false);
    }
  };

  const handleReportCrash = async () => {
    setAidBusy("report");
    setAidError(null);
    try {
      const sev =
        avpu === "U" || !airwayOk || heavyBleeding
          ? "CRITICAL"
          : avpu === "P"
            ? "URGENT"
            : "MODERATE";
      const created = await api.createIncident({
        lat: coords.lat,
        lng: coords.lng,
        severity: sev,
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
        blood_group: profile?.blood_group ?? "UNKNOWN",
        pre_op_red_flags: profile?.surgical_red_flags ?? [],
        abha_id: profile?.abha_id ?? null,
        medical_profile: profile,
      });
      attachNewIncident(created, false);
      setSecondsLeft(10);
      setCountdownVisible(true);
    } catch (err) {
      setAidError(
        err instanceof Error
          ? err.message
          : "Could not reach server. Tap 2G SOS for offline packet."
      );
    } finally {
      setAidBusy(null);
    }
  };

  const handleCancelIncident = async () => {
    setCountdownVisible(false);
    if (!activeIncident?.id) return;
    try {
      await api.cancelIncident(activeIncident.id, trackingToken);
      storageSet(STORAGE_KEYS.TRACKING_TOKEN, null);
      setTrackingToken(null);
      setTrackData(null);
      setActiveIncident(null);
    } catch (err) {
      setTrackError(
        err instanceof Error ? err.message : "Could not cancel incident."
      );
    }
  };

  const handleSubmitTriage = async () => {
    if (!activeIncident?.id) return;
    setAidBusy("triage");
    setAidError(null);
    try {
      const g = await api.submitTriage(
        activeIncident.id,
        {
          avpu,
          airway_ok: airwayOk,
          heavy_bleeding: heavyBleeding,
          helmet_on: helmetOn,
          lang,
          victim_count: victimCount,
          vehicle_type: vehicleType,
        },
        trackingToken
      );
      setRemoteGuidance(g);
      setTriageSentPopup(g);
    } catch (err) {
      setAidError(
        err instanceof Error ? err.message : "Failed to sync triage."
      );
    } finally {
      setAidBusy(null);
    }
  };

  const handleLogin = async (email: string, password: string) => {
    const res = await api.login(email, password);
    setAuthToken(res.access_token);
    setAuthUser(res.user);
    storageSet(STORAGE_KEYS.AUTH_TOKEN, res.access_token);
    storageSet(STORAGE_KEYS.AUTH_USER, JSON.stringify(res.user));
    setActiveTab(res.user.role === "hospital_er" ? "er" : "control");
  };

  const handleLogout = () => {
    setAuthToken(null);
    setAuthUser(null);
    storageSet(STORAGE_KEYS.AUTH_TOKEN, null);
    storageSet(STORAGE_KEYS.AUTH_USER, null);
    setActiveTab("aid");
  };

  const qrValue = useMemo(() => {
    const bg = profile?.blood_group || activeIncident?.blood_group || "UNKNOWN";
    const flags = (profile?.surgical_red_flags ?? []).join(",") || "NONE";
    if (activeIncident?.offline_packet_b64) {
      return `${activeIncident.offline_packet_b64}|ID:${activeIncident.id}|BG:${bg}|FLAGS:${flags}`;
    }
    return `PRANA108|BG:${bg}|FLAGS:${flags}`;
  }, [activeIncident, profile]);

  // Strict role-scoped bottom tab bars
  const tabs: { key: TabKey; label: string; icon: (c: string) => React.ReactNode }[] =
    !authUser
      ? [
          { key: "aid", label: "Aid", icon: (c) => <HeartPulseIcon size={20} color={c} /> },
          { key: "demo", label: "Demo", icon: (c) => <ZapIcon size={20} color={c} /> },
          { key: "checkin", label: "Check-In", icon: (c) => <TimerIcon size={20} color={c} /> },
          { key: "track", label: "108", icon: (c) => <AmbulanceIcon size={20} color={c} /> },
          { key: "staff", label: "Staff", icon: (c) => <LockIcon size={20} color={c} /> },
        ]
      : authUser.role === "hospital_er"
        ? [
            { key: "er", label: "ER Bay", icon: (c) => <HospitalIcon size={20} color={c} /> },
            { key: "staff", label: "Account", icon: (c) => <LockIcon size={20} color={c} /> },
          ]
        : authUser.role === "ambulance_108"
          ? [
              { key: "control", label: "Control", icon: (c) => <AmbulanceIcon size={20} color={c} /> },
              { key: "staff", label: "Account", icon: (c) => <LockIcon size={20} color={c} /> },
            ]
          : [
              { key: "control", label: "Control", icon: (c) => <AmbulanceIcon size={20} color={c} /> },
              { key: "er", label: "ER Bay", icon: (c) => <HospitalIcon size={20} color={c} /> },
              { key: "staff", label: "Account", icon: (c) => <LockIcon size={20} color={c} /> },
            ];

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
        <StatusBar style="dark" />

        {/* Header */}
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <View style={styles.brandRow}>
              <Text style={styles.title}>PRANA-108</Text>
              {authUser && (
                <Text style={styles.roleBadge}>
                  {authUser.role === "hospital_er"
                    ? "TRAUMA ER"
                    : authUser.role === "admin"
                      ? "ADMIN"
                      : "108 CREW"}
                </Text>
              )}
            </View>
            <Pressable
              onPress={() =>
                handleChangeCorridor(
                  corridorId === "odisha-nh16"
                    ? "hyderabad-nh65"
                    : "odisha-nh16"
                )
              }
            >
              <Text style={styles.corridorSwitch}>
                {corridor.shortLabel} ⇄
              </Text>
            </Pressable>
          </View>

          {!authUser && (
            <View style={styles.langRow}>
              {(["en", "hi", "or", "te"] as LanguageCode[]).map((code) => (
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
                    {code === "en"
                      ? "EN"
                      : code === "hi"
                        ? "हि"
                        : code === "or"
                          ? "ଓ"
                          : "తె"}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>

        {/* Active Role-Scoped Screen */}
        <View style={styles.body}>
          {!authUser && activeTab === "aid" && (
            <FieldAidScreen
              corridor={corridor}
              lang={lang}
              strings={strings}
              profile={profile}
              coords={coords}
              onUpdateCoords={setCoords}
              activeIncident={activeIncident}
              victimCount={victimCount}
              vehicleType={vehicleType}
              avpu={avpu}
              airwayOk={airwayOk}
              heavyBleeding={heavyBleeding}
              helmetOn={helmetOn}
              onChangeVictimCount={setVictimCount}
              onChangeVehicleType={setVehicleType}
              onChangeAvpu={setAvpu}
              onChangeAirway={setAirwayOk}
              onChangeBleeding={setHeavyBleeding}
              onChangeHelmet={setHelmetOn}
              remoteGuidance={remoteGuidance}
              busy={aidBusy}
              error={aidError}
              onEditProfile={() => {
                setIsFirstTimePrompt(false);
                setProfileModalOpen(true);
              }}
              onOpenQr={() => setQrModalOpen(true)}
              onOpenOffline={() => setOfflineModalOpen(true)}
              onTrackAmbulance={() => setActiveTab("track")}
              onReportCrash={handleReportCrash}
              onSubmitTriage={handleSubmitTriage}
            />
          )}

          {!authUser && activeTab === "demo" && (
            <DemoScreen
              corridor={corridor}
              lang={lang}
              profile={profile}
              onIngestTelemetry={api.ingestTelemetry}
              onCrashDispatched={(inc) => attachNewIncident(inc, true)}
            />
          )}

          {!authUser && activeTab === "checkin" && (
            <AutoCheckInScreen
              corridor={corridor}
              lang={lang}
              profile={profile}
              onEditProfile={() => {
                setIsFirstTimePrompt(false);
                setProfileModalOpen(true);
              }}
              onStep={api.safetyCheckStep}
              onDispatchCreated={(inc) => attachNewIncident(inc, false)}
              onGoToTrack={() => setActiveTab("track")}
            />
          )}

          {!authUser && activeTab === "track" && (
            <PublicTrackScreen
              trackingToken={trackingToken}
              trackData={trackData}
              loading={trackLoading}
              error={trackError}
              onLookupToken={loadTracked}
              onRefresh={async () => {
                if (trackingToken) await loadTracked(trackingToken);
              }}
              onCancel={handleCancelIncident}
              onClear={() => {
                storageSet(STORAGE_KEYS.TRACKING_TOKEN, null);
                setTrackingToken(null);
                setTrackData(null);
                setActiveIncident(null);
              }}
              onGoToDemo={() => setActiveTab("demo")}
              onGoToAid={() => setActiveTab("aid")}
            />
          )}

          {authUser && activeTab === "control" && (
            <StaffControlScreen
              user={authUser}
              corridor={corridor}
              onListIncidents={api.listIncidents}
              onListAmbulances={api.listAmbulances}
              onStepAmbulance={api.stepAmbulance}
              onResetDemo={api.resetDemo}
            />
          )}

          {authUser && activeTab === "er" && (
            <StaffHospitalScreen
              user={authUser}
              corridor={corridor}
              onListHospitals={api.listHospitals}
              onListIncidents={api.listIncidents}
              onUpdateReadiness={api.updateHospitalReadiness}
            />
          )}

          {activeTab === "staff" && (
            <LoginSettingsScreen
              user={authUser}
              corridorId={corridorId}
              onChangeCorridor={handleChangeCorridor}
              serverUrl={serverUrl}
              onChangeServerUrl={handleChangeServerUrl}
              connectionState={connectionState}
              onTestConnection={handleTestConnection}
              onLogin={handleLogin}
              onLogout={handleLogout}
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
                {tab.icon(iconColor)}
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

        {/* Modals */}
        <CountdownOverlay
          visible={countdownVisible}
          secondsLeft={secondsLeft}
          title={strings.cancelWindowTitle}
          cancelLabel={strings.cancelBtn}
          speechText={strings.countdownSpeech}
          speechLang={strings.speechLang}
          hospitalName={activeIncident?.matched_hospital_name}
          peakG={8.4}
          onCancel={handleCancelIncident}
          onConfirmNow={() => {
            setCountdownVisible(false);
            setQrModalOpen(true);
          }}
        />

        <MedicalProfileModal
          visible={profileModalOpen}
          isFirstTime={isFirstTimePrompt}
          initialProfile={profile}
          saving={savingProfile}
          onSave={handleSaveProfile}
          onSkip={() => {
            storageSet(STORAGE_KEYS.MEDICAL_SKIPPED, "1");
            setIsFirstTimePrompt(false);
            setProfileModalOpen(false);
          }}
          onClose={() => setProfileModalOpen(false)}
        />

        <CrashMedicalQrModal
          visible={qrModalOpen}
          incident={activeIncident}
          profile={profile}
          qrValue={qrValue}
          onClose={() => setQrModalOpen(false)}
          onTrackAmbulance={() => {
            setQrModalOpen(false);
            setActiveTab("track");
          }}
        />

        <TriageSentModal
          guidance={triageSentPopup}
          avpu={avpu}
          airwayOk={airwayOk}
          heavyBleeding={heavyBleeding}
          helmetOn={helmetOn}
          hospitalName={activeIncident?.matched_hospital_name}
          onClose={() => setTriageSentPopup(null)}
        />

        <Modal
          visible={offlineModalOpen}
          animationType="slide"
          onRequestClose={() => setOfflineModalOpen(false)}
        >
          <SafeAreaView style={styles.safeArea}>
            <View style={styles.modalHeader}>
              <Text style={styles.title}>Offline &lt;160B SMS / QR SOS</Text>
              <Pressable
                onPress={() => setOfflineModalOpen(false)}
                style={styles.closeModalBtn}
              >
                <Text style={styles.closeModalText}>Done</Text>
              </Pressable>
            </View>
            <OfflineSosScreen
              strings={strings}
              coords={coords}
              avpu={avpu}
              airwayOk={airwayOk}
              heavyBleeding={heavyBleeding}
              helmetOn={helmetOn}
              peakG={8.4}
              onVerifyGatewayDecode={async (pkt) => {
                const decoded = await api.decodeOfflineSOS(pkt, true);
                if (decoded.incident) {
                  attachNewIncident(decoded.incident, false);
                }
                return decoded;
              }}
            />
          </SafeAreaView>
        </Modal>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: COLORS.card,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { color: COLORS.ink, fontSize: 18, fontWeight: "900" },
  roleBadge: {
    backgroundColor: COLORS.safeBg,
    color: COLORS.safe,
    fontSize: 9,
    fontWeight: "900",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    overflow: "hidden",
  },
  corridorSwitch: {
    color: COLORS.unit108,
    fontSize: 11,
    fontWeight: "900",
    marginTop: 2,
  },
  langRow: { flexDirection: "row", gap: 4 },
  miniLang: {
    minWidth: 33,
    minHeight: 34,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
  },
  miniLangActive: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  miniLangText: { color: COLORS.ink, fontSize: 11, fontWeight: "900" },
  miniLangTextActive: { color: COLORS.white },
  body: { flex: 1 },
  tabBar: {
    flexDirection: "row",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 7,
    backgroundColor: COLORS.card,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderStrong,
  },
  tabBtn: {
    flex: 1,
    minHeight: 56,
    borderRadius: RADII.md,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  tabBtnActive: { backgroundColor: COLORS.ink },
  tabLabel: { color: COLORS.inkMuted, fontSize: 10, fontWeight: "900" },
  tabLabelActive: { color: COLORS.white },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: COLORS.card,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  closeModalBtn: {
    backgroundColor: COLORS.ink,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.pill,
  },
  closeModalText: { color: COLORS.white, fontSize: 12, fontWeight: "900" },
});
