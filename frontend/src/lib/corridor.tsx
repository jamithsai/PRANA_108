"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

export type CorridorId = "odisha-nh16" | "hyderabad-nh65";

export interface CorridorMeta {
  id: CorridorId;
  shortLabel: string;
  label: string;
  subtitle: string;
  highwayTag: string;
  center: [number, number]; // [lat, lng]
  zoom: number;
  crashPresets: {
    primary: { lat: number; lng: number; label: string };
    secondary: { lat: number; lng: number; label: string };
  };
  defaultLang: "en" | "hi" | "or" | "te";
}

export const CORRIDORS: Record<CorridorId, CorridorMeta> = {
  "odisha-nh16": {
    id: "odisha-nh16",
    shortLabel: "OD · NH-16",
    label: "Odisha (NH-16 Khordha–BBSR–Cuttack)",
    subtitle: "GOLDEN-HOUR TRAUMA NETWORK · OD NH-16",
    highwayTag: "NH-16 Khordha–Bhubaneswar–Cuttack",
    center: [20.26, 85.76],
    zoom: 11,
    crashPresets: {
      primary: { lat: 20.2038, lng: 85.7292, label: "Janla / Pitapalli · NH-16" },
      secondary: { lat: 20.363, lng: 85.875, label: "Pahala / Phulnakhara · NH-16" },
    },
    defaultLang: "or",
  },
  "hyderabad-nh65": {
    id: "hyderabad-nh65",
    shortLabel: "HYD · NH-65",
    label: "Hyderabad (NH-65 / NH-44 / ORR)",
    subtitle: "GOLDEN-HOUR TRAUMA NETWORK · HYD NH-65/ORR",
    highwayTag: "NH-65 / NH-44 / ORR Hyderabad",
    center: [17.4, 78.47],
    zoom: 11,
    crashPresets: {
      primary: { lat: 17.329, lng: 78.6025, label: "Hayathnagar · NH-65 East" },
      secondary: { lat: 17.526, lng: 78.2685, label: "Patancheru · NH-65 West" },
    },
    defaultLang: "te",
  },
};

const STORAGE_KEY = "prana108_corridor";

interface CorridorContextValue {
  corridor: CorridorId;
  meta: CorridorMeta;
  setCorridor: (id: CorridorId) => void;
}

const CorridorContext = createContext<CorridorContextValue | null>(null);

export function CorridorProvider({ children }: { children: ReactNode }) {
  const [corridor, setCorridorState] = useState<CorridorId>("odisha-nh16");

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY) as CorridorId | null;
        if (saved === "odisha-nh16" || saved === "hyderabad-nh65") {
          setCorridorState(saved);
        }
      } catch {
        // ignore storage errors
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const setCorridor = useCallback((id: CorridorId) => {
    setCorridorState(id);
    try {
      window.localStorage.setItem(STORAGE_KEY, id);
    } catch {
      // ignore storage errors
    }
  }, []);

  return (
    <CorridorContext.Provider
      value={{ corridor, meta: CORRIDORS[corridor], setCorridor }}
    >
      {children}
    </CorridorContext.Provider>
  );
}

export function useCorridor(): CorridorContextValue {
  const ctx = useContext(CorridorContext);
  if (!ctx) {
    throw new Error("useCorridor must be used inside <CorridorProvider />");
  }
  return ctx;
}
