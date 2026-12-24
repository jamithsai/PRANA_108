"""
Clinical Anti-Referral Routing Engine for PRANA-108 (NH-16 Khordha-Bhubaneswar-Cuttack).

Scores hospitals by:
  1. Clinical Match (Injury Severity & Mechanism x Trauma Level, CT, Blood Bank, Neuro, ICU beds, OT Ready)
  2. Cashless Protection Bonus (PM-RAHAT / GJAY empanelment)
  3. OSRM Real Road Drive-Time & Geometry (with deterministic NH-16 corridor waypoint fallback)

Explicitly detects "Referral Traps" when the geographically nearest PHC/CHC/clinic
lacks life-saving trauma capabilities (CT, blood bank, neuro, ICU, OT) and routes
directly to the highest-scoring trauma-capable hospital.
"""

from __future__ import annotations

import json
import logging
import math
from datetime import datetime, timezone
from typing import Optional, Sequence

import httpx
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.models import Ambulance, Hospital, Incident
from app.schemas.contracts import (
    AVPUState,
    AmbulanceOut,
    AmbulanceStatus,
    BloodGroup,
    DispatchAssignmentOut,
    GeoJSONLineString,
    HospitalMatchCandidate,
    HospitalOut,
    IncidentMechanism,
    IncidentStatus,
    Severity,
)

RARE_BLOOD_GROUPS = {
    BloodGroup.O_NEG.value,
    BloodGroup.AB_NEG.value,
    BloodGroup.B_NEG.value,
    BloodGroup.A_NEG.value,
}
BLOOD_RISK_RED_FLAGS = {"BLOOD_CLOT_DISORDER", "ON_BLOOD_THINNERS"}

logger = logging.getLogger(__name__)

# Ordered NH-16 Spine Waypoints (south -> north: Tangi -> Khordha -> Bhubaneswar -> Cuttack)
# Used for realistic offline road-following polyline fallback when OSRM is unreachable.
NH16_SPINE_WAYPOINTS: list[tuple[float, float]] = [
    (20.0238, 85.4012),  # Tangi
    (20.1150, 85.5250),  # Nirakarpur / Rameshwar
    (20.1818, 85.6193),  # Khordha Bypass
    (20.1895, 85.6720),  # Pitapalli Junction
    (20.2035, 85.7290),  # Janla / Tomando
    (20.2280, 85.7680),  # Patrapada / AIIMS turnoff
    (20.2525, 85.7885),  # Khandagiri Square
    (20.2756, 85.8004),  # Baramunda
    (20.2952, 85.8224),  # Jayadev Vihar
    (20.2965, 85.8455),  # Rasulgarh
    (20.3635, 85.8752),  # Pahala
    (20.3890, 85.8810),  # Phulnakhara
    (20.4450, 85.8860),  # Link Road Cuttack
    (20.4716, 85.8878),  # SCB / Mangalabag Cuttack
]


# Ordered NH-65 / ORR Hyderabad Spine Waypoints (west -> central -> east)
HYD_NH65_SPINE_WAYPOINTS: list[tuple[float, float]] = [
    (17.5287, 78.2666),  # Patancheru NH-65
    (17.4930, 78.3160),  # Chandanagar / Miyapur
    (17.4436, 78.3662),  # Gachibowli / ORR
    (17.4156, 78.4126),  # Jubilee Hills
    (17.4221, 78.4521),  # Punjagutta / NIMS
    (17.4244, 78.5042),  # Secunderabad / Gandhi
    (17.3457, 78.5522),  # LB Nagar NH-65
    (17.3282, 78.6041),  # Hayathnagar NH-65
    (17.4496, 78.6815),  # Ghatkesar ORR East
]


def detect_corridor(lat: float, lng: float) -> str:
    """Auto-detect highway corridor from coordinates."""
    if 16.8 <= lat <= 18.2 and 77.7 <= lng <= 79.2:
        return "hyderabad-nh65"
    return "odisha-nh16"


