import type {
  APIErrorResponse,
  AmbulanceOut,
  CorridorId,
  CrashAssessmentResponse,
  HealthOut,
  HospitalOut,
  HospitalReadinessResponse,
  HospitalReadinessUpdate,
  IncidentCreate,
  IncidentDetailOut,
  IncidentOut,
  LoginResponse,
  MedicalProfileIn,
  MedicalProfileOut,
  NotifyContactsRequest,
  NotifyContactsResponse,
  OfflineSOSDecodeResponse,
  PublicIncidentTrackOut,
  SafetyCheckStepRequest,
  SafetyCheckStepResponse,
  TelemetryIngestRequest,
  TriageGuidanceOut,
  TriageUpdateRequest,
} from "../types/contracts";

// Default straight to live Render production API so real Android/iOS phones
// work anywhere without LAN IP configuration. Override in Staff/Settings for local dev.
export const DEFAULT_SERVER_URL = "https://prana-108-backend.onrender.com";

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
  authToken?: string | null,
  timeoutMs = 15000
): Promise<T> {
  const root = normalizeBaseUrl(baseUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const authHeader: Record<string, string> = authToken
    ? { Authorization: `Bearer ${authToken}` }
    : {};

  try {
    const res = await fetch(`${root}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...authHeader,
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

export function createPranaClient(
  baseUrl: string,
  authToken?: string | null
) {
  return {
    getHealth: () => request<HealthOut>(baseUrl, "/api/health", undefined, null, 25000),

    // Auth
    login: (email: string, password: string) =>
      request<LoginResponse>(baseUrl, "/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      }),

    // Public citizen / bystander flows
    ingestTelemetry: (payload: TelemetryIngestRequest) =>
      request<CrashAssessmentResponse>(
        baseUrl,
        "/api/incidents/telemetry",
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
        authToken
      ),

    createIncident: (payload: IncidentCreate) =>
      request<IncidentOut>(
        baseUrl,
        "/api/incidents",
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
        authToken
      ),

    trackIncident: (trackingToken: string) =>
      request<PublicIncidentTrackOut>(
        baseUrl,
        `/api/incidents/track/${encodeURIComponent(trackingToken)}`,
        undefined,
        authToken
      ),

    cancelIncident: (incidentId: string, trackingToken?: string | null) => {
      const qs = trackingToken
        ? `?tracking_token=${encodeURIComponent(trackingToken)}`
        : "";
      return request<IncidentOut>(
        baseUrl,
        `/api/incidents/${encodeURIComponent(incidentId)}/cancel${qs}`,
        { method: "POST" },
        authToken
      );
    },

    submitTriage: (
      incidentId: string,
      payload: TriageUpdateRequest,
      trackingToken?: string | null
    ) => {
      const qs = trackingToken
        ? `?tracking_token=${encodeURIComponent(trackingToken)}`
        : "";
      return request<TriageGuidanceOut>(
        baseUrl,
        `/api/incidents/${encodeURIComponent(incidentId)}/triage${qs}`,
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
        authToken
      );
    },

    safetyCheckStep: (payload: SafetyCheckStepRequest) =>
      request<SafetyCheckStepResponse>(
        baseUrl,
        "/api/incidents/safety-check-step",
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
        authToken
      ),

    saveProfile: (payload: MedicalProfileIn) =>
      request<MedicalProfileOut>(baseUrl, "/api/profiles", {
        method: "POST",
        body: JSON.stringify(payload),
      }),

    notifyContacts: (incidentId: string, payload: NotifyContactsRequest) =>
      request<NotifyContactsResponse>(
        baseUrl,
        `/api/incidents/${encodeURIComponent(incidentId)}/notify-contacts`,
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
        authToken
      ),

    decodeOfflineSOS: (packetB64: string, createIncident = true) =>
      request<OfflineSOSDecodeResponse>(baseUrl, "/api/offline-sos/decode", {
        method: "POST",
        body: JSON.stringify({
          packet_b64: packetB64,
          create_incident: createIncident,
        }),
      }),

    // Public hospital directory (read-only)
    listHospitals: (corridor?: CorridorId) =>
      request<HospitalOut[]>(
        baseUrl,
        corridor
          ? `/api/hospitals?corridor=${encodeURIComponent(corridor)}`
          : "/api/hospitals"
      ),

    // Staff-only endpoints (strictly require Bearer token)
    listIncidents: (corridor?: CorridorId) =>
      request<IncidentOut[]>(
        baseUrl,
        corridor
          ? `/api/incidents?include_cancelled=false&corridor=${encodeURIComponent(corridor)}`
          : "/api/incidents?include_cancelled=false",
        undefined,
        authToken
      ),

    getIncidentDetail: (incidentId: string, trackingToken?: string | null) => {
      const qs = trackingToken
        ? `?tracking_token=${encodeURIComponent(trackingToken)}`
        : "";
      return request<IncidentDetailOut>(
        baseUrl,
        `/api/incidents/${encodeURIComponent(incidentId)}${qs}`,
        undefined,
        authToken
      );
    },

    listAmbulances: (corridor?: CorridorId) =>
      request<AmbulanceOut[]>(
        baseUrl,
        corridor
          ? `/api/ambulances?corridor=${encodeURIComponent(corridor)}`
          : "/api/ambulances",
        undefined,
        authToken
      ),

    stepAmbulance: (ambulanceId: string, advanceStepPct = 20) =>
      request<AmbulanceOut>(
        baseUrl,
        `/api/ambulances/${encodeURIComponent(ambulanceId)}/step`,
        {
          method: "POST",
          body: JSON.stringify({ advance_step_pct: advanceStepPct }),
        },
        authToken
      ),

    dispatchIncident: (incidentId: string) =>
      request<unknown>(
        baseUrl,
        `/api/incidents/${encodeURIComponent(incidentId)}/dispatch`,
        { method: "POST" },
        authToken
      ),

    resetDemo: (corridor: CorridorId) =>
      request<unknown>(
        baseUrl,
        `/api/incidents/reset-demo?corridor=${encodeURIComponent(corridor)}`,
        { method: "POST" },
        authToken
      ),

    updateHospitalReadiness: (
      hospitalId: string,
      payload: HospitalReadinessUpdate
    ) =>
      request<HospitalReadinessResponse>(
        baseUrl,
        `/api/hospitals/${encodeURIComponent(hospitalId)}/readiness`,
        {
          method: "PATCH",
          body: JSON.stringify(payload),
        },
        authToken
      ),
  };
}
