import type {
  APIErrorResponse,
  AmbulanceLocationStepRequest,
  AmbulanceOut,
  CrashAssessmentResponse,
  DispatchAssignmentOut,
  EvalBenchmarkOut,
  GreenCorridorPlanOut,
  HealthOut,
  HospitalOut,
  HospitalReadinessResponse,
  HospitalReadinessUpdate,
  HospitalResponseRequest,
  IncidentCreate,
  IncidentDetailOut,
  IncidentLifecycleOut,
  IncidentOut,
  LanguageCode,
  LifecycleStageRequest,
  MedicalProfileIn,
  MedicalProfileOut,
  MeshRelayRequest,
  MeshRelayResponse,
  NotifyContactsRequest,
  NotifyContactsResponse,
  OfflineSOSDecodeRequest,
  OfflineSOSDecodeResponse,
  OfflineSOSEncodeResponse,
  OfflineSOSPacket,
  PublicIncidentTrackOut,
  SafetyCheckMissedRequest,
  SafetyCheckStepRequest,
  SafetyCheckStepResponse,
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

async function request<T>(
  path: string,
  init?: RequestInit & { timeoutMs?: number }
): Promise<T> {
  const url = `${API_BASE_URL}${path}`;
  const { timeoutMs = 10000, signal: externalSignal, ...fetchInit } = init || {};
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  let authHeader: Record<string, string> = {};
  if (typeof window !== "undefined") {
    try {
      const savedToken = window.localStorage.getItem("prana108_auth_token");
      if (savedToken) {
        authHeader = { Authorization: `Bearer ${savedToken}` };
      }
    } catch {
      // ignore storage errors
    }
  }

  let res: Response;
  try {
    res = await fetch(url, {
      ...fetchInit,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...authHeader,
        ...(fetchInit.headers || {}),
      },
      cache: "no-store",
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new PranaAPIError(
        `Request timed out after ${Math.round(timeoutMs / 1000)}s calling ${path}. Ensure FastAPI is running on :8000.`,
        408,
        "REQUEST_TIMEOUT"
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }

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

  listIncidents: (includeCancelled = false, corridor?: string) => {
    const qs = new URLSearchParams({
      include_cancelled: includeCancelled ? "true" : "false",
    });
    if (corridor) qs.set("corridor", corridor);
    return request<IncidentOut[]>(`/api/incidents?${qs.toString()}`);
  },

  createIncident: (payload: IncidentCreate) =>
    request<IncidentOut>("/api/incidents", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getIncidentDetail: (incidentId: string, trackingToken?: string | null) => {
    const qs = trackingToken
      ? `?tracking_token=${encodeURIComponent(trackingToken)}`
      : "";
    return request<IncidentDetailOut>(
      `/api/incidents/${encodeURIComponent(incidentId)}${qs}`
    );
  },

  trackIncident: (trackingToken: string) =>
    request<PublicIncidentTrackOut>(
      `/api/incidents/track/${encodeURIComponent(trackingToken)}`
    ),

  cancelIncident: (incidentId: string, trackingToken?: string | null) => {
    const qs = trackingToken
      ? `?tracking_token=${encodeURIComponent(trackingToken)}`
      : "";
    return request<IncidentOut>(
      `/api/incidents/${encodeURIComponent(incidentId)}/cancel${qs}`,
      { method: "POST" }
    );
  },

  dispatchIncident: (incidentId: string) =>
    request<DispatchAssignmentOut>(
      `/api/incidents/${encodeURIComponent(incidentId)}/dispatch`,
      { method: "POST" }
    ),

  submitTriage: (
    incidentId: string,
    payload: TriageUpdateRequest,
    trackingToken?: string | null
  ) => {
    const qs = trackingToken
      ? `?tracking_token=${encodeURIComponent(trackingToken)}`
      : "";
    return request<TriageGuidanceOut>(
      `/api/incidents/${encodeURIComponent(incidentId)}/triage${qs}`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  getTriage: (
    incidentId: string,
    lang: LanguageCode = "en",
    trackingToken?: string | null
  ) => {
    const qs = new URLSearchParams({ lang });
    if (trackingToken) qs.set("tracking_token", trackingToken);
    return request<TriageGuidanceOut>(
      `/api/incidents/${encodeURIComponent(incidentId)}/triage?${qs.toString()}`
    );
  },

  getIncidentFhirBundle: (incidentId: string, lang: LanguageCode = "en") =>
    request<Record<string, unknown>>(
      `/api/incidents/${encodeURIComponent(incidentId)}/fhir-bundle?lang=${lang}`
    ),

  listHospitals: (corridor?: string) =>
    request<HospitalOut[]>(
      corridor
        ? `/api/hospitals?corridor=${encodeURIComponent(corridor)}`
        : "/api/hospitals"
    ),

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

  listAmbulances: (corridor?: string) =>
    request<AmbulanceOut[]>(
      corridor
        ? `/api/ambulances?corridor=${encodeURIComponent(corridor)}`
        : "/api/ambulances"
    ),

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

  getGreenCorridor: (incidentId: string) =>
    request<GreenCorridorPlanOut>(
      `/api/ambulances/green-corridor/${encodeURIComponent(incidentId)}`
    ),

  setGreenCorridorOverride: (incidentId: string, enabled: boolean) =>
    request<GreenCorridorPlanOut>(
      `/api/ambulances/green-corridor/${encodeURIComponent(incidentId)}/override`,
      {
        method: "POST",
        body: JSON.stringify({ enabled }),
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

  simulateMeshRelay: (payload: MeshRelayRequest) =>
    request<MeshRelayResponse>("/api/offline-sos/mesh-relay", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getEvalBenchmark: (timeoutMs = 10000) =>
    request<EvalBenchmarkOut>("/api/eval", { timeoutMs }),

  resetDemo: (corridor?: string) =>
    request<{
      status: string;
      incidents_cleared: number;
      hospitals_reset: number;
      ambulances_reset: number;
      seeded_incidents: IncidentOut[];
    }>(
      corridor
        ? `/api/incidents/reset-demo?corridor=${encodeURIComponent(corridor)}`
        : "/api/incidents/reset-demo",
      { method: "POST" }
    ),

  saveProfile: (payload: MedicalProfileIn) =>
    request<MedicalProfileOut>("/api/profiles", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getProfile: (profileId: string) =>
    request<MedicalProfileOut>(`/api/profiles/${encodeURIComponent(profileId)}`),

  notifyContacts: (
    incidentId: string,
    payload: NotifyContactsRequest,
    trackingToken?: string | null
  ) => {
    const qs = trackingToken
      ? `?tracking_token=${encodeURIComponent(trackingToken)}`
      : "";
    return request<NotifyContactsResponse>(
      `/api/incidents/${encodeURIComponent(incidentId)}/notify-contacts${qs}`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  safetyCheckMissed: (payload: SafetyCheckMissedRequest) =>
    request<IncidentOut>("/api/incidents/safety-check-missed", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  safetyCheckStep: (payload: SafetyCheckStepRequest) =>
    request<SafetyCheckStepResponse>("/api/incidents/safety-check-step", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getIncidentLifecycle: (incidentId: string, trackingToken?: string | null) => {
    const qs = trackingToken
      ? `?tracking_token=${encodeURIComponent(trackingToken)}`
      : "";
    return request<IncidentLifecycleOut>(
      `/api/incidents/${encodeURIComponent(incidentId)}/lifecycle${qs}`
    );
  },

  submitHospitalResponse: (
    incidentId: string,
    payload: HospitalResponseRequest
  ) =>
    request<IncidentLifecycleOut>(
      `/api/incidents/${encodeURIComponent(incidentId)}/hospital-response`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),

  advanceLifecycleStage: (
    incidentId: string,
    payload: LifecycleStageRequest
  ) =>
    request<IncidentLifecycleOut>(
      `/api/incidents/${encodeURIComponent(incidentId)}/lifecycle-stage`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
};
