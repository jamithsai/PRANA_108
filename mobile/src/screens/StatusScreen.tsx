import React from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { MobileStrings } from "../lib/i18n";
import { COLORS, RADII } from "../theme/tokens";
import type { IncidentDetailOut, IncidentOut } from "../types/contracts";
import { AlertIcon, AmbulanceIcon, ShieldIcon } from "../components/Icons";

interface StatusScreenProps {
  strings: MobileStrings;
  activeIncident: IncidentOut | null;
  detail: IncidentDetailOut | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
  onGoToGuard: () => void;
}

function describeStatusPlainEnglish(
  detail: IncidentDetailOut | IncidentOut
): string {
  const hospital = detail.matched_hospital_name || "a trauma-ready hospital";
  const amb = "assigned_ambulance" in detail ? detail.assigned_ambulance : null;
  if (detail.status === "CANCELLED") {
    return "This SOS alert was cancelled as a false alarm. No ambulance is dispatched.";
  }
  if (amb) {
    return `108 ambulance ${amb.callsign} (${amb.vehicle_type}) is actively dispatched (${Math.round(amb.progress_pct)}% along route) and transporting to ${hospital}.`;
  }
  if (detail.referral_trap_avoided && detail.nearest_hospital_name) {
    return `108 dispatch skipped ${detail.nearest_hospital_name} because it lacks critical trauma care, and locked ${hospital} instead.`;
  }
  return `Incident is active (${detail.status}). 108 Command Center is coordinating ambulance arrival at ${hospital}.`;
}

