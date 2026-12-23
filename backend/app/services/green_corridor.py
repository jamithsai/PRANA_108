"""
Predictive Green Corridor Signal Preemption Service for PRANA-108.

Matches major highway traffic signals along an active 108 ambulance -> crash ->
trauma-hospital route (Odisha NH-16 and Hyderabad NH-65/ORR), predicts ETA to
each junction, computes preemption wave states (CLEARED, GREEN_LOCKED,
HOLD_QUEUE, STANDBY), and estimates realistic seconds saved.

Note: Signal controller activation is simulated for pilot demonstration and
structured for future ITMS / SCATS / Traffic Police webhook integration.
"""

from __future__ import annotations

from datetime import datetime, timezone
from threading import Lock
from typing import Literal, Optional

from pydantic import BaseModel, Field

from app.db.models import Ambulance, Incident
from app.schemas.contracts import GeoJSONLineString
from app.services.routing import detect_corridor, haversine_km

SignalState = Literal["CLEARED", "GREEN_LOCKED", "HOLD_QUEUE", "STANDBY"]


class TrafficSignalSpec(BaseModel):
    id: str
    name: str
    corridor: str
    zone: str
    lat: float
    lng: float
    avg_delay_sec: int = 42
    control_desk: str


class GreenCorridorSignalOut(BaseModel):
    id: str
    name: str
    zone: str
    lat: float
    lng: float
    order: int
    distance_from_start_km: float
    distance_from_ambulance_km: float
    eta_seconds: int
    state: SignalState
    preemption_window: str
    estimated_saved_sec: int


class GreenCorridorPlanOut(BaseModel):
    incident_id: str
    corridor: str
    corridor_label: str
    ambulance_id: Optional[str] = None
    ambulance_callsign: Optional[str] = None
    ambulance_progress_pct: float = 0.0
    matched_hospital_name: Optional[str] = None
    control_desk: str
    wave_active: bool
    manual_override: bool
    simulated_wave: bool = True
    total_signals: int
    green_locked_count: int
    cleared_count: int
    estimated_time_saved_sec: int
    next_signal_name: Optional[str] = None
    next_signal_eta_sec: Optional[int] = None
    police_dispatch_preview: str
    integration_note: str
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    signals: list[GreenCorridorSignalOut] = Field(default_factory=list)


class GreenCorridorOverrideRequest(BaseModel):
    enabled: bool = Field(..., description="True to force Green Wave lock on route signals")