def _spine_for(lat: float, lng: float) -> list[tuple[float, float]]:
    return HYD_NH65_SPINE_WAYPOINTS if detect_corridor(lat, lng) == "hyderabad-nh65" else NH16_SPINE_WAYPOINTS


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def _nearest_spine_index(lat: float, lng: float, spine: list[tuple[float, float]]) -> int:
    best_i = 0
    best_d = float("inf")
    for i, (w_lat, w_lng) in enumerate(spine):
        d = haversine_km(lat, lng, w_lat, w_lng)
        if d < best_d:
            best_d = d
            best_i = i
    return best_i


def build_offline_corridor_route(
    orig_lat: float,
    orig_lng: float,
    dest_lat: float,
    dest_lng: float,
    avg_speed_kmh: float = 48.0,
) -> tuple[GeoJSONLineString, float, float]:
    """
    Build a realistic corridor GeoJSON LineString (NH-16 Odisha or NH-65/ORR Hyderabad)
    between origin and destination, returning (GeoJSONLineString, road_distance_km, eta_minutes).
    """
    spine = _spine_for(orig_lat, orig_lng)
    i_start = _nearest_spine_index(orig_lat, orig_lng, spine)
    i_end = _nearest_spine_index(dest_lat, dest_lng, spine)

    coords: list[list[float]] = [[round(orig_lng, 6), round(orig_lat, 6)]]
    if i_start != i_end:
        step = 1 if i_end > i_start else -1
        for idx in range(i_start, i_end + step, step):
            w_lat, w_lng = spine[idx]
            pt = [round(w_lng, 6), round(w_lat, 6)]
            if pt != coords[-1]:
                coords.append(pt)
    else:
        # Short local hop: add smooth midpoint
        mid_lat = (orig_lat + dest_lat) / 2.0
        mid_lng = (orig_lng + dest_lng) / 2.0
        coords.append([round(mid_lng, 6), round(mid_lat, 6)])

    end_pt = [round(dest_lng, 6), round(dest_lat, 6)]
    if end_pt != coords[-1]:
        coords.append(end_pt)

    total_km = 0.0
    for a, b in zip(coords[:-1], coords[1:]):
        total_km += haversine_km(a[1], a[0], b[1], b[0])
    # Realistic road winding factor if short hop
    total_km = max(total_km, haversine_km(orig_lat, orig_lng, dest_lat, dest_lng) * 1.15)
    eta_min = max(2.0, (total_km / max(avg_speed_kmh, 20.0)) * 60.0 + 1.5)
    return GeoJSONLineString(coordinates=coords), round(total_km, 2), round(eta_min, 1)


def fetch_osrm_or_fallback_route(
    orig_lat: float,
    orig_lng: float,
    dest_lat: float,
    dest_lng: float,
    use_live_osrm: bool = True,
) -> tuple[GeoJSONLineString, float, float]:
    """
    Query OSRM driving route API with short timeout; fall back gracefully to
    NH-16 corridor geometry when offline or rate-limited.
    """
    if use_live_osrm:
        base_url = get_settings().osrm_base_url.rstrip("/")
        url = f"{base_url}/route/v1/driving/{orig_lng:.6f},{orig_lat:.6f};{dest_lng:.6f},{dest_lat:.6f}"
        try:
            resp = httpx.get(
                url,
                params={"overview": "full", "geometries": "geojson"},
                timeout=1.8,
            )
            if resp.status_code == 200:
                data = resp.json()
                routes = data.get("routes") or []
                if routes:
                    r0 = routes[0]
                    geom = r0.get("geometry", {})
                    coords = geom.get("coordinates")
                    if isinstance(coords, list) and len(coords) >= 2:
                        dist_km = round(float(r0.get("distance", 0.0)) / 1000.0, 2)
                        eta_min = round(max(2.0, float(r0.get("duration", 0.0)) / 60.0), 1)
                        return GeoJSONLineString(coordinates=coords), dist_km, eta_min
        except Exception as exc:
            logger.debug("OSRM unavailable, using NH-16 corridor fallback: %s", exc)

    return build_offline_corridor_route(orig_lat, orig_lng, dest_lat, dest_lng)


