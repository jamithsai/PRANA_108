import { Platform } from "react-native";
import type {
  APIErrorResponse,
  CrashAssessmentResponse,
  HealthOut,
  IncidentDetailOut,
  IncidentOut,
  OfflineSOSDecodeResponse,
  TelemetryIngestRequest,
  TriageGuidanceOut,
  TriageUpdateRequest,
} from "../types/contracts";

export const DEFAULT_SERVER_URL =
  Platform.OS === "web" ? "http://localhost:8000" : "http://10.0.2.2:8000";

export class PranaAPIError extends Error {
  status: number;
  code: string;
  requestId?: string | null;

  constructor(
    message: string,
    status: number,
    code = "API_ERROR",
    requestId?: string | null
  ) {
    super(message);
    this.name = "PranaAPIError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

export function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return DEFAULT_SERVER_URL;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

async function request<T>(
  baseUrl: string,
  path: string,
  init?: RequestInit,
  timeoutMs = 7000
): Promise<T> {
  const root = normalizeBaseUrl(baseUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${root}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers || {}),
      },
    });

    if (!res.ok) {
      let parsed: APIErrorResponse | null = null;
      try {
        parsed = (await res.json()) as APIErrorResponse;
      } catch {
        // non-JSON fallback
      }
      throw new PranaAPIError(
        parsed?.error?.message || `HTTP ${res.status} calling ${path}`,
        res.status,
        parsed?.error?.code || "HTTP_ERROR",
        parsed?.error?.request_id || res.headers.get("X-Request-ID")
      );
    }

    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export function createPranaClient(baseUrl: string) {
  return {
    getHealth: () => request<HealthOut>(baseUrl, "/api/health"),

    ingestTelemetry: (payload: TelemetryIngestRequest) =>
      request<CrashAssessmentResponse>(baseUrl, "/api/incidents/telemetry", {
        method: "POST",
        body: JSON.stringify(payload),
      }),

    listIncidents: () => request<IncidentOut[]>(baseUrl, "/api/incidents"),

    getIncidentDetail: (incidentId: string) =>
      request<IncidentDetailOut>(
        baseUrl,
        `/api/incidents/${encodeURIComponent(incidentId)}`
      ),

    cancelIncident: (incidentId: string) =>
      request<IncidentOut>(
        baseUrl,
        `/api/incidents/${encodeURIComponent(incidentId)}/cancel`,
        { method: "POST" }
      ),

    submitTriage: (incidentId: string, payload: TriageUpdateRequest) =>
      request<TriageGuidanceOut>(
        baseUrl,
        `/api/incidents/${encodeURIComponent(incidentId)}/triage`,
        {
          method: "POST",
          body: JSON.stringify(payload),
        }
      ),

    decodeOfflineSOS: (packetB64: string, createIncident = true) =>
      request<OfflineSOSDecodeResponse>(baseUrl, "/api/offline-sos/decode", {
        method: "POST",
        body: JSON.stringify({
          packet_b64: packetB64,
          create_incident: createIncident,
        }),
      }),
  };
}