# Ordered real-world junction catalog across both PRANA-108 corridors
CORRIDOR_SIGNALS: list[TrafficSignalSpec] = [
    # --- Odisha NH-16 (Khordha -> Bhubaneswar -> Cuttack) ---
    TrafficSignalSpec(
        id="sig-od-khordha",
        name="Khordha Bypass Signal",
        corridor="odisha-nh16",
        zone="Khordha Sector",
        lat=20.1818,
        lng=85.6193,
        avg_delay_sec=38,
        control_desk="Khordha Highway Patrol & Commissionerate Traffic",
    ),
    TrafficSignalSpec(
        id="sig-od-pitapalli",
        name="Pitapalli Junction",
        corridor="odisha-nh16",
        zone="NH-16 West",
        lat=20.1895,
        lng=85.6720,
        avg_delay_sec=44,
        control_desk="Khordha Highway Patrol & Commissionerate Traffic",
    ),
    TrafficSignalSpec(
        id="sig-od-tomando",
        name="Tomando / Janla Signal",
        corridor="odisha-nh16",
        zone="Janla NH-16",
        lat=20.2035,
        lng=85.7290,
        avg_delay_sec=40,
        control_desk="Bhubaneswar-Cuttack Commissionerate Traffic",
    ),
    TrafficSignalSpec(
        id="sig-od-patrapada",
        name="Patrapada / AIIMS Turnoff",
        corridor="odisha-nh16",
        zone="AIIMS Approach",
        lat=20.2280,
        lng=85.7680,
        avg_delay_sec=52,
        control_desk="Bhubaneswar-Cuttack Commissionerate Traffic",
    ),
    TrafficSignalSpec(
        id="sig-od-khandagiri",
        name="Khandagiri Square",
        corridor="odisha-nh16",
        zone="BBSR West",
        lat=20.2525,
        lng=85.7885,
        avg_delay_sec=58,
        control_desk="Bhubaneswar-Cuttack Commissionerate Traffic",
    ),
    TrafficSignalSpec(
        id="sig-od-baramunda",
        name="Baramunda Chhak",
        corridor="odisha-nh16",
        zone="BBSR Central",
        lat=20.2756,
        lng=85.8004,
        avg_delay_sec=55,
        control_desk="Bhubaneswar-Cuttack Commissionerate Traffic",
    ),
    TrafficSignalSpec(
        id="sig-od-jayadev",
        name="Jayadev Vihar Square",
        corridor="odisha-nh16",
        zone="BBSR Central",
        lat=20.2952,
        lng=85.8224,
        avg_delay_sec=60,
        control_desk="Bhubaneswar-Cuttack Commissionerate Traffic",
    ),
    TrafficSignalSpec(
        id="sig-od-rasulgarh",
        name="Rasulgarh Square",
        corridor="odisha-nh16",
        zone="BBSR East",
        lat=20.2965,
        lng=85.8455,
        avg_delay_sec=62,
        control_desk="Bhubaneswar-Cuttack Commissionerate Traffic",
    ),
    TrafficSignalSpec(
        id="sig-od-pahala",
        name="Pahala Chhak",
        corridor="odisha-nh16",
        zone="BBSR-CTC Link",
        lat=20.3635,
        lng=85.8752,
        avg_delay_sec=40,
        control_desk="Bhubaneswar-Cuttack Commissionerate Traffic",
    ),
    TrafficSignalSpec(
        id="sig-od-phulnakhara",
        name="Phulnakhara Junction",
        corridor="odisha-nh16",
        zone="Cuttack South",
        lat=20.3890,
        lng=85.8810,
        avg_delay_sec=46,
        control_desk="Bhubaneswar-Cuttack Commissionerate Traffic",
    ),
    TrafficSignalSpec(
        id="sig-od-linkroad",
        name="Link Road Cuttack",
        corridor="odisha-nh16",
        zone="Cuttack Urban",
        lat=20.4450,
        lng=85.8860,
        avg_delay_sec=54,
        control_desk="Bhubaneswar-Cuttack Commissionerate Traffic",
    ),
    TrafficSignalSpec(
        id="sig-od-mangalabag",
        name="SCB / Mangalabag Signal",
        corridor="odisha-nh16",
        zone="SCB Approach",
        lat=20.4716,
        lng=85.8878,
        avg_delay_sec=48,
        control_desk="Bhubaneswar-Cuttack Commissionerate Traffic",
    ),
    # --- Hyderabad NH-65 / ORR (Patancheru -> Central -> LB Nagar -> Ghatkesar) ---
    TrafficSignalSpec(
        id="sig-hyd-patancheru",
        name="Patancheru NH-65 Junction",
        corridor="hyderabad-nh65",
        zone="Sangareddy / West",
        lat=17.5287,
        lng=78.2666,
        avg_delay_sec=46,
        control_desk="Cyberabad Traffic Police & HTP Command",
    ),
    TrafficSignalSpec(
        id="sig-hyd-chandanagar",
        name="Chandanagar / Miyapur Signal",
        corridor="hyderabad-nh65",
        zone="West Corridor",
        lat=17.4930,
        lng=78.3160,
        avg_delay_sec=58,
        control_desk="Cyberabad Traffic Police & HTP Command",
    ),
    TrafficSignalSpec(
        id="sig-hyd-gachibowli",
        name="Gachibowli ORR Exit",
        corridor="hyderabad-nh65",
        zone="ORR / IT Hub",
        lat=17.4436,
        lng=78.3662,
        avg_delay_sec=55,
        control_desk="Cyberabad Traffic Police & HTP Command",
    ),
    TrafficSignalSpec(
        id="sig-hyd-jubilee",
        name="Jubilee Hills Checkpost",
        corridor="hyderabad-nh65",
        zone="Central West",
        lat=17.4156,
        lng=78.4126,
        avg_delay_sec=64,
        control_desk="Hyderabad Traffic Police (HTP) ITMS",
    ),
    TrafficSignalSpec(
        id="sig-hyd-panjagutta",
        name="Panjagutta / NIMS Circle",
        corridor="hyderabad-nh65",
        zone="NIMS Approach",
        lat=17.4221,
        lng=78.4521,
        avg_delay_sec=62,
        control_desk="Hyderabad Traffic Police (HTP) ITMS",
    ),
    TrafficSignalSpec(
        id="sig-hyd-secunderabad",
        name="Paradise / Gandhi Approach",
        corridor="hyderabad-nh65",
        zone="Secunderabad",
        lat=17.4244,
        lng=78.5042,
        avg_delay_sec=56,
        control_desk="Hyderabad Traffic Police (HTP) ITMS",
    ),
    TrafficSignalSpec(
        id="sig-hyd-lbnagar",
        name="LB Nagar NH-65 Circle",
        corridor="hyderabad-nh65",
        zone="East NH-65",
        lat=17.3457,
        lng=78.5522,
        avg_delay_sec=66,
        control_desk="Rachakonda Traffic Police & HTP Command",
    ),
    TrafficSignalSpec(
        id="sig-hyd-hayathnagar",
        name="Hayathnagar Signal",
        corridor="hyderabad-nh65",
        zone="East Highway",
        lat=17.3282,
        lng=78.6041,
        avg_delay_sec=44,
        control_desk="Rachakonda Traffic Police & HTP Command",
    ),
    TrafficSignalSpec(
        id="sig-hyd-ghatkesar",
        name="Ghatkesar ORR East",
        corridor="hyderabad-nh65",
        zone="ORR East",
        lat=17.4496,
        lng=78.6815,
        avg_delay_sec=40,
        control_desk="Rachakonda Traffic Police & HTP Command",
    ),
]