def required_capabilities_for_incident(
    severity: Severity,
    mechanism: str,
    avpu: AVPUState = AVPUState.V,
    heavy_bleeding: bool = False,
    blood_group: str = BloodGroup.UNKNOWN.value,
    pre_op_red_flags: Sequence[str] | None = None,
) -> dict[str, bool]:
    """Determine mandatory clinical capabilities from injury severity, mechanism & pre-op blood flags."""
    is_critical = severity == Severity.CRITICAL or avpu in (AVPUState.P, AVPUState.U)
    is_urgent = severity == Severity.URGENT or heavy_bleeding
    high_energy = mechanism in (
        IncidentMechanism.HIGHWAY_HIGH_SPEED.value,
        IncidentMechanism.TWO_WHEELER_COLLISION.value,
        IncidentMechanism.ROLLOVER.value,
        IncidentMechanism.PEDESTRIAN_STRIKE.value,
    )
    flags_upper = {str(f).upper() for f in (pre_op_red_flags or [])}
    blood_escalation = bool(
        str(blood_group) in RARE_BLOOD_GROUPS
        or bool(flags_upper & BLOOD_RISK_RED_FLAGS)
    )

    return {
        "require_ct": bool(is_critical or is_urgent or high_energy),
        "require_blood": bool(is_critical or heavy_bleeding or blood_escalation),
        "require_neuro": bool(is_critical and high_energy),
        "require_icu": bool(is_critical or is_urgent),
        "require_ot": bool(is_critical or blood_escalation),
        "blood_escalation": blood_escalation,
    }


def evaluate_hospital_suitability(
    hospital: Hospital,
    distance_km: float,
    eta_minutes: float,
    severity: Severity,
    mechanism: str,
    avpu: AVPUState = AVPUState.V,
    heavy_bleeding: bool = False,
    blood_group: str = BloodGroup.UNKNOWN.value,
    pre_op_red_flags: Sequence[str] | None = None,
) -> tuple[float, bool, list[str], str]:
    """
    Score a hospital in [0, 100] and determine whether sending this patient there
    constitutes a Referral Trap.
    """
    reqs = required_capabilities_for_incident(
        severity=severity,
        mechanism=mechanism,
        avpu=avpu,
        heavy_bleeding=heavy_bleeding,
        blood_group=blood_group,
        pre_op_red_flags=pre_op_red_flags,
    )
    missing: list[str] = []

    if reqs["require_ct"] and not hospital.has_ct:
        missing.append("CT Scanner")
    if reqs["require_blood"] and not hospital.has_blood_bank:
        missing.append("Blood Bank")
    if reqs["require_neuro"] and not hospital.has_neuro:
        missing.append("Neurosurgery")
    if reqs["require_icu"] and hospital.icu_beds_free <= 0:
        missing.append("ICU Beds (0 free)")
    if reqs["require_ot"] and not hospital.ot_ready:
        missing.append("Emergency OT")

    # Base clinical capability score (0..70)
    clinical = 0.0
    if hospital.trauma_level == 1:
        clinical += 26.0
    elif hospital.trauma_level == 2:
        clinical += 19.0
    elif hospital.trauma_level == 3:
        clinical += 10.0
    else:
        clinical += 2.0

    if hospital.has_ct:
        clinical += 12.0
    if hospital.has_blood_bank:
        clinical += 11.0
    if hospital.has_neuro:
        clinical += 10.0
    if hospital.ot_ready:
        clinical += 7.0
    if hospital.icu_beds_free > 0:
        clinical += min(8.0, 3.0 + hospital.icu_beds_free * 0.7)

    # Cashless / empanelment readiness bonus (0..6)
    if hospital.pm_rahat_empanelled:
        clinical += 4.0
    if hospital.gjay_empanelled:
        clinical += 2.0

    # Time penalty (up to 32 pts for long drive times)
    time_penalty = min(34.0, eta_minutes * 0.55)

    # Severe missing-capability penalty so an unequipped PHC/offline-CT hospital never wins over a Trauma Center
    blood_esc = reqs["blood_escalation"]
    missing_penalty = 0.0
    for cap in missing:
        if "Blood" in cap and blood_esc:
            missing_penalty += 38.0
        elif "OT" in cap and blood_esc:
            missing_penalty += 28.0
        elif "CT" in cap or "ICU" in cap or "Blood" in cap:
            missing_penalty += 24.0
        elif "Neuro" in cap:
            missing_penalty += 14.0
        else:
            missing_penalty += 12.0

    raw_score = clinical + 20.0 - time_penalty - missing_penalty
    suitability_score = round(max(0.0, min(100.0, raw_score)), 1)

    # Referral trap definition: peripheral PHC/CHC (trauma_level == 0)
    # OR missing CT/ICU/Blood/OT for CRITICAL/URGENT
    # OR missing Blood Bank / Trauma OT when blood_escalation is active!
    critical_gap = any(
        k in cap for cap in missing for k in ("CT", "ICU", "Blood", "OT")
    )
    blood_esc_trap = blood_esc and (not hospital.has_blood_bank or not hospital.ot_ready)
    is_referral_trap = bool(
        hospital.trauma_level == 0
        or blood_esc_trap
        or (severity in (Severity.CRITICAL, Severity.URGENT) and critical_gap)
    )

    if is_referral_trap:
        gap_str = ", ".join(missing) if missing else "No Level-1/2 Trauma Bay"
        esc_note = " [Pre-Op / Rare Blood Escalation]" if blood_esc_trap else ""
        rationale = f"REFERRAL RISK: Missing {gap_str}{esc_note} — patient would require secondary transfer."
    else:
        badge = "PM-RAHAT Cashless" if hospital.pm_rahat_empanelled else "Trauma Capable"
        rationale = (
            f"Level-{hospital.trauma_level} ready ({hospital.icu_beds_free} ICU beds free, "
            f"ETA {eta_minutes:.0f} min, {badge})."
        )

    return suitability_score, is_referral_trap, missing, rationale


