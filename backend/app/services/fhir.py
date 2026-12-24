"""HL7 FHIR R4 / ABDM MIST Pre-Arrival Trauma Handoff Bundle Builder."""

from __future__ import annotations

import html
import json
from datetime import datetime, timezone
from typing import Any, Optional

from app.db.models import Ambulance, Hospital, Incident
from app.schemas.contracts import TriageGuidanceOut


def _parse_json_list(raw: Optional[str]) -> list[str]:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        return [str(x) for x in parsed] if isinstance(parsed, list) else []
    except Exception:
        return []


def build_fhir_mist_bundle(
    *,
    incident: Incident,
    hospital: Optional[Hospital],
    ambulance: Optional[Ambulance],
    triage_guidance: TriageGuidanceOut,
) -> dict[str, Any]:
    """Build a standards-aligned HL7 FHIR R4 document Bundle for ABDM / hospital EHR ingest."""
    now_iso = datetime.now(timezone.utc).isoformat()
    edar = triage_guidance.edar_stub
    bundle_id = f"prana108-fhir-{incident.id}"
    patient_ref = f"Patient/pat-{incident.id}"
    encounter_ref = f"Encounter/enc-{incident.id}"
    location_ref = f"Location/loc-{incident.id}"
    org_id = hospital.id if hospital else "unknown-hospital"
    org_ref = f"Organization/{org_id}"

    red_flags = _parse_json_list(incident.pre_op_red_flags_json)
    blood_group = incident.blood_group or "UNKNOWN"

    severity_priority = {
        "CRITICAL": ("EM", "emergency"),
        "URGENT": ("UR", "urgent"),
        "MODERATE": ("R", "routine"),
    }.get(incident.severity, ("UR", "urgent"))

    patient_identifiers: list[dict[str, Any]] = [
        {
            "system": "https://prana108.in/fhir/incident-patient",
            "value": f"PAT-{incident.id}",
        }
    ]
    if incident.abha_id:
        patient_identifiers.append(
            {
                "system": "https://healthid.abdm.gov.in",
                "type": {
                    "coding": [
                        {
                            "system": "https://nrces.in/ndhm/fhir/r4/CodeSystem/ndhm-identifier-type-code",
                            "code": "ABHA",
                            "display": "Ayushman Bharat Health Account",
                        }
                    ]
                },
                "value": incident.abha_id,
            }
        )

    patient_resource: dict[str, Any] = {
        "resourceType": "Patient",
        "id": f"pat-{incident.id}",
        "meta": {
            "profile": [
                "https://nrces.in/ndhm/fhir/r4/StructureDefinition/Patient"
            ]
        },
        "identifier": patient_identifiers,
        "extension": [
            {
                "url": "https://prana108.in/fhir/StructureDefinition/blood-group",
                "valueString": blood_group,
            }
        ],
        "text": {
            "status": "generated",
            "div": (
                f"<div xmlns='http://www.w3.org/1999/xhtml'>"
                f"Trauma patient ({html.escape(str(incident.id), quote=True)}) · "
                f"Blood Group: {html.escape(str(blood_group), quote=True)}"
                f"{f' · ABHA: {html.escape(str(incident.abha_id), quote=True)}' if incident.abha_id else ''}"
                f"</div>"
            ),
        },
    }

    org_resource: dict[str, Any] = {
        "resourceType": "Organization",
        "id": org_id,
        "name": hospital.name if hospital else (incident.matched_hospital_name or "Matched Trauma Hospital"),
        "telecom": [{"system": "phone", "value": hospital.phone}] if hospital and hospital.phone else [],
        "address": [{"text": hospital.address}] if hospital and hospital.address else [],
        "extension": [
            {
                "url": "https://prana108.in/fhir/StructureDefinition/trauma-level",
                "valueInteger": int(hospital.trauma_level) if hospital else 0,
            }
        ],
    }

    location_resource: dict[str, Any] = {
        "resourceType": "Location",
        "id": f"loc-{incident.id}",
        "name": f"Crash Scene ({incident.corridor or 'odisha-nh16'})",
        "identifier": [
            {
                "system": "https://parivahan.gov.in/edar",
                "value": edar.edar_ref_id,
            }
        ],
        "position": {
            "latitude": round(float(incident.lat), 6),
            "longitude": round(float(incident.lng), 6),
        },
    }

    encounter_resource: dict[str, Any] = {
        "resourceType": "Encounter",
        "id": f"enc-{incident.id}",
        "status": "planned" if incident.status != "ARRIVED" else "in-progress",
        "class": {
            "system": "http://terminology.hl7.org/CodeSystem/v3-ActCode",
            "code": "EMER",
            "display": "emergency",
        },
        "priority": {
            "coding": [
                {
                    "system": "http://terminology.hl7.org/CodeSystem/v3-ActPriority",
                    "code": severity_priority[0],
                    "display": severity_priority[1],
                }
            ]
        },
        "subject": {"reference": patient_ref},
        "serviceProvider": {"reference": org_ref},
        "location": [{"location": {"reference": location_ref}}],
        "identifier": [
            {
                "system": "https://parivahan.gov.in/edar",
                "value": edar.edar_ref_id,
            }
        ],
        "period": {"start": now_iso},
    }

    observations: list[dict[str, Any]] = [
        {
            "resourceType": "Observation",
            "id": f"obs-avpu-{incident.id}",
            "status": "preliminary",
            "code": {"text": "AVPU Consciousness Scale"},
            "subject": {"reference": patient_ref},
            "encounter": {"reference": encounter_ref},
            "effectiveDateTime": now_iso,
            "valueString": incident.avpu,
        },
        {
            "resourceType": "Observation",
            "id": f"obs-airway-{incident.id}",
            "status": "preliminary",
            "code": {"text": "Airway / Breathing Status"},
            "subject": {"reference": patient_ref},
            "encounter": {"reference": encounter_ref},
            "effectiveDateTime": now_iso,
            "valueString": "CLEAR" if incident.airway_ok else "COMPROMISED",
        },
        {
            "resourceType": "Observation",
            "id": f"obs-bleeding-{incident.id}",
            "status": "preliminary",
            "code": {"text": "Heavy Active Bleeding"},
            "subject": {"reference": patient_ref},
            "encounter": {"reference": encounter_ref},
            "effectiveDateTime": now_iso,
            "valueBoolean": bool(incident.heavy_bleeding),
        },
        {
            "resourceType": "Observation",
            "id": f"obs-helmet-{incident.id}",
            "status": "preliminary",
            "code": {"text": "Helmet On / C-Spine Precaution"},
            "subject": {"reference": patient_ref},
            "encounter": {"reference": encounter_ref},
            "effectiveDateTime": now_iso,
            "valueBoolean": bool(incident.helmet_on),
        },
        {
            "resourceType": "Observation",
            "id": f"obs-crash-prob-{incident.id}",
            "status": "preliminary",
            "code": {"text": "Multi-Modal Crash Verification Confidence"},
            "subject": {"reference": patient_ref},
            "encounter": {"reference": encounter_ref},
            "effectiveDateTime": now_iso,
            "valueQuantity": {
                "value": round(float(incident.crash_probability) * 100.0, 1),
                "unit": "%",
            },
        },
    ]

    flags: list[dict[str, Any]] = []
    for idx, flag_code in enumerate(red_flags, start=1):
        flags.append(
            {
                "resourceType": "Flag",
                "id": f"flag-{incident.id}-{idx}",
                "status": "active",
                "category": [
                    {
                        "coding": [
                            {
                                "system": "http://terminology.hl7.org/CodeSystem/flag-category",
                                "code": "clinical",
                                "display": "Clinical",
                            }
                        ]
                    }
                ],
                "code": {"text": flag_code.replace("_", " ").title()},
                "subject": {"reference": patient_ref},
                "encounter": {"reference": encounter_ref},
            }
        )

    transport_entries: list[dict[str, Any]] = []
    if ambulance is not None:
        transport_entries.append(
            {
                "fullUrl": f"urn:uuid:device-{ambulance.id}",
                "resource": {
                    "resourceType": "Device",
                    "id": ambulance.id,
                    "deviceName": [
                        {
                            "name": f"{ambulance.callsign} ({ambulance.vehicle_type})",
                            "type": "user-friendly-name",
                        }
                    ],
                    "note": [
                        {
                            "text": (
                                f"Base: {ambulance.base_station} · Status: {ambulance.status} · "
                                f"Progress: {round(float(ambulance.progress_pct or 0.0))}% · "
                                f"ETA: {ambulance.eta_minutes if ambulance.eta_minutes is not None else 'TBD'} min"
                            )
                        }
                    ],
                },
            }
        )

    section_refs = [
        {"reference": f"Observation/{obs['id']}"} for obs in observations
    ] + [{"reference": f"Flag/{fl['id']}"} for fl in flags]

    composition_resource: dict[str, Any] = {
        "resourceType": "Composition",
        "id": f"comp-{incident.id}",
        "meta": {
            "profile": [
                "https://nrces.in/ndhm/fhir/r4/StructureDefinition/DischargeSummaryRecord"
            ]
        },
        "status": "preliminary",
        "type": {
            "coding": [
                {
                    "system": "http://loinc.org",
                    "code": "18842-5",
                    "display": "Emergency Trauma MIST Pre-Arrival Handoff",
                }
            ]
        },
        "subject": {"reference": patient_ref},
        "encounter": {"reference": encounter_ref},
        "date": now_iso,
        "author": [{"reference": org_ref}],
        "title": f"PRANA-108 MIST Pre-Arrival Trauma Handoff ({edar.edar_ref_id})",
        "section": [
            {
                "title": "M - Mechanism & Scene Context",
                "text": {"status": "additional", "div": f"<div xmlns='http://www.w3.org/1999/xhtml'>{html.escape(str(edar.mist_m), quote=True)}</div>"},
                "entry": [{"reference": location_ref}],
            },
            {
                "title": "I - Suspected Injuries & Pre-Op Red Flags",
                "text": {"status": "additional", "div": f"<div xmlns='http://www.w3.org/1999/xhtml'>{html.escape(str(edar.mist_i), quote=True)}</div>"},
                "entry": [{"reference": f"Flag/{fl['id']}"} for fl in flags],
            },
            {
                "title": "S - Signs & Vitals (AVPU / Airway / Bleeding)",
                "text": {"status": "additional", "div": f"<div xmlns='http://www.w3.org/1999/xhtml'>{html.escape(str(edar.mist_s), quote=True)}</div>"},
                "entry": section_refs[:5],
            },
            {
                "title": "T - Field Treatment & Scheme Pre-Auth",
                "text": {
                    "status": "additional",
                    "div": (
                        f"<div xmlns='http://www.w3.org/1999/xhtml'>{html.escape(str(edar.mist_t), quote=True)} · "
                        f"PM-RAHAT: INR {html.escape(str(triage_guidance.pm_rahat_eligible.cashless_cap_inr), quote=True)} "
                        f"({html.escape(str(edar.pre_auth_status or 'ELIGIBLE'), quote=True)}) · "
                        f"Rah-Veer Sec 134A logged.</div>"
                    ),
                },
            },
        ],
    }

    entries: list[dict[str, Any]] = [
        {"fullUrl": f"urn:uuid:composition-{incident.id}", "resource": composition_resource},
        {"fullUrl": f"urn:uuid:patient-{incident.id}", "resource": patient_resource},
        {"fullUrl": f"urn:uuid:encounter-{incident.id}", "resource": encounter_resource},
        {"fullUrl": f"urn:uuid:org-{org_id}", "resource": org_resource},
        {"fullUrl": f"urn:uuid:location-{incident.id}", "resource": location_resource},
        *[
            {"fullUrl": f"urn:uuid:{obs['id']}", "resource": obs}
            for obs in observations
        ],
        *[
            {"fullUrl": f"urn:uuid:{fl['id']}", "resource": fl}
            for fl in flags
        ],
        *transport_entries,
    ]

    return {
        "resourceType": "Bundle",
        "id": bundle_id,
        "type": "document",
        "timestamp": now_iso,
        "identifier": {
            "system": "https://prana108.in/fhir/bundle",
            "value": edar.edar_ref_id,
        },
        "entry": entries,
    }