# Thread-safe in-memory override set (avoids requiring DB migration on Render SQLite)
_OVERRIDE_LOCK = Lock()
_MANUAL_OVERRIDES: dict[str, bool] = {}


def set_green_corridor_override(incident_id: str, enabled: bool) -> bool:
    with _OVERRIDE_LOCK:
        if enabled:
            _MANUAL_OVERRIDES[incident_id] = True
        else:
            _MANUAL_OVERRIDES.pop(incident_id, None)
        return _MANUAL_OVERRIDES.get(incident_id, False)


def get_green_corridor_override(incident_id: str) -> bool:
    with _OVERRIDE_LOCK:
        return _MANUAL_OVERRIDES.get(incident_id, False)


def _point_to_segment_km(
    lat: float,
    lng: float,
    lat1: float,
    lng1: float,
    lat2: float,
    lng2: float,
) -> tuple[float, float]:
    """Return (distance_km, fraction_along_segment_0_to_1)."""
    dx = lng2 - lng1
    dy = lat2 - lat1
    denom = dx * dx + dy * dy
    if denom <= 1e-12:
        return haversine_km(lat, lng, lat1, lng1), 0.0
    t = max(0.0, min(1.0, ((lng - lng1) * dx + (lat - lat1) * dy) / denom))
    proj_lat = lat1 + t * dy
    proj_lng = lng1 + t * dx
    return haversine_km(lat, lng, proj_lat, proj_lng), t


