"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { API_BASE_URL } from "./api";

export type UserRole = "ambulance_108" | "hospital_er" | "admin";

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  hospital_id: string | null;
  unit_id: string | null;
  is_active: boolean;
}

export const AUTH_TOKEN_KEY = "prana108_auth_token";

export const DEMO_ACCOUNTS: Array<{
  label: string;
  badge: string;
  email: string;
  password: string;
  role: UserRole;
  scope: string;
}> = [
  {
    label: "108 Ambulance Crew",
    badge: "OD-108-BBSR-01",
    email: "dispatch@prana108.in",
    password: "Prana108!Amb",
    role: "ambulance_108",
    scope: "Dispatch & ambulance ops",
  },
  {
    label: "AIIMS Bhubaneswar ER",
    badge: "L1 TRAUMA ER",
    email: "er.aiims@prana108.in",
    password: "Prana108!Aiims",
    role: "hospital_er",
    scope: "AIIMS readiness & MIST",
  },
  {
    label: "SCB Cuttack ER",
    badge: "L1 TRAUMA ER",
    email: "er.scb@prana108.in",
    password: "Prana108!Scb",
    role: "hospital_er",
    scope: "SCB readiness & MIST",
  },
  {
    label: "Network Coordinator",
    badge: "ADMIN",
    email: "admin@prana108.in",
    password: "Prana108!Admin",
    role: "admin",
    scope: "Full OD + HYD access",
  },
  {
    label: "TS-108 Hyderabad Crew",
    badge: "TS-108-HYD-01",
    email: "dispatch.hyd@prana108.in",
    password: "Prana108!HydAmb",
    role: "ambulance_108",
    scope: "Hyderabad NH-65 / ORR ops",
  },
  {
    label: "NIMS Punjagutta ER",
    badge: "HYD L1 ER",
    email: "er.nims@prana108.in",
    password: "Prana108!Nims",
    role: "hospital_er",
    scope: "NIMS readiness & MIST",
  },
  {
    label: "Yashoda Somajiguda ER",
    badge: "HYD L2 ER",
    email: "er.yashoda@prana108.in",
    password: "Prana108!Yashoda",
    role: "hospital_er",
    scope: "Yashoda readiness & MIST",
  },
];

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (token) window.localStorage.setItem(AUTH_TOKEN_KEY, token);
    else window.localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

interface RegisterPayload {
  email: string;
  password: string;
  full_name: string;
  role: "ambulance_108" | "hospital_er";
  hospital_id?: string | null;
  unit_id?: string | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (payload: RegisterPayload) => Promise<AuthUser>;
  logout: () => void;
  hasRole: (...roles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const saved = getStoredToken();
    if (!saved) {
      queueMicrotask(() => {
        if (active) setLoading(false);
      });
      return () => {
        active = false;
      };
    }
    queueMicrotask(() => {
      if (active) setToken(saved);
    });
    fetch(`${API_BASE_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${saved}` },
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Session expired");
        return (await res.json()) as AuthUser;
      })
      .then((me) => {
        if (!active) return;
        setUser(me);
      })
      .catch(() => {
        if (!active) return;
        setStoredToken(null);
        setToken(null);
        setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || data?.detail || "Sign-in failed.");
    }
    setStoredToken(data.access_token);
    setToken(data.access_token);
    setUser(data.user as AuthUser);
    return data.user as AuthUser;
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    const res = await fetch(`${API_BASE_URL}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        data?.error?.message || data?.detail || "Registration failed."
      );
    }
    setStoredToken(data.access_token);
    setToken(data.access_token);
    setUser(data.user as AuthUser);
    return data.user as AuthUser;
  }, []);

  const logout = useCallback(() => {
    setStoredToken(null);
    setToken(null);
    setUser(null);
  }, []);

  const hasRole = useCallback(
    (...roles: UserRole[]) => Boolean(user && roles.includes(user.role)),
    [user]
  );

  return (
    <AuthContext.Provider
      value={{ user, token, loading, login, register, logout, hasRole }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider />");
  }
  return ctx;
}