def rank_hospitals_for_incident(
    db: Session,
    lat: float,
    lng: float,
    severity: Severity,
    mechanism: str,
    avpu: AVPUState = AVPUState.V,
    heavy_bleeding: bool = False,
    use_live_osrm: bool = False,
    blood_group: str = BloodGroup.UNKNOWN.value,
    pre_op_red_flags: Sequence[str] | None = None,
    exclude_hospital_ids: set[str] | None = None,
) -> tuple[list[HospitalMatchCandidate], HospitalMatchCandidate, HospitalMatchCandidate]:
    """
    Evaluate all hospitals in DB and return:
      (sorted_candidates_by_suitability, recommended_candidate, nearest_candidate)
    """
    corridor = detect_corridor(lat, lng)
    hospitals: Sequence[Hospital] = db.query(Hospital).filter(Hospital.corridor == corridor).all()
    if not hospitals:
        hospitals = db.query(Hospital).all()
    if not hospitals:
        raise ValueError("No hospitals seeded in database")

    candidates: list[HospitalMatchCandidate] = []
    nearest_cand: Optional[HospitalMatchCandidate] = None
    min_dist = float("inf")
    excluded = exclude_hospital_ids or set()

    for hosp in hospitals:
        straight_km = haversine_km(lat, lng, hosp.lat, hosp.lng)
        # Use local corridor route for fast ranking across corridor hospitals, then verify top 2 with OSRM if enabled
        _, approx_km, approx_eta = build_offline_corridor_route(lat, lng, hosp.lat, hosp.lng)
        score, is_trap, missing, rationale = evaluate_hospital_suitability(
            hospital=hosp,
            distance_km=approx_km,
            eta_minutes=approx_eta,
            severity=severity,
            mechanism=mechanism,
            avpu=avpu,
            heavy_bleeding=heavy_bleeding,
            blood_group=blood_group,
            pre_op_red_flags=pre_op_red_flags,
        )
        cand = HospitalMatchCandidate(
            hospital=hosp.to_schema(),
            distance_km=approx_km,
            eta_minutes=approx_eta,
            suitability_score=score,
            is_referral_trap=is_trap,
            missing_capabilities=missing,
            rationale=rationale,
        )
        candidates.append(cand)
        if straight_km < min_dist:
            min_dist = straight_km
            nearest_cand = cand

    assert nearest_cand is not None
    # Sort descending by suitability_score, tie-break by lower eta_minutes
    candidates.sort(key=lambda c: (-c.suitability_score, c.eta_minutes))

    # Respect excluded/declined hospitals when selecting recommended destination
    eligible = [c for c in candidates if c.hospital.id not in excluded] or candidates
    non_traps = [c for c in eligible if not c.is_referral_trap]
    recommended = non_traps[0] if non_traps else eligible[0]

    # Optionally refresh OSRM timing for recommended candidate
    if use_live_osrm:
        _, rec_km, rec_eta = fetch_osrm_or_fallback_route(
            lat, lng, recommended.hospital.lat, recommended.hospital.lng, use_live_osrm=True
        )
        recommended = recommended.model_copy(update={"distance_km": rec_km, "eta_minutes": rec_eta})

    return candidates, recommended, nearest_cand