def _extract_route_coords(
    incident: Incident, ambulance: Optional[Ambulance]
) -> list[list[float]]:
    if ambulance is not None and ambulance.route_geojson_json:
        try:
            g = GeoJSONLineString.model_validate_json(ambulance.route_geojson_json)
            if len(g.coordinates) >= 2:
                return g.coordinates
        except Exception:
            pass
    if incident.recommended_route_json:
        try:
            g = GeoJSONLineString.model_validate_json(incident.recommended_route_json)
            if len(g.coordinates) >= 2:
                return g.coordinates
        except Exception:
            pass
    return [[incident.lng, incident.lat]]


def build_green_corridor_plan(
    incident: Incident,
    ambulance: Optional[Ambulance] = None,
    avg_emergency_speed_kmh: float = 52.0,
) -> GreenCorridorPlanOut:
    """Compute predictive traffic-signal preemption plan along the active route."""
    corridor = getattr(incident, "corridor", None) or detect_corridor(
        incident.lat, incident.lng
    )
    corridor_label = "HYD · NH-65 / ORR" if corridor == "hyderabad-nh65" else "OD · NH-16"
    default_desk = (
        "Hyderabad Traffic Police (HTP) ITMS"
        if corridor == "hyderabad-nh65"
        else "Bhubaneswar-Cuttack Commissionerate Traffic"
    )
    coords = _extract_route_coords(incident, ambulance)
    manual_override = get_green_corridor_override(incident.id)

    # Precompute cumulative segment lengths in km
    seg_lengths = [
        haversine_km(a[1], a[0], b[1], b[0])
        for a, b in zip(coords[:-1], coords[1:])
    ]
    total_route_km = sum(seg_lengths) or 0.1
    cum_lengths = [0.0]
    for sl in seg_lengths:
        cum_lengths.append(cum_lengths[-1] + sl)

    progress_pct = float(ambulance.progress_pct) if ambulance is not None else 0.0
    progress_km = (max(0.0, min(100.0, progress_pct)) / 100.0) * total_route_km

    corridor_sigs = [s for s in CORRIDOR_SIGNALS if s.corridor == corridor]
    matched: list[tuple[float, TrafficSignalSpec]] = []

    if len(coords) >= 2:
        for sig in corridor_sigs:
            best_dist = float("inf")
            best_along = 0.0
            for idx, (a, b) in enumerate(zip(coords[:-1], coords[1:])):
                d_km, t = _point_to_segment_km(sig.lat, sig.lng, a[1], a[0], b[1], b[0])
                if d_km < best_dist:
                    best_dist = d_km
                    best_along = cum_lengths[idx] + t * seg_lengths[idx]
            if best_dist <= 2.4:
                matched.append((best_along, sig))

    # Fallback: include closest 3 signals on corridor so UI always has meaningful junctions
    if not matched and corridor_sigs:
        ranked = sorted(
            corridor_sigs,
            key=lambda s: haversine_km(incident.lat, incident.lng, s.lat, s.lng),
        )[:3]
        matched = [
            (haversine_km(incident.lat, incident.lng, s.lat, s.lng), s) for s in ranked
        ]

    matched.sort(key=lambda pair: pair[0])

    wave_active = bool(
        manual_override
        or incident.severity == "CRITICAL"
        or (ambulance is not None and ambulance.status in ("DISPATCHED", "EN_ROUTE", "TRANSPORTING"))
    )

    signals_out: list[GreenCorridorSignalOut] = []
    locked_assigned = 0
    queued_assigned = 0
    cleared_count = 0
    saved_total = 0
    next_sig_name: Optional[str] = None
    next_sig_eta: Optional[int] = None

    for order_idx, (along_km, sig) in enumerate(matched, start=1):
        delta_km = along_km - progress_km
        if delta_km < -0.15 and progress_pct > 0:
            state: SignalState = "CLEARED"
            dist_ahead = 0.0
            eta_sec = 0
            window = "Passed"
            saved = sig.avg_delay_sec if wave_active else 0
            cleared_count += 1
        else:
            dist_ahead = max(0.0, delta_km)
            eta_sec = int(round((dist_ahead / max(avg_emergency_speed_kmh, 25.0)) * 3600.0))
            if wave_active and (manual_override or locked_assigned == 0 or eta_sec <= 150):
                # Lock next immediate signals (up to 3 under manual override, or imminent <=150s)
                if (manual_override and locked_assigned < 3) or (
                    not manual_override and locked_assigned < 2
                ):
                    state = "GREEN_LOCKED"
                    locked_assigned += 1
                    pre_start = max(0, eta_sec - 35)
                    pre_end = eta_sec + 18
                    window = f"T-{pre_start}s → T+{pre_end}s"
                    saved = sig.avg_delay_sec
                elif queued_assigned < 2:
                    state = "HOLD_QUEUE"
                    queued_assigned += 1
                    window = f"Queue at T-{max(15, eta_sec - 45)}s"
                    saved = int(sig.avg_delay_sec * 0.8)
                else:
                    state = "STANDBY"
                    window = "Awaiting approach"
                    saved = int(sig.avg_delay_sec * 0.5)
            elif wave_active and queued_assigned < 2:
                state = "HOLD_QUEUE"
                queued_assigned += 1
                window = f"Queue at T-{max(15, eta_sec - 45)}s"
                saved = int(sig.avg_delay_sec * 0.75)
            else:
                state = "STANDBY"
                window = "Manual override off" if not wave_active else "Awaiting approach"
                saved = 0

            if next_sig_name is None:
                next_sig_name = sig.name
                next_sig_eta = eta_sec

        saved_total += saved
        signals_out.append(
            GreenCorridorSignalOut(
                id=sig.id,
                name=sig.name,
                zone=sig.zone,
                lat=sig.lat,
                lng=sig.lng,
                order=order_idx,
                distance_from_start_km=round(along_km, 2),
                distance_from_ambulance_km=round(dist_ahead, 2),
                eta_seconds=eta_sec,
                state=state,
                preemption_window=window,
                estimated_saved_sec=saved,
            )
        )

    desk = matched[0][1].control_desk if matched else default_desk
    unit_label = ambulance.callsign if ambulance is not None else "108 Unit (pending)"
    hosp_label = incident.matched_hospital_name or "Matched Trauma Hospital"
    if wave_active:
        preview = (
            f"PRIORITY WAVE · {unit_label} → {hosp_label}: "
            f"{locked_assigned} signal(s) green-locked, {queued_assigned} queued via {desk}."
        )
    else:
        preview = (
            f"STANDBY · {unit_label} → {hosp_label}: "
            f"{len(signals_out)} junction(s) mapped along {corridor_label}. Activate Green Wave to preempt."
        )

    return GreenCorridorPlanOut(
        incident_id=incident.id,
        corridor=corridor,
        corridor_label=corridor_label,
        ambulance_id=ambulance.id if ambulance is not None else None,
        ambulance_callsign=ambulance.callsign if ambulance is not None else None,
        ambulance_progress_pct=round(progress_pct, 1),
        matched_hospital_name=incident.matched_hospital_name,
        control_desk=desk,
        wave_active=wave_active,
        manual_override=manual_override,
        simulated_wave=True,
        total_signals=len(signals_out),
        green_locked_count=locked_assigned,
        cleared_count=cleared_count,
        estimated_time_saved_sec=saved_total,
        next_signal_name=next_sig_name,
        next_signal_eta_sec=next_sig_eta,
        police_dispatch_preview=preview,
        integration_note=(
            "Simulated V2I / ITMS preemption wave for pilot demo; schema ready for "
            "Commissionerate / HTP SCATS traffic-controller webhook integration."
        ),
        signals=signals_out,
    )
