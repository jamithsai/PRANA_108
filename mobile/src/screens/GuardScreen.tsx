import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Location from "expo-location";
import { Accelerometer, Gyroscope } from "expo-sensors";
import type { MobileStrings } from "../lib/i18n";
import { COLORS, RADII } from "../theme/tokens";
import { ActivityIcon, AlertIcon, MapPinIcon, ShieldIcon } from "../components/Icons";

interface GuardScreenProps {
  strings: MobileStrings;
  serverUrl: string;
  onChangeServerUrl: (url: string) => void;
  onTestConnection: () => Promise<void>;
  connectionState: {
    status: "idle" | "checking" | "online" | "offline";
    detail: string;
  };
  coords: { lat: number; lng: number; source: "gps" | "fallback" };
  onUpdateCoords: (next: {
    lat: number;
    lng: number;
    source: "gps" | "fallback";
  }) => void;
  potholeBanner: { title: string; subtitle: string; explanation?: string } | null;
  busyTrigger: boolean;
  onTriggerCrash: () => void;
  onTriggerPothole: () => void;
  onTriggerDeadZone: () => void;
  onLiveHighGDetected: (peakG: number) => void;
}

export function GuardScreen({
  strings,
  serverUrl,
  onChangeServerUrl,
  onTestConnection,
  connectionState,
  coords,
  onUpdateCoords,
  potholeBanner,
  busyTrigger,
  onTriggerCrash,
  onTriggerPothole,
  onTriggerDeadZone,
  onLiveHighGDetected,
}: GuardScreenProps) {
  const [sensorsArmed, setSensorsArmed] = useState(false);
  const [sensorAvailable, setSensorAvailable] = useState<boolean | null>(null);
  const [accel, setAccel] = useState({ x: 0, y: 0, z: 1, gForce: 1.0 });
  const [gyro, setGyro] = useState({ x: 0, y: 0, z: 0 });
  const [gpsStatus, setGpsStatus] = useState<string>("Using NH-16 corridor fallback");
  const [gpsBusy, setGpsBusy] = useState(false);
  const cooldownRef = useRef<number>(0);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const accelOk = await Accelerometer.isAvailableAsync();
        if (active) setSensorAvailable(accelOk);
      } catch {
        if (active) setSensorAvailable(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!sensorsArmed) return;

    let accelSub: { remove: () => void } | null = null;
    let gyroSub: { remove: () => void } | null = null;
    let simTimer: ReturnType<typeof setInterval> | null = null;

    if (sensorAvailable) {
      try {
        Accelerometer.setUpdateInterval(150);
        accelSub = Accelerometer.addListener((data) => {
          const gForce = Math.sqrt(
            data.x * data.x + data.y * data.y + data.z * data.z
          );
          setAccel({ ...data, gForce });
          if (gForce >= 3.8 && Date.now() - cooldownRef.current > 12000) {
            cooldownRef.current = Date.now();
            onLiveHighGDetected(Number(gForce.toFixed(2)));
          }
        });

        Gyroscope.setUpdateInterval(150);
        gyroSub = Gyroscope.addListener((data) => {
          setGyro(data);
        });
      } catch {
        // Fallback below if sensor listener fails on platform
      }
    } else {
      // Graceful simulator/web fallback so live readout stays responsive
      simTimer = setInterval(() => {
        const jitter = (Math.random() - 0.5) * 0.08;
        setAccel({
          x: Number((0.02 + jitter).toFixed(2)),
          y: Number((-0.04 + jitter).toFixed(2)),
          z: Number((0.99 + jitter).toFixed(2)),
          gForce: Number((1.0 + Math.abs(jitter)).toFixed(2)),
        });
        setGyro({
          x: Number((jitter * 0.6).toFixed(2)),
          y: Number((jitter * 0.4).toFixed(2)),
          z: Number((jitter * 0.3).toFixed(2)),
        });
      }, 300);
    }

    return () => {
      accelSub?.remove();
      gyroSub?.remove();
      if (simTimer) clearInterval(simTimer);
    };
  }, [sensorsArmed, sensorAvailable, onLiveHighGDetected]);

  const handleRefreshGps = async () => {
    setGpsBusy(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") {
        setGpsStatus("Location permission denied — using NH-16 Pitapalli GPS");
        onUpdateCoords({ lat: 20.2362, lng: 85.7248, source: "fallback" });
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
      setGpsStatus("GPS unavailable here — using NH-16 Pitapalli GPS");
      onUpdateCoords({ lat: 20.2362, lng: 85.7248, source: "fallback" });
    } finally {
      setGpsBusy(false);
    }
  };

  const tiltDeg = Math.round(
    Math.min(
      90,
      Math.max(Math.abs(gyro.x), Math.abs(gyro.y), Math.abs(gyro.z)) * 22
    )
  );

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {/* Command Server Connection Card */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>Command Server Connection</Text>
          <View
            style={[
              styles.pill,
              connectionState.status === "online"
                ? styles.pillSafe
                : connectionState.status === "offline"
                ? styles.pillAlert
                : styles.pillNeutral,
            ]}
          >
            <Text
              style={[
                styles.pillText,
                connectionState.status === "online"
                  ? styles.pillTextSafe
                  : connectionState.status === "offline"
                  ? styles.pillTextAlert
                  : styles.pillTextNeutral,
              ]}
            >
              {connectionState.status === "online"
                ? "LIVE :8000"
                : connectionState.status === "offline"
                ? "OFFLINE"
                : "READY"}
            </Text>
          </View>
        </View>
        <Text style={styles.helperText}>
          Point to your FastAPI server (10.0.2.2 for Android Emulator, or your PC
          Wi-Fi LAN IP for a real phone).
        </Text>

        <TextInput
          value={serverUrl}
          onChangeText={onChangeServerUrl}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder="http://10.0.2.2:8000"
          placeholderTextColor={COLORS.inkSubtle}
          style={styles.input}
        />

        <View style={styles.presetRow}>
          <Pressable
            onPress={() => onChangeServerUrl("http://10.0.2.2:8000")}
            style={styles.presetChip}
          >
            <Text style={styles.presetChipText}>Android Emu (10.0.2.2)</Text>
          </Pressable>
          <Pressable
            onPress={() => onChangeServerUrl("http://localhost:8000")}
            style={styles.presetChip}
          >
            <Text style={styles.presetChipText}>iOS / Web (localhost)</Text>
          </Pressable>
        </View>

        <Pressable
          onPress={onTestConnection}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.secondaryBtn,
            pressed && styles.pressed,
          ]}
        >
          {connectionState.status === "checking" ? (
            <ActivityIndicator color={COLORS.unit108} />
          ) : (
            <Text style={styles.secondaryBtnText}>
              Test Connection to FastAPI (:8000)
            </Text>
          )}
        </Pressable>

        {!!connectionState.detail && (
          <Text style={styles.statusNote}>{connectionState.detail}</Text>
        )}
      </View>

      {/* Live Phone IMU + GPS Readout Card */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.iconTitleRow}>
            <ActivityIcon size={20} color={COLORS.unit108} />
            <Text style={styles.cardTitle}>Live Phone Sensors & GPS</Text>
          </View>
          <Text style={styles.tagMuted}>
            {Platform.OS.toUpperCase()}
          </Text>
        </View>

        <View style={styles.metricsGrid}>
          <View style={styles.metricBox}>
            <Text style={styles.metricLabel}>G-FORCE</Text>
            <Text style={styles.metricValue}>{accel.gForce.toFixed(2)}G</Text>
            <Text style={styles.metricSub}>Threshold: 3.8G</Text>
          </View>
          <View style={styles.metricBox}>
            <Text style={styles.metricLabel}>GYRO TILT</Text>
            <Text style={styles.metricValue}>{tiltDeg}°</Text>
            <Text style={styles.metricSub}>
              {sensorAvailable === false ? "Sim Fallback" : "Hardware IMU"}
            </Text>
          </View>
        </View>

        <View style={styles.gpsBox}>
          <MapPinIcon size={18} color={COLORS.safe} />
          <View style={styles.gpsTextWrap}>
            <Text style={styles.gpsCoords}>
              {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
            </Text>
            <Text style={styles.gpsSub}>{gpsStatus}</Text>
          </View>
        </View>

        <View style={styles.actionRow}>
          <Pressable
            onPress={() => setSensorsArmed((prev) => !prev)}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.halfBtn,
              sensorsArmed ? styles.btnSafe : styles.btnNeutral,
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[
                styles.halfBtnText,
                sensorsArmed && { color: COLORS.white },
              ]}
            >
              {sensorsArmed ? "Disarm Live IMU" : "Arm Live IMU"}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleRefreshGps}
            disabled={gpsBusy}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.halfBtn,
              styles.btnNeutral,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.halfBtnText}>
              {gpsBusy ? "Locking GPS..." : "Lock Device GPS"}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Pothole Filter Feedback */}
      {potholeBanner && (
        <View style={styles.potholeCard}>
          <View style={styles.iconTitleRow}>
            <ShieldIcon size={20} color={COLORS.safe} />
            <Text style={styles.potholeTitle}>{potholeBanner.title}</Text>
          </View>
          <Text style={styles.potholeBody}>{potholeBanner.subtitle}</Text>
          {!!potholeBanner.explanation && (
            <Text style={styles.potholeMeta}>{potholeBanner.explanation}</Text>
          )}
        </View>
      )}

      {/* 1-Click Demo Triggers */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>1-Click Demo & Field Triggers</Text>
        <Text style={styles.helperText}>
          Lights up /dispatch & /hospital on the live Command Center in real time.
        </Text>

        <Pressable
          onPress={onTriggerCrash}
          disabled={busyTrigger}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.bigBtn,
            styles.btnAlert,
            pressed && styles.pressed,
          ]}
        >
          <AlertIcon size={20} color={COLORS.white} />
          <Text style={styles.bigBtnTextWhite}>
            {busyTrigger ? "Sending Telemetry..." : strings.simCrashBtn}
          </Text>
        </Pressable>

        <Pressable
          onPress={onTriggerPothole}
          disabled={busyTrigger}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.bigBtn,
            styles.btnWarningOutline,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.bigBtnTextWarning}>{strings.simPotholeBtn}</Text>
        </Pressable>

        <Pressable
          onPress={onTriggerDeadZone}
          disabled={busyTrigger}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.bigBtn,
            styles.btnUnit108,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.bigBtnTextWhite}>{strings.simDeadZoneBtn}</Text>
        </Pressable>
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
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  iconTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 1,
  },
  cardTitle: {
    color: COLORS.ink,
    fontSize: 16,
    fontWeight: "800",
  },
  helperText: {
    color: COLORS.inkMuted,
    fontSize: 13,
    lineHeight: 18,
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  pillSafe: { backgroundColor: COLORS.safeBg },
  pillAlert: { backgroundColor: COLORS.alertBg },
  pillNeutral: { backgroundColor: COLORS.cardMuted },
  pillText: { fontSize: 11, fontWeight: "800" },
  pillTextSafe: { color: COLORS.safe },
  pillTextAlert: { color: COLORS.alert },
  pillTextNeutral: { color: COLORS.inkMuted },
  tagMuted: {
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.inkSubtle,
  },
  input: {
    minHeight: 50,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.cardElevated,
    paddingHorizontal: 14,
    color: COLORS.ink,
    fontSize: 14,
    fontWeight: "600",
  },
  presetRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.ink,
  },
  secondaryBtn: {
    minHeight: 56,
    borderRadius: RADII.md,
    backgroundColor: COLORS.unit108Bg,
    borderWidth: 1,
    borderColor: COLORS.unit108Border,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  secondaryBtnText: {
    color: COLORS.unit108,
    fontSize: 14,
    fontWeight: "800",
  },
  statusNote: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.inkMuted,
  },
  metricsGrid: {
    flexDirection: "row",
    gap: 10,
  },
  metricBox: {
    flex: 1,
    backgroundColor: COLORS.cardElevated,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: COLORS.inkSubtle,
    letterSpacing: 0.7,
  },
  metricValue: {
    fontSize: 24,
    fontWeight: "900",
    color: COLORS.ink,
    marginTop: 2,
  },
  metricSub: {
    fontSize: 11,
    color: COLORS.inkMuted,
    marginTop: 2,
  },
  gpsBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.safeBg,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.safeBorder,
    padding: 12,
  },
  gpsTextWrap: { flex: 1 },
  gpsCoords: {
    fontSize: 14,
    fontWeight: "800",
    color: COLORS.ink,
  },
  gpsSub: {
    fontSize: 12,
    color: COLORS.safe,
    fontWeight: "600",
  },
  actionRow: {
    flexDirection: "row",
    gap: 10,
  },
  halfBtn: {
    flex: 1,
    minHeight: 56,
    borderRadius: RADII.md,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  halfBtnText: {
    fontSize: 13,
    fontWeight: "800",
    color: COLORS.ink,
    textAlign: "center",
  },
  btnNeutral: {
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  btnSafe: {
    backgroundColor: COLORS.safe,
  },
  potholeCard: {
    backgroundColor: COLORS.safeBg,
    borderRadius: RADII.lg,
    borderWidth: 1.5,
    borderColor: COLORS.safe,
    padding: 15,
    gap: 6,
  },
  potholeTitle: {
    color: COLORS.safe,
    fontSize: 15,
    fontWeight: "900",
    flexShrink: 1,
  },
  potholeBody: {
    color: COLORS.ink,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
  },
  potholeMeta: {
    color: COLORS.inkMuted,
    fontSize: 12,
    lineHeight: 17,
  },
  bigBtn: {
    minHeight: 58,
    borderRadius: RADII.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  btnAlert: {
    backgroundColor: COLORS.alert,
  },
  btnWarningOutline: {
    backgroundColor: COLORS.warningBg,
    borderWidth: 1.5,
    borderColor: COLORS.warning,
  },
  btnUnit108: {
    backgroundColor: COLORS.unit108,
  },
  bigBtnTextWhite: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "800",
    textAlign: "center",
  },
  bigBtnTextWarning: {
    color: COLORS.warning,
    fontSize: 15,
    fontWeight: "800",
    textAlign: "center",
  },
  pressed: { opacity: 0.85 },
});
