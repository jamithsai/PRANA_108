import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AmbulanceIcon, CheckCircleIcon, HospitalIcon } from "../components/Icons";
import type { CorridorMeta } from "../lib/corridors";
import { COLORS, RADII } from "../theme/tokens";
import type {
  AmbulanceOut,
  AuthUser,
  CorridorId,
  HospitalOut,
  HospitalReadinessUpdate,
  IncidentOut,
} from "../types/contracts";

interface StaffControlScreenProps {
  user: AuthUser;
  corridor: CorridorMeta;
  onListIncidents: (c: CorridorId) => Promise<IncidentOut[]>;
  onListAmbulances: (c: CorridorId) => Promise<AmbulanceOut[]>;
  onStepAmbulance: (id: string, pct?: number) => Promise<AmbulanceOut>;
  onResetDemo: (c: CorridorId) => Promise<unknown>;
}

export function StaffControlScreen({
  corridor,
  onListIncidents,
  onListAmbulances,
  onStepAmbulance,
  onResetDemo,
}: StaffControlScreenProps) {
  const [incidents, setIncidents] = useState<IncidentOut[]>([]);
  const [ambulances, setAmbulances] = useState<AmbulanceOut[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy("load");
    setError(null);
    try {
      const [inc, amb] = await Promise.all([
        onListIncidents(corridor.id),
        onListAmbulances(corridor.id),
      ]);
      setIncidents(inc);
      setAmbulances(amb);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load 108 control queue.");
    } finally {
      setBusy(null);
    }
  }, [corridor.id, onListAmbulances, onListIncidents]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleStep = async (ambId: string) => {
    setBusy(ambId);
    setNotice(null);
    setError(null);
    try {
      const updated = await onStepAmbulance(ambId, 20);
      setNotice(`${updated.callsign} advanced to ${Math.round(updated.progress_pct)}%`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Step failed.");
    } finally {
      setBusy(null);
    }
  };

  const handleReset = async () => {
    setBusy("reset");
    setNotice(null);
    try {
      await onResetDemo(corridor.id);
      setNotice(`Corridor ${corridor.shortLabel} reset with fresh samples.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <View style={styles.headRow}>
          <View style={styles.inline}>
            <AmbulanceIcon size={20} color={COLORS.unit108} />
            <Text style={styles.title}>108 Control · {corridor.shortLabel}</Text>
          </View>
          <Text style={styles.countPill}>{incidents.length} OPEN</Text>
        </View>
        <View style={styles.row}>
          <Pressable onPress={load} style={[styles.secBtn, { flex: 1 }]}>
            <Text style={styles.secText}>Refresh Queue</Text>
          </Pressable>
          <Pressable onPress={handleReset} style={[styles.secBtn, { flex: 1 }]}>
            <Text style={styles.secText}>{busy === "reset" ? "Resetting..." : "Reset Demo"}</Text>
          </Pressable>
        </View>
        {!!notice && (
          <View style={styles.noticeBox}>
            <CheckCircleIcon size={16} color={COLORS.safe} />
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        )}
        {!!error && <Text style={styles.errText}>{error}</Text>}
      </View>

      {busy === "load" && <ActivityIndicator color={COLORS.unit108} />}

      <Text style={styles.sectionLabel}>CORRIDOR 108 FLEET ({ambulances.length})</Text>
      {ambulances.map((a) => (
        <View key={a.id} style={styles.itemCard}>
          <View style={styles.headRow}>
            <Text style={styles.itemTitle}>
              {a.callsign} · {a.vehicle_type}
            </Text>
            <Text style={styles.statusTag}>{a.status}</Text>
          </View>
          <Text style={styles.meta}>
            {a.base_station} · Progress {Math.round(a.progress_pct)}%
            {a.eta_minutes != null ? ` · ETA ${a.eta_minutes.toFixed(1)}m` : ""}
          </Text>
          {a.assigned_incident_id && (
            <Pressable
              disabled={busy === a.id}
              onPress={() => void handleStep(a.id)}
              style={styles.stepBtn}
            >
              <Text style={styles.stepBtnText}>
                {busy === a.id ? "Advancing..." : "Advance 108 (+20%)"}
              </Text>
            </Pressable>
          )}
        </View>
      ))}

      <Text style={styles.sectionLabel}>ACTIVE CRASH ALERTS ({incidents.length})</Text>
      {incidents.length === 0 ? (
        <View style={styles.itemCard}>
          <Text style={styles.meta}>No open crashes on {corridor.shortLabel}.</Text>
        </View>
      ) : (
        incidents.map((inc) => (
          <View key={inc.id} style={styles.itemCard}>
            <View style={styles.headRow}>
              <Text style={styles.sevPill}>{inc.severity}</Text>
              <Text style={styles.meta}>{inc.id}</Text>
            </View>
            <Text style={styles.itemTitle}>
              {inc.matched_hospital_name || "Routing..."}
            </Text>
            <Text style={styles.meta}>
              {inc.mechanism.replace(/_/g, " ")} · Victims: {inc.victim_count ?? 1} · AVPU: {inc.avpu}
            </Text>
            {inc.referral_trap_avoided && (
              <Text style={styles.trap}>
                Bypassed {inc.nearest_hospital_name}
              </Text>
            )}
          </View>
        ))
      )}
    </ScrollView>
  );
}

interface StaffHospitalScreenProps {
  user: AuthUser;
  corridor: CorridorMeta;
  onListHospitals: (c?: CorridorId) => Promise<HospitalOut[]>;
  onListIncidents: (c?: CorridorId) => Promise<IncidentOut[]>;
  onUpdateReadiness: (
    hospitalId: string,
    patch: HospitalReadinessUpdate
  ) => Promise<unknown>;
}

export function StaffHospitalScreen({
  user,
  corridor,
  onListHospitals,
  onListIncidents,
  onUpdateReadiness,
}: StaffHospitalScreenProps) {
  const [hospital, setHospital] = useState<HospitalOut | null>(null);
  const [incoming, setIncoming] = useState<IncidentOut[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const [hosps, incs] = await Promise.all([
        onListHospitals(),
        onListIncidents(),
      ]);
      const target =
        hosps.find((h) => h.id === user.hospital_id) ||
        hosps.find((h) => h.corridor === corridor.id && h.trauma_level === 1) ||
        null;
      setHospital(target);
      setIncoming(
        target
          ? incs.filter((i) => i.matched_hospital_id === target.id)
          : []
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load ER bay.");
    } finally {
      setBusy(false);
    }
  }, [corridor.id, onListHospitals, onListIncidents, user.hospital_id]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleCap = async (patch: HospitalReadinessUpdate, label: string) => {
    if (!hospital) return;
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      await onUpdateReadiness(hospital.id, patch);
      setNotice(`Updated ${label} for ${hospital.name} (live re-routing synced).`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Permission denied or update failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <View style={styles.inline}>
          <HospitalIcon size={20} color={COLORS.safe} />
          <Text style={styles.title}>Trauma ER Readiness Bay</Text>
        </View>
        {hospital ? (
          <>
            <Text style={styles.hospName}>{hospital.name}</Text>
            <Text style={styles.meta}>
              Scoped strictly to your account ({user.hospital_id || "ADMIN"})
            </Text>

            <View style={styles.capGrid}>
              {[
                { key: "has_ct", label: "CT Scan", val: hospital.has_ct },
                { key: "has_blood_bank", label: "Blood Bank", val: hospital.has_blood_bank },
                { key: "has_neuro", label: "Neuro OT", val: hospital.has_neuro },
                { key: "ot_ready", label: "OT Ready", val: hospital.ot_ready },
              ].map((c) => (
                <Pressable
                  key={c.key}
                  disabled={busy}
                  onPress={() =>
                    void toggleCap({ [c.key]: !c.val }, c.label)
                  }
                  style={[
                    styles.capBtn,
                    c.val ? styles.capOn : styles.capOff,
                  ]}
                >
                  <Text style={styles.capLabel}>{c.label}</Text>
                  <Text style={[styles.capVal, c.val ? styles.valOn : styles.valOff]}>
                    {c.val ? "ONLINE" : "OFFLINE"}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.icuRow}>
              <Text style={styles.itemTitle}>ICU Beds Free: {hospital.icu_beds_free}</Text>
              <View style={styles.row}>
                <Pressable
                  disabled={busy || hospital.icu_beds_free <= 0}
                  onPress={() =>
                    void toggleCap(
                      { icu_beds_free: Math.max(0, hospital.icu_beds_free - 1) },
                      "ICU Beds"
                    )
                  }
                  style={styles.icuBtn}
                >
                  <Text style={styles.icuBtnText}>−</Text>
                </Pressable>
                <Pressable
                  disabled={busy}
                  onPress={() =>
                    void toggleCap(
                      { icu_beds_free: hospital.icu_beds_free + 1 },
                      "ICU Beds"
                    )
                  }
                  style={styles.icuBtn}
                >
                  <Text style={styles.icuBtnText}>+</Text>
                </Pressable>
              </View>
            </View>
          </>
        ) : busy ? (
          <ActivityIndicator color={COLORS.safe} />
        ) : (
          <Text style={styles.meta}>No assigned hospital found.</Text>
        )}

        {!!notice && (
          <View style={styles.noticeBox}>
            <CheckCircleIcon size={16} color={COLORS.safe} />
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        )}
        {!!error && <Text style={styles.errText}>{error}</Text>}
      </View>

      <Text style={styles.sectionLabel}>
        INCOMING MIST PRE-ARRIVAL ({incoming.length})
      </Text>
      {incoming.length === 0 ? (
        <View style={styles.itemCard}>
          <Text style={styles.meta}>No ambulances currently inbound to this ER.</Text>
        </View>
      ) : (
        incoming.map((inc) => (
          <View key={inc.id} style={styles.itemCard}>
            <View style={styles.headRow}>
              <Text style={styles.sevPill}>{inc.severity}</Text>
              <Text style={styles.meta}>
                ETA {inc.recommended_eta_minutes?.toFixed(1) ?? "—"} min
              </Text>
            </View>
            <Text style={styles.itemTitle}>
              {inc.mechanism.replace(/_/g, " ")} · Blood: {inc.blood_group || "UNKNOWN"}
            </Text>
            <Text style={styles.meta}>
              AVPU: {inc.avpu} · Airway: {inc.airway_ok ? "OK" : "Blocked"} · Bleeding:{" "}
              {inc.heavy_bleeding ? "YES" : "No"} · Victims: {inc.victim_count ?? 1}
            </Text>
            {inc.abha_id ? <Text style={styles.meta}>ABHA: {inc.abha_id}</Text> : null}
            {inc.pre_op_red_flags && inc.pre_op_red_flags.length > 0 && (
              <Text style={styles.redFlag}>
                PRE-OP: {inc.pre_op_red_flags.join(", ").replace(/_/g, " ")}
              </Text>
            )}
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { padding: 14, gap: 10, paddingBottom: 28 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 12,
  },
  headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  inline: { flexDirection: "row", alignItems: "center", gap: 8 },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  title: { color: COLORS.ink, fontSize: 17, fontWeight: "900" },
  hospName: { color: COLORS.ink, fontSize: 18, fontWeight: "900" },
  sectionLabel: { color: COLORS.unit108, fontSize: 10, fontWeight: "900", letterSpacing: 1, marginTop: 4 },
  countPill: {
    backgroundColor: COLORS.unit108Bg,
    color: COLORS.unit108,
    fontSize: 10,
    fontWeight: "900",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    overflow: "hidden",
  },
  secBtn: {
    minHeight: 44,
    borderRadius: RADII.md,
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  secText: { color: COLORS.ink, fontSize: 12, fontWeight: "800" },
  itemCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 6,
  },
  itemTitle: { color: COLORS.ink, fontSize: 14, fontWeight: "900" },
  meta: { color: COLORS.inkMuted, fontSize: 12, fontWeight: "600" },
  statusTag: {
    color: COLORS.unit108,
    fontSize: 10,
    fontWeight: "900",
  },
  sevPill: {
    backgroundColor: COLORS.alert,
    color: COLORS.white,
    fontSize: 10,
    fontWeight: "900",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    overflow: "hidden",
  },
  stepBtn: {
    minHeight: 42,
    borderRadius: RADII.md,
    backgroundColor: COLORS.unit108,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  stepBtnText: { color: COLORS.white, fontSize: 13, fontWeight: "900" },
  trap: { color: COLORS.warning, fontSize: 11, fontWeight: "800" },
  redFlag: { color: COLORS.alert, fontSize: 11, fontWeight: "900" },
  capGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  capBtn: {
    width: "48%",
    minHeight: 60,
    borderRadius: RADII.md,
    borderWidth: 1.5,
    padding: 10,
    justifyContent: "center",
  },
  capOn: { backgroundColor: COLORS.safeBg, borderColor: COLORS.safe },
  capOff: { backgroundColor: COLORS.alertBg, borderColor: COLORS.alert },
  capLabel: { color: COLORS.ink, fontSize: 12, fontWeight: "800" },
  capVal: { fontSize: 13, fontWeight: "900", marginTop: 2 },
  valOn: { color: COLORS.safe },
  valOff: { color: COLORS.alert },
  icuRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.cardMuted,
    borderRadius: RADII.md,
    padding: 10,
  },
  icuBtn: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  icuBtnText: { color: COLORS.white, fontSize: 20, fontWeight: "900" },
  noticeBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.safeBg,
    borderRadius: RADII.md,
    padding: 10,
  },
  noticeText: { color: COLORS.safe, fontSize: 12, fontWeight: "800", flex: 1 },
  errText: { color: COLORS.alert, fontSize: 12, fontWeight: "800" },
});
