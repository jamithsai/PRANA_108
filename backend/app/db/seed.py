"""Geospatial seed data for NH-16 Khordha-Bhubaneswar-Cuttack Odisha facilities & 108 ambulances."""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

import httpx
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.models import Ambulance, Hospital, MedicalProfile, User
from app.schemas.contracts import AmbulanceStatus, BloodGroup, FacilityType

logger = logging.getLogger(__name__)
OVERPASS_CACHE_FILE = Path(__file__).resolve().parent / "nh16_overpass_cache.json"

SEED_HOSPITALS: List[Dict[str, Any]] = [
    {
        "id": "hosp-aiims-bbsr",
        "name": "AIIMS Bhubaneswar (Level-1 Trauma Center)",
        "facility_type": FacilityType.LEVEL_1_TRAUMA.value,
        "corridor_zone": "Bhubaneswar South / NH-16 Patrapada",
        "address": "Sijua, Patrapada, NH-16, Bhubaneswar, Odisha 751019",
        "phone": "+91-674-2476789",
        "lat": 20.2314,
        "lng": 85.7756,
        "trauma_level": 1,
        "has_ct": True,
        "has_blood_bank": True,
        "has_neuro": True,
        "icu_beds_free": 8,
        "ot_ready": True,
        "pm_rahat_empanelled": True,
        "gjay_empanelled": True,
    },
    {
        "id": "hosp-scb-cuttack",
        "name": "SCB Medical College & Hospital, Cuttack",
        "facility_type": FacilityType.LEVEL_1_TRAUMA.value,
        "corridor_zone": "Cuttack / NH-16 North",
        "address": "Mangalabag, Cuttack, Odisha 753007",
        "phone": "+91-671-2414355",
        "lat": 20.4716,
        "lng": 85.8878,
        "trauma_level": 1,
        "has_ct": True,
        "has_blood_bank": True,
        "has_neuro": True,
        "icu_beds_free": 12,
        "ot_ready": True,
        "pm_rahat_empanelled": True,
        "gjay_empanelled": True,
    },
    {
        "id": "hosp-apollo-bbsr",
        "name": "Apollo Hospitals Bhubaneswar",
        "facility_type": FacilityType.TERTIARY_HOSPITAL.value,
        "corridor_zone": "Bhubaneswar Central / Gajapati Nagar",
        "address": "Plot 251, Sainik School Rd, Unit 15, Bhubaneswar, Odisha 751005",
        "phone": "+91-674-6661016",
        "lat": 20.3056,
        "lng": 85.8318,
        "trauma_level": 2,
        "has_ct": True,
        "has_blood_bank": True,
        "has_neuro": True,
        "icu_beds_free": 5,
        "ot_ready": True,
        "pm_rahat_empanelled": True,
        "gjay_empanelled": True,
    },
    {
        "id": "hosp-kalinga-bbsr",
        "name": "Kalinga Hospital, Chandrasekharpur",
        "facility_type": FacilityType.TERTIARY_HOSPITAL.value,
        "corridor_zone": "Bhubaneswar North / Chandrasekharpur",
        "address": "Jayadev Vihar - Nandankanan Rd, Bhubaneswar, Odisha 751023",
        "phone": "+91-674-6665200",
        "lat": 20.3204,
        "lng": 85.8189,
        "trauma_level": 2,
        "has_ct": True,
        "has_blood_bank": True,
        "has_neuro": True,
        "icu_beds_free": 4,
        "ot_ready": True,
        "pm_rahat_empanelled": True,
        "gjay_empanelled": True,
    },
    {
        "id": "hosp-capital-bbsr",
        "name": "Capital Hospital, Unit-6 Bhubaneswar",
        "facility_type": FacilityType.DISTRICT_HOSPITAL.value,
        "corridor_zone": "Bhubaneswar Core / Unit-6",
        "address": "Unit-6, Ganga Nagar, Bhubaneswar, Odisha 751001",
        "phone": "+91-674-2391983",
        "lat": 20.2587,
        "lng": 85.8257,
        "trauma_level": 2,
        "has_ct": True,
        "has_blood_bank": True,
        "has_neuro": False,
        "icu_beds_free": 3,
        "ot_ready": True,
        "pm_rahat_empanelled": True,
        "gjay_empanelled": True,
    },
    {
        "id": "hosp-dhh-khordha",
        "name": "District Headquarters Hospital (DHH), Khordha",
        "facility_type": FacilityType.DISTRICT_HOSPITAL.value,
        "corridor_zone": "Khordha Town / NH-16 West",
        "address": "Near NH-16, Khordha, Odisha 752055",
        "phone": "+91-6755-220108",
        "lat": 20.1818,
        "lng": 85.6193,
        "trauma_level": 3,
        "has_ct": False,
        "has_blood_bank": True,
        "has_neuro": False,
        "icu_beds_free": 2,
        "ot_ready": False,
        "pm_rahat_empanelled": True,
        "gjay_empanelled": True,
    },
    {
        "id": "hosp-phc-janla",
        "name": "PHC Janla / Tomando (NH-16 Highway)",
        "facility_type": FacilityType.PHC.value,
        "corridor_zone": "NH-16 Janla-Tomando Stretch",
        "address": "Janla Chowk, NH-16, Khordha District, Odisha 752054",
        "phone": "+91-674-2460108",
        "lat": 20.2035,
        "lng": 85.7290,
        "trauma_level": 0,
        "has_ct": False,
        "has_blood_bank": False,
        "has_neuro": False,
        "icu_beds_free": 0,
        "ot_ready": False,
        "pm_rahat_empanelled": False,
        "gjay_empanelled": False,
    },
    {
        "id": "hosp-chc-jatni",
        "name": "CHC Jatni (Pitapalli-Jatni NH-16)",
        "facility_type": FacilityType.CHC.value,
        "corridor_zone": "NH-16 Pitapalli-Jatni",
        "address": "Jatni Station Rd near Pitapalli NH-16, Khordha, Odisha 752050",
        "phone": "+91-674-2490108",
        "lat": 20.1758,
        "lng": 85.7062,
        "trauma_level": 0,
        "has_ct": False,
        "has_blood_bank": False,
        "has_neuro": False,
        "icu_beds_free": 0,
        "ot_ready": False,
        "pm_rahat_empanelled": False,
        "gjay_empanelled": True,
    },
    {
        "id": "hosp-chc-tangi",
        "name": "CHC Tangi (NH-16 South Corridor)",
        "facility_type": FacilityType.CHC.value,
        "corridor_zone": "NH-16 Tangi-Nirakarpur",
        "address": "Tangi, NH-16, Khordha District, Odisha 752023",
        "phone": "+91-6756-254108",
        "lat": 20.0238,
        "lng": 85.4012,
        "trauma_level": 0,
        "has_ct": False,
        "has_blood_bank": False,
        "has_neuro": False,
        "icu_beds_free": 0,
        "ot_ready": False,
        "pm_rahat_empanelled": False,
        "gjay_empanelled": True,
    },
    {
        "id": "hosp-phc-pahala",
        "name": "PHC Pahala / Phulnakhara (NH-16)",
        "facility_type": FacilityType.PHC.value,
        "corridor_zone": "NH-16 Bhubaneswar-Cuttack Midpoint",
        "address": "Pahala, NH-16, Bhubaneswar-Cuttack Highway, Odisha 752101",
        "phone": "+91-674-2463108",
        "lat": 20.3635,
        "lng": 85.8752,
        "trauma_level": 0,
        "has_ct": False,
        "has_blood_bank": False,
        "has_neuro": False,
        "icu_beds_free": 0,
        "ot_ready": False,
        "pm_rahat_empanelled": False,
        "gjay_empanelled": False,
    },
    # ---------------- Hyderabad NH-65 / NH-44 / ORR Corridor ----------------
    {
        "id": "hosp-nims-hyd",
        "corridor": "hyderabad-nh65",
        "name": "NIMS (Nizam's Institute), Punjagutta",
        "facility_type": FacilityType.LEVEL_1_TRAUMA.value,
        "corridor_zone": "Hyderabad Core / Punjagutta NH-65",
        "address": "Punjagutta, Hyderabad, Telangana 500082",
        "phone": "+91-40-23489000",
        "lat": 17.4221,
        "lng": 78.4521,
        "trauma_level": 1,
        "has_ct": True,
        "has_blood_bank": True,
        "has_neuro": True,
        "icu_beds_free": 10,
        "ot_ready": True,
        "pm_rahat_empanelled": True,
        "gjay_empanelled": False,
    },
    {
        "id": "hosp-gandhi-hyd",
        "corridor": "hyderabad-nh65",
        "name": "Gandhi Hospital (Level-1 Trauma), Secunderabad",
        "facility_type": FacilityType.LEVEL_1_TRAUMA.value,
        "corridor_zone": "Secunderabad / NH-44 North",
        "address": "Musheerabad, Secunderabad, Telangana 500003",
        "phone": "+91-40-27505566",
        "lat": 17.4244,
        "lng": 78.5042,
        "trauma_level": 1,
        "has_ct": True,
        "has_blood_bank": True,
        "has_neuro": True,
        "icu_beds_free": 14,
        "ot_ready": True,
        "pm_rahat_empanelled": True,
        "gjay_empanelled": False,
    },
    {
        "id": "hosp-apollo-hyd",
        "corridor": "hyderabad-nh65",
        "name": "Apollo Hospitals, Jubilee Hills",
        "facility_type": FacilityType.TERTIARY_HOSPITAL.value,
        "corridor_zone": "Hyderabad West / Jubilee Hills",
        "address": "Road No. 72, Film Nagar, Jubilee Hills, Hyderabad 500033",
        "phone": "+91-40-23607777",
        "lat": 17.4156,
        "lng": 78.4126,
        "trauma_level": 2,
        "has_ct": True,
        "has_blood_bank": True,
        "has_neuro": True,
        "icu_beds_free": 7,
        "ot_ready": True,
        "pm_rahat_empanelled": True,
        "gjay_empanelled": False,
    },
    {
        "id": "hosp-yashoda-hyd",
        "corridor": "hyderabad-nh65",
        "name": "Yashoda Hospitals, Somajiguda",
        "facility_type": FacilityType.TERTIARY_HOSPITAL.value,
        "corridor_zone": "Hyderabad Central / Somajiguda",
        "address": "Raj Bhavan Rd, Somajiguda, Hyderabad 500082",
        "phone": "+91-40-45674567",
        "lat": 17.4265,
        "lng": 78.4581,
        "trauma_level": 2,
        "has_ct": True,
        "has_blood_bank": True,
        "has_neuro": True,
        "icu_beds_free": 6,
        "ot_ready": True,
        "pm_rahat_empanelled": True,
        "gjay_empanelled": False,
    },
    {
        "id": "hosp-kims-hyd",
        "corridor": "hyderabad-nh65",
        "name": "KIMS Hospital, Secunderabad",
        "facility_type": FacilityType.TERTIARY_HOSPITAL.value,
        "corridor_zone": "Secunderabad / Begumpet",
        "address": "1-8-31/1, Minister Rd, Secunderabad 500003",
        "phone": "+91-40-44885000",
        "lat": 17.4368,
        "lng": 78.4847,
        "trauma_level": 2,
        "has_ct": True,
        "has_blood_bank": True,
        "has_neuro": True,
        "icu_beds_free": 5,
        "ot_ready": True,
        "pm_rahat_empanelled": True,
        "gjay_empanelled": False,
    },
    {
        "id": "hosp-aig-hyd",
        "corridor": "hyderabad-nh65",
        "name": "AIG Hospitals, Gachibowli (ORR)",
        "facility_type": FacilityType.TERTIARY_HOSPITAL.value,
        "corridor_zone": "ORR West / Gachibowli",
        "address": "Mindspace Rd, Gachibowli, Hyderabad 500032",
        "phone": "+91-40-42444222",
        "lat": 17.4436,
        "lng": 78.3662,
        "trauma_level": 2,
        "has_ct": True,
        "has_blood_bank": True,
        "has_neuro": True,
        "icu_beds_free": 8,
        "ot_ready": True,
        "pm_rahat_empanelled": True,
        "gjay_empanelled": False,
    },
    {
        "id": "hosp-phc-hayathnagar",
        "corridor": "hyderabad-nh65",
        "name": "PHC Hayathnagar (NH-65 East Highway)",
        "facility_type": FacilityType.PHC.value,
        "corridor_zone": "NH-65 Hayathnagar-Pedda Amberpet",
        "address": "Hayathnagar, NH-65, Rangareddy, Telangana 501505",
        "phone": "+91-40-24200108",
        "lat": 17.3282,
        "lng": 78.6041,
        "trauma_level": 0,
        "has_ct": False,
        "has_blood_bank": False,
        "has_neuro": False,
        "icu_beds_free": 0,
        "ot_ready": False,
        "pm_rahat_empanelled": False,
        "gjay_empanelled": False,
    },
    {
        "id": "hosp-chc-ghatkesar",
        "corridor": "hyderabad-nh65",
        "name": "CHC Ghatkesar (ORR East Exit)",
        "facility_type": FacilityType.CHC.value,
        "corridor_zone": "ORR East / Warangal Highway",
        "address": "Ghatkesar, Medchal-Malkajgiri, Telangana 501301",
        "phone": "+91-40-24201108",
        "lat": 17.4496,
        "lng": 78.6815,
        "trauma_level": 0,
        "has_ct": False,
        "has_blood_bank": False,
        "has_neuro": False,
        "icu_beds_free": 0,
        "ot_ready": False,
        "pm_rahat_empanelled": False,
        "gjay_empanelled": False,
    },
    {
        "id": "hosp-phc-patancheru",
        "corridor": "hyderabad-nh65",
        "name": "PHC Patancheru (NH-65 West Highway)",
        "facility_type": FacilityType.PHC.value,
        "corridor_zone": "NH-65 Patancheru-Isnapur",
        "address": "Patancheru, NH-65, Sangareddy, Telangana 502319",
        "phone": "+91-8455-242108",
        "lat": 17.5287,
        "lng": 78.2666,
        "trauma_level": 0,
        "has_ct": False,
        "has_blood_bank": False,
        "has_neuro": False,
        "icu_beds_free": 0,
        "ot_ready": False,
        "pm_rahat_empanelled": False,
        "gjay_empanelled": False,
    },
    {
        "id": "hosp-chc-shamshabad",
        "corridor": "hyderabad-nh65",
        "name": "CHC Shamshabad (NH-44 Airport South)",
        "facility_type": FacilityType.CHC.value,
        "corridor_zone": "NH-44 Shamshabad-ORR South",
        "address": "Shamshabad, NH-44, Rangareddy, Telangana 501218",
        "phone": "+91-40-24002108",
        "lat": 17.2584,
        "lng": 78.3964,
        "trauma_level": 0,
        "has_ct": False,
        "has_blood_bank": False,
        "has_neuro": False,
        "icu_beds_free": 0,
        "ot_ready": False,
        "pm_rahat_empanelled": False,
        "gjay_empanelled": False,
    },
]