def _incident_blood_and_flags(incident: Incident) -> tuple[str, list[str], int]:
    bg = str(getattr(incident, "blood_group", BloodGroup.UNKNOWN.value) or BloodGroup.UNKNOWN.value)
    raw_flags = getattr(incident, "pre_op_red_flags_json", None)
    if raw_flags:
        try:
            flags = [str(x) for x in json.loads(raw_flags)]
        except Exception:
            flags = []
    else:
        flags = list(getattr(incident, "pre_op_red_flags", []) or [])
    victim_count = int(getattr(incident, "victim_count", 1) or 1)
    return bg, flags, victim_count


def assign_ambulance_and_route(
    db: Session,
    incident: Incident,
    use_live_osrm: bool = False,
    rerouted: bool = False,
    exclude_hospital_ids: set[str] | None = None,
) -> DispatchAssignmentOut:
    """
    Score hospitals, select best trauma-matched facility, detect Referral Trap if nearest
    facility is inadequate, assign best available 108 ambulance, and persist route GeoJSON.
    """
    now = datetime.now(timezone.utc)
    bg, pre_op_flags, victim_count = _incident_blood_and_flags(incident)
    _, recommended, nearest = rank_hospitals_for_incident(
        db=db,
        lat=incident.lat,
        lng=incident.lng,
        severity=Severity(incident.severity),
        mechanism=incident.mechanism,
        avpu=AVPUState(incident.avpu),
        heavy_bleeding=incident.heavy_bleeding,
        use_live_osrm=use_live_osrm,
        blood_group=bg,
        pre_op_red_flags=pre_op_flags,
        exclude_hospital_ids=exclude_hospital_ids,
    )

    rec_route, rec_km, rec_eta = fetch_osrm_or_fallback_route(
        incident.lat,
        incident.lng,
        recommended.hospital.lat,
        recommended.hospital.lng,
        use_live_osrm=use_live_osrm,
    )
    near_route, _, near_eta = fetch_osrm_or_fallback_route(
        incident.lat,
        incident.lng,
        nearest.hospital.lat,
        nearest.hospital.lng,
        use_live_osrm=False,
    )

    referral_trap_avoided = (
        nearest.hospital.id != recommended.hospital.id and nearest.is_referral_trap
    )
    trap_reason: Optional[str] = None
    if referral_trap_avoided:
        missing_txt = ", ".join(nearest.missing_capabilities) or "Trauma / CT / ICU"
        trap_reason = (
            f"Bypassed nearest {nearest.hospital.name} ({near_eta:.0f} min) due to missing "
            f"{missing_txt}; routed directly to {recommended.hospital.name} ({rec_eta:.0f} min) "
            f"to prevent secondary transfer delay."
        )
    if victim_count >= 2:
        mv_note = f"MULTI-VICTIM (2nd 108 Unit Recommended) — {victim_count} victims"
        trap_reason = f"{trap_reason} | {mv_note}" if trap_reason else mv_note

    # Select ambulance: keep existing if still bound to this incident, else pick closest AVAILABLE,
    # and if all units are busy, reassign the least-progressed / nearest unit so dispatch never leaves ambulance=None.
    amb: Optional[Ambulance] = None
    reassigned_from_busy = False
    if incident.assigned_ambulance_id:
        candidate_amb = db.get(Ambulance, incident.assigned_ambulance_id)
        if candidate_amb is not None and candidate_amb.assigned_incident_id in (None, incident.id):
            amb = candidate_amb

    if amb is None:
        inc_corridor = getattr(incident, "corridor", None) or detect_corridor(incident.lat, incident.lng)
        avail = (
            db.query(Ambulance)
            .filter(
                Ambulance.status == AmbulanceStatus.AVAILABLE.value,
                Ambulance.corridor == inc_corridor,
            )
            .all()
        )
        if avail:
            avail.sort(
                key=lambda a: (
                    0 if (incident.severity == Severity.CRITICAL.value and a.vehicle_type == "ALS") else 1,
                    haversine_km(a.lat, a.lng, incident.lat, incident.lng),
                )
            )
            amb = avail[0]
        else:
            all_ambs = db.query(Ambulance).filter(Ambulance.corridor == inc_corridor).all()
            if not all_ambs:
                all_ambs = db.query(Ambulance).all()
            if all_ambs:
                all_ambs.sort(
                    key=lambda a: (
                        round(a.progress_pct, 1),
                        0 if (incident.severity == Severity.CRITICAL.value and a.vehicle_type == "ALS") else 1,
                        haversine_km(a.lat, a.lng, incident.lat, incident.lng),
                    )
                )
                amb = all_ambs[0]
                if amb.assigned_incident_id and amb.assigned_incident_id != incident.id:
                    prev_inc = db.get(Incident, amb.assigned_incident_id)
                    if prev_inc is not None and prev_inc.assigned_ambulance_id == amb.id:
                        prev_inc.assigned_ambulance_id = None
                        prev_inc.updated_at = now
                reassigned_from_busy = True

    if amb is not None:
        # Build full ambulance route: Ambulance -> Incident -> Recommended Hospital
        leg1_route, _, leg1_eta = fetch_osrm_or_fallback_route(
            amb.lat, amb.lng, incident.lat, incident.lng, use_live_osrm=False
        )
        combined_coords = list(leg1_route.coordinates)
        for pt in rec_route.coordinates[1:]:
            if pt != combined_coords[-1]:
                combined_coords.append(pt)
        amb_route = GeoJSONLineString(coordinates=combined_coords)
        amb.status = AmbulanceStatus.DISPATCHED.value
        amb.assigned_incident_id = incident.id
        amb.target_hospital_id = recommended.hospital.id
        amb.route_geojson_json = amb_route.model_dump_json()
        amb.eta_minutes = round(leg1_eta + rec_eta, 1)
        if not rerouted or reassigned_from_busy:
            amb.progress_pct = 0.0
        amb.updated_at = now
        incident.assigned_ambulance_id = amb.id

    incident.matched_hospital_id = recommended.hospital.id
    incident.matched_hospital_name = recommended.hospital.name
    incident.nearest_hospital_id = nearest.hospital.id
    incident.nearest_hospital_name = nearest.hospital.name
    incident.referral_trap_avoided = referral_trap_avoided
    incident.referral_trap_reason = trap_reason
    incident.recommended_eta_minutes = rec_eta
    incident.nearest_eta_minutes = near_eta
    incident.recommended_route_json = rec_route.model_dump_json()
    incident.nearest_route_json = near_route.model_dump_json()
    if incident.status == IncidentStatus.ACTIVE.value and amb is not None:
        incident.status = IncidentStatus.DISPATCHED.value
    incident.updated_at = now

    db.commit()
    db.refresh(incident)
    if amb is not None:
        db.refresh(amb)

    return DispatchAssignmentOut(
        incident_id=incident.id,
        ambulance=amb.to_schema() if amb is not None else None,
        matched_hospital=recommended.hospital,
        nearest_hospital=nearest.hospital,
        referral_trap_avoided=referral_trap_avoided,
        referral_trap_reason=trap_reason,
        recommended_route_geojson=rec_route,
        nearest_route_geojson=near_route,
        recommended_eta_minutes=rec_eta,
        nearest_eta_minutes=near_eta,
        rerouted=rerouted,
    )


