// Safe lightweight key-value store for Expo Go / Web preview v1.
// Uses window.localStorage on web and an in-memory map on native; swap to
// expo-secure-store + AsyncStorage during Play Store / App Store release prep.

const memoryStore = new Map<string, string>();

export function storageGet(key: string): string | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // ignore storage errors
  }
  return memoryStore.get(key) ?? null;
}

export function storageSet(key: string, value: string | null): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      if (value === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, value);
      return;
    }
  } catch {
    // ignore storage errors
  }
  if (value === null) memoryStore.delete(key);
  else memoryStore.set(key, value);
}

export const STORAGE_KEYS = {
  SERVER_URL: "prana108_mobile_server_url",
  CORRIDOR: "prana108_mobile_corridor",
  MEDICAL_PROFILE: "prana108_medical_profile_v3",
  MEDICAL_SKIPPED: "prana108_medical_setup_dismissed_v3",
  TRACKING_TOKEN: "prana108_my_tracking_token",
  AUTH_TOKEN: "prana108_auth_token",
  AUTH_USER: "prana108_auth_user",
} as const;