SEED_AMBULANCES: List[Dict[str, Any]] = [
    {
        "id": "amb-108-bbsr-01",
        "callsign": "OD-108-BBSR-01",
        "vehicle_type": "ALS",
        "base_station": "AIIMS Patrapada NH-16 Bay",
        "lat": 20.2330,
        "lng": 85.7710,
        "status": AmbulanceStatus.AVAILABLE.value,
    },
    {
        "id": "amb-108-khd-02",
        "callsign": "OD-108-KHD-02",
        "vehicle_type": "ALS",
        "base_station": "Pitapalli-Khordha NH-16 Junction",
        "lat": 20.1895,
        "lng": 85.6720,
        "status": AmbulanceStatus.AVAILABLE.value,
    },
    {
        "id": "amb-108-bbsr-03",
        "callsign": "OD-108-BBSR-03",
        "vehicle_type": "BLS",
        "base_station": "Rasulgarh-Jayadev Vihar NH-16",
        "lat": 20.2965,
        "lng": 85.8455,
        "status": AmbulanceStatus.AVAILABLE.value,
    },
    {
        "id": "amb-108-ctc-04",
        "callsign": "OD-108-CTC-04",
        "vehicle_type": "ALS",
        "base_station": "Phulnakhara-Cuttack NH-16 Toll",
        "lat": 20.3890,
        "lng": 85.8810,
        "status": AmbulanceStatus.AVAILABLE.value,
    },
    # ---------------- Hyderabad Telangana 108 Units ----------------
    {
        "id": "amb-ts108-hyd-01",
        "corridor": "hyderabad-nh65",
        "callsign": "TS-108-HYD-01",
        "vehicle_type": "ALS",
        "base_station": "LB Nagar NH-65 Bay",
        "lat": 17.3457,
        "lng": 78.5522,
        "status": AmbulanceStatus.AVAILABLE.value,
    },
    {
        "id": "amb-ts108-hyd-02",
        "corridor": "hyderabad-nh65",
        "callsign": "TS-108-HYD-02",
        "vehicle_type": "ALS",
        "base_station": "Patancheru NH-65 Junction",
        "lat": 17.5150,
        "lng": 78.2950,
        "status": AmbulanceStatus.AVAILABLE.value,
    },
    {
        "id": "amb-ts108-hyd-03",
        "corridor": "hyderabad-nh65",
        "callsign": "TS-108-HYD-03",
        "vehicle_type": "ALS",
        "base_station": "Gachibowli ORR Exit-1",
        "lat": 17.4399,
        "lng": 78.3489,
        "status": AmbulanceStatus.AVAILABLE.value,
    },
    {
        "id": "amb-ts108-hyd-04",
        "corridor": "hyderabad-nh65",
        "callsign": "TS-108-HYD-04",
        "vehicle_type": "BLS",
        "base_station": "Shamshabad NH-44 Airport Plaza",
        "lat": 17.2740,
        "lng": 78.4010,
        "status": AmbulanceStatus.AVAILABLE.value,
    },
]