def reroute_incidents_for_hospital(
    db: Session,
    hospital: Hospital,
) -> list[DispatchAssignmentOut]:
    """
    Live rerouting trigger when a hospital toggles off CT/Blood/Neuro/ICU/OT readiness.
    Re-evaluates all active/dispatched incidents currently routed to `hospital`.
    """
    active_statuses = [
        IncidentStatus.PENDING_CONFIRMATION.value,
        IncidentStatus.ACTIVE.value,
        IncidentStatus.DISPATCHED.value,
        IncidentStatus.EN_ROUTE_TO_HOSPITAL.value,
    ]
    affected: Sequence[Incident] = (
        db.query(Incident)
        .filter(
            Incident.matched_hospital_id == hospital.id,
            Incident.status.in_(active_statuses),
        )
        .all()
    )

    rerouted_list: list[DispatchAssignmentOut] = []
    for inc in affected:
        bg, pre_op_flags, _ = _incident_blood_and_flags(inc)
        _, recommended, _ = rank_hospitals_for_incident(
            db=db,
            lat=inc.lat,
            lng=inc.lng,
            severity=Severity(inc.severity),
            mechanism=inc.mechanism,
            avpu=AVPUState(inc.avpu),
            heavy_bleeding=inc.heavy_bleeding,
            use_live_osrm=False,
            blood_group=bg,
            pre_op_red_flags=pre_op_flags,
        )
        if recommended.hospital.id != hospital.id:
            assignment = assign_ambulance_and_route(
                db=db,
                incident=inc,
                use_live_osrm=False,
                rerouted=True,
            )
            rerouted_list.append(assignment)

    return rerouted_list