export function StatusScreen({
  strings,
  activeIncident,
  detail,
  loading,
  error,
  onRefresh,
  onGoToGuard,
}: StatusScreenProps) {
  const current = detail ?? activeIncident;

  if (!current) {
    return (
      <View style={styles.emptyWrap}>
        <View style={styles.emptyCard}>
          <AmbulanceIcon size={34} color={COLORS.unit108} />
          <Text style={styles.emptyTitle}>No Active 108 Dispatch Yet</Text>
          <Text style={styles.emptyBody}>
            Trigger "Simulate Highway Crash" on the Guard tab (or decode an
            offline P108 packet) to watch live trauma routing, bypassed clinic
            warnings, and 108 ambulance ETA here.
          </Text>
          <Pressable
            onPress={onGoToGuard}
            accessibilityRole="button"
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>Go to Crash Guard Tab</Text>
          </Pressable>
          <Pressable
            onPress={onRefresh}
            accessibilityRole="button"
            style={styles.secondaryBtn}
          >
            <Text style={styles.secondaryBtnText}>
              Fetch Latest Incident from Server
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const assignedAmb = detail?.assigned_ambulance ?? null;
  const matchedCandidate = detail?.hospital_candidates?.find(
    (c) => c.hospital.id === current.matched_hospital_id
  );
  const trapCandidate = detail?.hospital_candidates?.find(
    (c) => c.is_referral_trap || c.hospital.id === current.nearest_hospital_id
  );

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {/* Plain-English What Is Happening Banner */}
      <View style={styles.heroCard}>
        <View style={styles.heroTop}>
          <View style={styles.statusBadge}>
            <Text style={styles.statusBadgeText}>
              {current.status.replace(/_/g, " ")}
            </Text>
          </View>
          <Text style={styles.sevBadge}>{current.severity}</Text>
        </View>
        <Text style={styles.heroTitle}>{strings.dispatchLockedTitle}</Text>
        <Text style={styles.heroPlain}>
          {describeStatusPlainEnglish(current)}
        </Text>

        <Pressable
          onPress={onRefresh}
          disabled={loading}
          accessibilityRole="button"
          style={styles.refreshBtn}
        >
          {loading ? (
            <ActivityIndicator color={COLORS.unit108} />
          ) : (
            <Text style={styles.refreshBtnText}>Refresh Live 108 Status</Text>
          )}
        </Pressable>
        {!!error && <Text style={styles.errText}>{error}</Text>}
      </View>

      {/* Matched Trauma Hospital */}
      <View style={styles.card}>
        <View style={styles.rowHeader}>
          <ShieldIcon size={20} color={COLORS.safe} />
          <Text style={styles.cardTitle}>Matched Trauma Hospital</Text>
        </View>
        <Text style={styles.hospitalName}>
          {current.matched_hospital_name || "Assigning Trauma Center..."}
        </Text>
        <Text style={styles.metaLine}>
          Estimated Trauma Route:{" "}
          {current.recommended_eta_minutes != null
            ? `${current.recommended_eta_minutes.toFixed(1)} min`
            : "Calculating..."}
        </Text>
        {matchedCandidate && (
          <View style={styles.capRow}>
            {matchedCandidate.hospital.has_ct && (
              <Text style={styles.capPill}>CT Scan Ready</Text>
            )}
            {matchedCandidate.hospital.has_blood_bank && (
              <Text style={styles.capPill}>Blood Bank</Text>
            )}
            {matchedCandidate.hospital.has_neuro && (
              <Text style={styles.capPill}>Neurosurgery</Text>
            )}
            <Text style={styles.capPill}>
              ICU Free: {matchedCandidate.hospital.icu_beds_free}
            </Text>
            {matchedCandidate.hospital.pm_rahat_empanelled && (
              <Text style={styles.capPill}>PM-RAHAT Cashless</Text>
            )}
          </View>
        )}
      </View>

      {/* Bypassed Clinic Warning (Anti-Referral Trap) */}
      {(current.referral_trap_avoided || current.nearest_hospital_name) && (
        <View style={styles.warningCard}>
          <View style={styles.rowHeader}>
            <AlertIcon size={20} color={COLORS.warning} />
            <Text style={styles.warningTitle}>
              Bypassed Closest Clinic (Referral Trap Avoided)
            </Text>
          </View>
          <Text style={styles.warningClinic}>
            Skipped: {current.nearest_hospital_name || "Nearest PHC"} (
            {current.nearest_eta_minutes != null
              ? `${current.nearest_eta_minutes.toFixed(1)} min away`
              : "closer"}
            )
          </Text>
          <Text style={styles.warningBody}>
            {current.referral_trap_reason ||
              (trapCandidate?.missing_capabilities?.length
                ? `Missing critical capabilities: ${trapCandidate.missing_capabilities.join(", ")}. Stopping here would waste golden-hour time on a secondary referral.`
                : "Closest clinic lacks 24x7 CT/Neuro/ICU trauma readiness, so 108 bypassed it directly to a capable trauma center.")}
          </Text>
        </View>
      )}

      {/* Assigned 108 Ambulance & ETA */}
      <View style={styles.card}>
        <View style={styles.rowHeader}>
          <AmbulanceIcon size={20} color={COLORS.unit108} />
          <Text style={styles.cardTitle}>Assigned 108 Ambulance & ETA</Text>
        </View>
        {assignedAmb ? (
          <>
            <View style={styles.ambRow}>
              <Text style={styles.ambCallsign}>{assignedAmb.callsign}</Text>
              <Text style={styles.ambType}>{assignedAmb.vehicle_type}</Text>
            </View>
            <Text style={styles.metaLine}>
              Base: {assignedAmb.base_station} • Status:{" "}
              {assignedAmb.status.replace(/_/g, " ")}
            </Text>
            <Text style={styles.etaBig}>
              ETA:{" "}
              {assignedAmb.eta_minutes != null
                ? `${assignedAmb.eta_minutes.toFixed(1)} min`
                : "En route"}
            </Text>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.max(
                      6,
                      Math.min(100, Math.round(assignedAmb.progress_pct))
                    )}%`,
                  },
                ]}
              />
            </View>
            <Text style={styles.progressLabel}>
              Route Progress: {Math.round(assignedAmb.progress_pct)}%
            </Text>
          </>
        ) : (
          <Text style={styles.metaLine}>
            {current.assigned_ambulance_id
              ? `108 Unit ID ${current.assigned_ambulance_id.slice(0, 8)} assigned — tap Refresh to load telemetry.`
              : "Awaiting nearest 108 ALS unit lock from Command Center."}
          </Text>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { padding: 14, gap: 14, paddingBottom: 28 },
  emptyWrap: {
    flex: 1,
    justifyContent: "center",
    padding: 18,
  },
  emptyCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 22,
    alignItems: "center",
    gap: 12,
  },
  emptyTitle: {
    color: COLORS.ink,
    fontSize: 18,
    fontWeight: "900",
    textAlign: "center",
  },
  emptyBody: {
    color: COLORS.inkMuted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  primaryBtn: {
    width: "100%",
    minHeight: 56,
    borderRadius: RADII.md,
    backgroundColor: COLORS.unit108,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  primaryBtnText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "800",
  },
  secondaryBtn: {
    width: "100%",
    minHeight: 56,
    borderRadius: RADII.md,
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  secondaryBtnText: {
    color: COLORS.ink,
    fontSize: 14,
    fontWeight: "800",
  },
  heroCard: {
    backgroundColor: COLORS.unit108Bg,
    borderRadius: RADII.lg,
    borderWidth: 1.5,
    borderColor: COLORS.unit108,
    padding: 16,
    gap: 8,
  },
  heroTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  statusBadge: {
    backgroundColor: COLORS.unit108,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  statusBadgeText: {
    color: COLORS.white,
    fontSize: 11,
    fontWeight: "800",
  },
  sevBadge: {
    color: COLORS.alert,
    fontSize: 12,
    fontWeight: "900",
  },
  heroTitle: {
    color: COLORS.ink,
    fontSize: 17,
    fontWeight: "900",
  },
  heroPlain: {
    color: COLORS.ink,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
  },
  refreshBtn: {
    minHeight: 56,
    borderRadius: RADII.md,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.unit108Border,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  refreshBtnText: {
    color: COLORS.unit108,
    fontSize: 14,
    fontWeight: "800",
  },
  errText: {
    color: COLORS.alert,
    fontSize: 12,
    fontWeight: "700",
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 8,
  },
  rowHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  cardTitle: {
    color: COLORS.ink,
    fontSize: 15,
    fontWeight: "800",
    flexShrink: 1,
  },
  hospitalName: {
    color: COLORS.safe,
    fontSize: 18,
    fontWeight: "900",
  },
  metaLine: {
    color: COLORS.inkMuted,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
  },
  capRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 4,
  },
  capPill: {
    backgroundColor: COLORS.safeBg,
    borderWidth: 1,
    borderColor: COLORS.safeBorder,
    color: COLORS.safe,
    fontSize: 11,
    fontWeight: "800",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  warningCard: {
    backgroundColor: COLORS.warningBg,
    borderRadius: RADII.lg,
    borderWidth: 1.5,
    borderColor: COLORS.warning,
    padding: 16,
    gap: 6,
  },
  warningTitle: {
    color: COLORS.warning,
    fontSize: 15,
    fontWeight: "900",
    flexShrink: 1,
  },
  warningClinic: {
    color: COLORS.ink,
    fontSize: 14,
    fontWeight: "800",
  },
  warningBody: {
    color: COLORS.ink,
    fontSize: 13,
    lineHeight: 18,
  },
  ambRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  ambCallsign: {
    color: COLORS.unit108,
    fontSize: 20,
    fontWeight: "900",
  },
  ambType: {
    backgroundColor: COLORS.unit108Bg,
    color: COLORS.unit108,
    fontSize: 12,
    fontWeight: "800",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  etaBig: {
    color: COLORS.ink,
    fontSize: 16,
    fontWeight: "900",
  },
  progressTrack: {
    height: 12,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.cardMuted,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: COLORS.unit108,
    borderRadius: RADII.pill,
  },
  progressLabel: {
    color: COLORS.inkMuted,
    fontSize: 12,
    fontWeight: "700",
  },
});