SEED_PROFILES: List[Dict[str, Any]] = [
    {
        "id": "prof-demo-nh16",
        "full_name": "Subham Mohanty",
        "age": 29,
        "phone": "+91-9437010801",
        "blood_group": BloodGroup.O_NEG.value,
        "abha_id": "91-4821-7734-1092",
        "surgical_red_flags_json": json.dumps(["ON_BLOOD_THINNERS", "DRUG_ALLERGY"]),
        "allergies": "Penicillin anaphylaxis",
        "medications": "Clopidogrel 75mg daily",
        "medical_notes": "Rider along NH-16 Khordha-Bhubaneswar daily commute",
        "contacts_json": json.dumps(
            [
                {"name": "Ananya Mohanty", "relation": "Spouse", "phone": "+91-9437010802"},
                {"name": "Ramesh Mohanty", "relation": "Father", "phone": "+91-9437010803"},
            ]
        ),
        "auto_alert_contacts": True,
    }
]


SEED_USERS: List[Dict[str, Any]] = [
    {
        "id": "usr-amb-bbsr-01",
        "email": "dispatch@prana108.in",
        "password": "Prana108!Amb",
        "full_name": "OD-108-BBSR-01 Crew",
        "role": "ambulance_108",
        "hospital_id": None,
        "unit_id": "amb-108-bbsr-01",
    },
    {
        "id": "usr-er-aiims",
        "email": "er.aiims@prana108.in",
        "password": "Prana108!Aiims",
        "full_name": "AIIMS BBSR Trauma ER",
        "role": "hospital_er",
        "hospital_id": "hosp-aiims-bbsr",
        "unit_id": None,
    },
    {
        "id": "usr-er-scb",
        "email": "er.scb@prana108.in",
        "password": "Prana108!Scb",
        "full_name": "SCB Cuttack Trauma ER",
        "role": "hospital_er",
        "hospital_id": "hosp-scb-cuttack",
        "unit_id": None,
    },
    {
        "id": "usr-admin-net",
        "email": "admin@prana108.in",
        "password": "Prana108!Admin",
        "full_name": "NH-16 / NH-65 Network Coordinator",
        "role": "admin",
        "hospital_id": None,
        "unit_id": None,
    },
    {
        "id": "usr-amb-hyd-01",
        "email": "dispatch.hyd@prana108.in",
        "password": "Prana108!HydAmb",
        "full_name": "TS-108-HYD-01 Crew",
        "role": "ambulance_108",
        "hospital_id": None,
        "unit_id": "amb-ts108-hyd-01",
    },
    {
        "id": "usr-er-nims",
        "email": "er.nims@prana108.in",
        "password": "Prana108!Nims",
        "full_name": "NIMS Punjagutta Trauma ER",
        "role": "hospital_er",
        "hospital_id": "hosp-nims-hyd",
        "unit_id": None,
    },
    {
        "id": "usr-er-yashoda",
        "email": "er.yashoda@prana108.in",
        "password": "Prana108!Yashoda",
        "full_name": "Yashoda Somajiguda Trauma ER",
        "role": "hospital_er",
        "hospital_id": "hosp-yashoda-hyd",
        "unit_id": None,
    },
]