def advance_ambulance_step(
    db: Session,
    amb: Ambulance,
    explicit_lat: Optional[float] = None,
    explicit_lng: Optional[float] = None,
    advance_step_pct: float = 20.0,
) -> AmbulanceOut:
    """Advance ambulance location along its route_geojson or set explicit coordinates."""
    now = datetime.now(timezone.utc)
    if explicit_lat is not None and explicit_lng is not None:
        amb.lat = explicit_lat
        amb.lng = explicit_lng
    elif amb.route_geojson_json:
        route = GeoJSONLineString.model_validate_json(amb.route_geojson_json)
        coords = route.coordinates
        if len(coords) >= 2:
            new_pct = min(100.0, max(0.0, amb.progress_pct + advance_step_pct))
            amb.progress_pct = round(new_pct, 1)
            frac = new_pct / 100.0
            # Interpolate along polyline segments
            seg_lengths = [
                haversine_km(a[1], a[0], b[1], b[0])
                for a, b in zip(coords[:-1], coords[1:])
            ]
            total_len = sum(seg_lengths) or 1e-6
            target_dist = frac * total_len
            acc = 0.0
            for idx, seg_len in enumerate(seg_lengths):
                if acc + seg_len >= target_dist or idx == len(seg_lengths) - 1:
                    local_f = (
                        min(1.0, max(0.0, (target_dist - acc) / max(seg_len, 1e-9)))
                        if seg_len > 0
                        else 1.0
                    )
                    lng1, lat1 = coords[idx]
                    lng2, lat2 = coords[idx + 1]
                    amb.lat = round(lat1 + (lat2 - lat1) * local_f, 6)
                    amb.lng = round(lng1 + (lng2 - lng1) * local_f, 6)
                    break
                acc += seg_len

            if amb.eta_minutes is not None:
                remaining_ratio = max(0.0, 1.0 - frac)
                amb.eta_minutes = round(max(0.0, amb.eta_minutes * remaining_ratio / max(1.0 - max(0.0, (new_pct - advance_step_pct) / 100.0), 0.1)), 1)

            if new_pct >= 100.0:
                amb.status = AmbulanceStatus.ON_SCENE.value
                amb.eta_minutes = 0.0
            elif new_pct >= 50.0:
                amb.status = AmbulanceStatus.TRANSPORTING.value
            else:
                amb.status = AmbulanceStatus.EN_ROUTE.value

    amb.updated_at = now
    db.commit()
    db.refresh(amb)
    return amb.to_schema()
