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
import { LockIcon, LogOutIcon } from "../components/Icons";
import { DEMO_ACCOUNTS, MOBILE_CORRIDORS } from "../lib/corridors";
import { DEFAULT_SERVER_URL } from "../lib/api";
import { COLORS, RADII } from "../theme/tokens";
import type { AuthUser, CorridorId } from "../types/contracts";

interface LoginSettingsScreenProps {
  user: AuthUser | null;
  corridorId: CorridorId;
  onChangeCorridor: (id: CorridorId) => void;
  serverUrl: string;
  onChangeServerUrl: (url: string) => void;
  connectionState: { status: "idle" | "checking" | "online" | "offline"; detail: string };
  onTestConnection: () => Promise<void>;
  onLogin: (email: string, password: string) => Promise<void>;
  onLogout: () => void;
}

export function LoginSettingsScreen({
  user,
  corridorId,
  onChangeCorridor,
  serverUrl,
  onChangeServerUrl,
  connectionState,
  onTestConnection,
  onLogin,
  onLogout,
}: LoginSettingsScreenProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submitLogin = async (em: string, pw: string) => {
    setBusy(true);
    setError(null);
    try {
      await onLogin(em.trim(), pw);
      setPassword("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {/* Staff Auth Card */}
      <View style={styles.card}>
        <View style={styles.inline}>
          <LockIcon size={18} color={COLORS.unit108} />
          <Text style={styles.eyebrow}>
            {user ? "SIGNED-IN STAFF SESSION" : "108 CREW & TRAUMA ER SIGN IN"}
          </Text>
        </View>

        {user ? (
          <>
            <Text style={styles.title}>{user.full_name}</Text>
            <Text style={styles.meta}>
              {user.email} · Role: {user.role}
              {user.hospital_id ? ` · ${user.hospital_id}` : ""}
            </Text>
            <Pressable onPress={onLogout} style={styles.logoutBtn}>
              <LogOutIcon size={18} color={COLORS.white} />
              <Text style={styles.btnText}>Sign Out to Public View</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={styles.title}>Staff Portal</Text>
            <Text style={styles.body}>
              Sign in to access your role-scoped 108 Dispatch Control or Trauma
              ER Readiness Bay.
            </Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="Staff email"
              placeholderTextColor={COLORS.inkSubtle}
              style={styles.input}
            />
            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="Password"
              placeholderTextColor={COLORS.inkSubtle}
              style={styles.input}
            />
            <Pressable
              disabled={busy || !email.trim() || !password}
              onPress={() => void submitLogin(email, password)}
              style={styles.primaryBtn}
            >
              {busy ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <Text style={styles.btnText}>Sign In</Text>
              )}
            </Pressable>
            {!!error && <Text style={styles.errText}>{error}</Text>}

            <Text style={styles.subLabel}>QUICK DEMO ACCOUNTS</Text>
            <View style={styles.demoGrid}>
              {DEMO_ACCOUNTS.map((acc) => (
                <Pressable
                  key={acc.email}
                  disabled={busy}
                  onPress={() => void submitLogin(acc.email, acc.password)}
                  style={styles.demoBtn}
                >
                  <Text style={styles.demoRole}>{acc.roleTag}</Text>
                  <Text style={styles.demoLabel}>{acc.label}</Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </View>

      {/* Corridor Switcher */}
      <View style={styles.card}>
        <Text style={styles.eyebrow}>HIGHWAY CORRIDOR</Text>
        <View style={styles.row2}>
          {(["odisha-nh16", "hyderabad-nh65"] as CorridorId[]).map((cid) => {
            const active = cid === corridorId;
            return (
              <Pressable
                key={cid}
                onPress={() => onChangeCorridor(cid)}
                style={[styles.corrBtn, active && styles.corrActive]}
              >
                <Text style={[styles.corrText, active && styles.btnText]}>
                  {MOBILE_CORRIDORS[cid].shortLabel}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Backend Connection Settings */}
      <View style={styles.card}>
        <View style={styles.headRow}>
          <Text style={styles.eyebrow}>BACKEND API SERVER</Text>
          <Text
            style={[
              styles.connPill,
              connectionState.status === "online"
                ? { color: COLORS.safe }
                : connectionState.status === "offline"
                  ? { color: COLORS.alert }
                  : { color: COLORS.inkSubtle },
            ]}
          >
            {connectionState.status.toUpperCase()}
          </Text>
        </View>
        <TextInput
          value={serverUrl}
          onChangeText={onChangeServerUrl}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder={DEFAULT_SERVER_URL}
          placeholderTextColor={COLORS.inkSubtle}
          style={styles.input}
        />
        <View style={styles.row2}>
          <Pressable
            onPress={() => onChangeServerUrl(DEFAULT_SERVER_URL)}
            style={styles.chipBtn}
          >
            <Text style={styles.chipText}>Live Render</Text>
          </Pressable>
          <Pressable
            onPress={() => onChangeServerUrl("http://localhost:8000")}
            style={styles.chipBtn}
          >
            <Text style={styles.chipText}>Localhost :8000</Text>
          </Pressable>
        </View>
        <Pressable onPress={onTestConnection} style={styles.secBtn}>
          {connectionState.status === "checking" ? (
            <ActivityIndicator color={COLORS.unit108} />
          ) : (
            <Text style={styles.secText}>Test Connection</Text>
          )}
        </Pressable>
        {!!connectionState.detail && (
          <Text style={styles.meta}>{connectionState.detail}</Text>
        )}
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
    gap: 10,
  },
  headRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  inline: { flexDirection: "row", alignItems: "center", gap: 6 },
  eyebrow: { color: COLORS.unit108, fontSize: 10, fontWeight: "900", letterSpacing: 0.8 },
  title: { color: COLORS.ink, fontSize: 20, fontWeight: "900" },
  body: { color: COLORS.inkMuted, fontSize: 13, lineHeight: 18 },
  meta: { color: COLORS.inkMuted, fontSize: 12, fontWeight: "600" },
  input: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
    color: COLORS.ink,
  },
  primaryBtn: {
    minHeight: 48,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  logoutBtn: {
    minHeight: 48,
    borderRadius: RADII.md,
    backgroundColor: COLORS.alert,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  btnText: { color: COLORS.white, fontSize: 14, fontWeight: "900" },
  subLabel: { color: COLORS.inkSubtle, fontSize: 10, fontWeight: "900", marginTop: 4 },
  demoGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  demoBtn: {
    width: "48%",
    borderRadius: RADII.md,
    backgroundColor: COLORS.unit108Bg,
    borderWidth: 1,
    borderColor: COLORS.unit108Border,
    padding: 10,
  },
  demoRole: { color: COLORS.unit108, fontSize: 9, fontWeight: "900" },
  demoLabel: { color: COLORS.ink, fontSize: 12, fontWeight: "800", marginTop: 2 },
  row2: { flexDirection: "row", gap: 8 },
  corrBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  corrActive: { backgroundColor: COLORS.unit108, borderColor: COLORS.unit108 },
  corrText: { color: COLORS.ink, fontSize: 12, fontWeight: "900" },
  chipBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.cardMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  chipText: { color: COLORS.ink, fontSize: 12, fontWeight: "800" },
  secBtn: {
    minHeight: 44,
    borderRadius: RADII.md,
    backgroundColor: COLORS.unit108Bg,
    borderWidth: 1,
    borderColor: COLORS.unit108Border,
    alignItems: "center",
    justifyContent: "center",
  },
  secText: { color: COLORS.unit108, fontSize: 13, fontWeight: "900" },
  connPill: { fontSize: 10, fontWeight: "900" },
  errText: { color: COLORS.alert, fontSize: 12, fontWeight: "800" },
});
