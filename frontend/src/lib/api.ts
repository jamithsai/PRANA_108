import type {
  APIErrorResponse,
  AmbulanceLocationStepRequest,
  AmbulanceOut,
  CrashAssessmentResponse,
  DispatchAssignmentOut,
  EvalBenchmarkOut,
  HealthOut,
  HospitalOut,
  HospitalReadinessResponse,
  HospitalReadinessUpdate,
  IncidentCreate,
  IncidentDetailOut,
  IncidentOut,
  LanguageCode,
  OfflineSOSDecodeRequest,
  OfflineSOSDecodeResponse,
  OfflineSOSEncodeResponse,
  OfflineSOSPacket,
  TelemetryIngestRequest,
  TriageGuidanceOut,
  TriageUpdateRequest,
} from "./types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ||
  "http://localhost:8000";

export class PranaAPIError extends Error {
  status: number;
  code: string;
  requestId?: string | null;
  details?: unknown;

  constructor(
    message: string,
    status: number,
    code = "API_ERROR",
    requestId?: string | null,
    details?: unknown
  ) {
    super(message);
    this.name = "PranaAPIError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.details = details;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${API_BASE_URL}${path}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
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
      parsed?.error?.request_id || res.headers.get("X-Request-ID"),
      parsed?.error?.details
    );
  }

  return (await res.json()) as T;
}

export const pranaApi = {
  getHealth: () => request<HealthOut>("/api/health"),

  ingestTelemetry: (payload: TelemetryIngestRequest) =>
    request<CrashAssessmentResponse>("/api/incidents/telemetry", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listIncidents: (includeCancelled = false) =>
    request<IncidentOut[]>(
      `/api/incidents?include_cancelled=${includeCancelled ? "true" : "false"}`
    ),

  createIncident: (payload: IncidentCreate) =>
    request<IncidentOut>("/api/incidents", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getIncidentDetail: (incidentId: string) =>
    request<IncidentDetailOut>(`/api/incidents/${encodeURIComponent(incidentId)}`),

  cancelIncident: (incidentId: string) =>
    request<IncidentOut>(
      `/api/incidents/${encodeURIComponent(incidentId)}/cancel`,
      { method: "POST" }
    ),

  dispatchIncident: (incidentId: string) =>
    request<DispatchAssignmentOut>(
      `/api/incidents/${encodeURIComponent(incidentId)}/dispatch`,
      { method: "POST" }
    ),

  submitTriage: (incidentId: string, payload: TriageUpdateRequest) =>
    request<TriageGuidanceOut>(
      `/api/incidents/${encodeURIComponent(incidentId)}/triage`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  getTriage: (incidentId: string, lang: LanguageCode = "en") =>
    request<TriageGuidanceOut>(
      `/api/incidents/${encodeURIComponent(incidentId)}/triage?lang=${lang}`
    ),

  listHospitals: () => request<HospitalOut[]>("/api/hospitals"),

  getHospital: (hospitalId: string) =>
    request<HospitalOut>(`/api/hospitals/${encodeURIComponent(hospitalId)}`),

  updateHospitalReadiness: (
    hospitalId: string,
    payload: HospitalReadinessUpdate
  ) =>
    request<HospitalReadinessResponse>(
      `/api/hospitals/${encodeURIComponent(hospitalId)}/readiness`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    ),

  listAmbulances: () => request<AmbulanceOut[]>("/api/ambulances"),

  stepAmbulance: (
    ambulanceId: string,
    payload: AmbulanceLocationStepRequest = { advance_step_pct: 20 }
  ) =>
    request<AmbulanceOut>(
      `/api/ambulances/${encodeURIComponent(ambulanceId)}/step`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  encodeOfflineSOS: (payload: OfflineSOSPacket) =>
    request<OfflineSOSEncodeResponse>("/api/offline-sos/encode", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  decodeOfflineSOS: (payload: OfflineSOSDecodeRequest) =>
    request<OfflineSOSDecodeResponse>("/api/offline-sos/decode", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getEvalBenchmark: () => request<EvalBenchmarkOut>("/api/eval"),
};