def seed_database(db: Session, force: bool = False) -> Dict[str, int]:
    """Idempotently seed NH-16 Odisha hospitals, 108 ambulances, Medical ID, and RBAC accounts."""
    now = datetime.now(timezone.utc)
    hospitals_added = 0
    ambulances_added = 0
    profiles_added = 0
    users_added = 0

    for item in SEED_HOSPITALS:
        existing = db.get(Hospital, item["id"])
        if existing is None:
            db.add(Hospital(**item, updated_at=now))
            hospitals_added += 1
        elif force:
            for k, v in item.items():
                setattr(existing, k, v)
            existing.updated_at = now

    for item in SEED_AMBULANCES:
        existing_amb = db.get(Ambulance, item["id"])
        if existing_amb is None:
            db.add(Ambulance(**item, updated_at=now))
            ambulances_added += 1
        elif force:
            for k, v in item.items():
                setattr(existing_amb, k, v)
            existing_amb.assigned_incident_id = None
            existing_amb.target_hospital_id = None
            existing_amb.route_geojson_json = None
            existing_amb.eta_minutes = None
            existing_amb.progress_pct = 0.0
            existing_amb.updated_at = now

    if get_settings().enable_demo_accounts:
        from app.core.auth import hash_password

        for item in SEED_PROFILES:
            existing_prof = db.get(MedicalProfile, item["id"])
            if existing_prof is None:
                db.add(MedicalProfile(**item, created_at=now, updated_at=now))
                profiles_added += 1
            elif force:
                for k, v in item.items():
                    setattr(existing_prof, k, v)
                existing_prof.updated_at = now

        for item in SEED_USERS:
            existing_user = db.query(User).filter(User.email == item["email"]).first()
            if existing_user is None:
                db.add(
                    User(
                        id=item["id"],
                        email=item["email"],
                        password_hash=hash_password(item["password"]),
                        full_name=item["full_name"],
                        role=item["role"],
                        hospital_id=item["hospital_id"],
                        unit_id=item["unit_id"],
                        is_active=True,
                        created_at=now,
                    )
                )
                users_added += 1

    db.commit()
    return {
        "hospitals_added": hospitals_added,
        "ambulances_added": ambulances_added,
        "profiles_added": profiles_added,
        "users_added": users_added,
        "total_hospitals": db.query(Hospital).count(),
        "total_ambulances": db.query(Ambulance).count(),
        "total_profiles": db.query(MedicalProfile).count(),
        "total_users": db.query(User).count(),
    }


