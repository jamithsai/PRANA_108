const TRACKING_TOKEN_KEY = "prana108_my_tracking_token";

export function saveMyTrackingToken(token: string | null | undefined): void {
  if (typeof window === "undefined") return;
  try {
    if (token) window.localStorage.setItem(TRACKING_TOKEN_KEY, token);
    else window.localStorage.removeItem(TRACKING_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export function getMyTrackingToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(TRACKING_TOKEN_KEY);
  } catch {
    return null;
  }
}