def fetch_overpass_nh16_facilities(
    use_live: bool = False, timeout_seconds: float = 5.0
) -> Dict[str, Any]:
    """Fetch NH-16 corridor hospitals/clinics from OpenStreetMap Overpass API with cached local fallback."""
    if use_live:
        query = (
            "[out:json][timeout:10];"
            '('
            'node["amenity"~"hospital|clinic"](20.00,85.38,20.52,85.94);'
            'way["amenity"~"hospital|clinic"](20.00,85.38,20.52,85.94);'
            ");out center 40;"
        )
        try:
            resp = httpx.post(
                get_settings().overpass_url,
                data={"data": query},
                timeout=timeout_seconds,
            )
            resp.raise_for_status()
            elements = resp.json().get("elements", [])
            parsed = []
            for el in elements:
                tags = el.get("tags", {})
                name = tags.get("name")
                if not name:
                    continue
                center = el.get("center") or {}
                lat = el.get("lat") or center.get("lat")
                lng = el.get("lon") or center.get("lon")
                if lat is None or lng is None:
                    continue
                parsed.append(
                    {
                        "osm_id": f"{el.get('type', 'node')}/{el.get('id')}",
                        "name": name,
                        "amenity": tags.get("amenity", "hospital"),
                        "lat": float(lat),
                        "lng": float(lng),
                    }
                )
            if parsed:
                return {
                    "source": "OpenStreetMap Overpass Live API",
                    "bbox": [20.00, 85.38, 20.52, 85.94],
                    "facilities": parsed,
                }
        except Exception as exc:
            logger.warning("Overpass live fetch failed, using cached fallback: %s", exc)

    if OVERPASS_CACHE_FILE.exists():
        return json.loads(OVERPASS_CACHE_FILE.read_text(encoding="utf-8"))

    return {
        "source": "Inline Fallback",
        "bbox": [20.00, 85.38, 20.52, 85.94],
        "facilities": [
            {
                "osm_id": h["id"],
                "name": h["name"],
                "amenity": "hospital" if h["trauma_level"] > 0 else "clinic",
                "lat": h["lat"],
                "lng": h["lng"],
            }
            for h in SEED_HOSPITALS
        ],
    }
