"""Initial PRANA-108 schema + optional PostGIS geography GIST indexes.

Revision ID: 0001_initial_schema
Revises: None
Create Date: 2026-12-24
"""

from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()

    op.create_table(
        "hospitals",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("corridor", sa.String(32), nullable=False, server_default="odisha-nh16"),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("facility_type", sa.String(40), nullable=False),
        sa.Column("corridor_zone", sa.String(80), nullable=False),
        sa.Column("address", sa.String(255), nullable=False),
        sa.Column("phone", sa.String(40), nullable=False, server_default="108"),
        sa.Column("lat", sa.Float(), nullable=False),
        sa.Column("lng", sa.Float(), nullable=False),
        sa.Column("trauma_level", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("has_ct", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("has_blood_bank", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("has_neuro", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("icu_beds_free", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("ot_ready", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("pm_rahat_empanelled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("gjay_empanelled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_hospitals_corridor", "hospitals", ["corridor"])

    op.create_table(
        "medical_profiles",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("full_name", sa.String(120), nullable=False),
        sa.Column("age", sa.Integer(), nullable=True),
        sa.Column("phone", sa.String(32), nullable=True),
        sa.Column("blood_group", sa.String(16), nullable=False, server_default="UNKNOWN"),
        sa.Column("abha_id", sa.String(32), nullable=True),
        sa.Column("surgical_red_flags_json", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("allergies", sa.String(300), nullable=False, server_default=""),
        sa.Column("medications", sa.String(300), nullable=False, server_default=""),
        sa.Column("medical_notes", sa.String(500), nullable=False, server_default=""),
        sa.Column("contacts_json", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("auto_alert_contacts", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "ambulances",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("corridor", sa.String(32), nullable=False, server_default="odisha-nh16"),
        sa.Column("callsign", sa.String(64), nullable=False, unique=True),
        sa.Column("vehicle_type", sa.String(16), nullable=False, server_default="ALS"),
        sa.Column("base_station", sa.String(120), nullable=False),
        sa.Column("lat", sa.Float(), nullable=False),
        sa.Column("lng", sa.Float(), nullable=False),
        sa.Column("status", sa.String(32), nullable=False, server_default="AVAILABLE"),
        sa.Column("assigned_incident_id", sa.String(64), nullable=True),
        sa.Column("target_hospital_id", sa.String(64), nullable=True),
        sa.Column("route_geojson_json", sa.Text(), nullable=True),
        sa.Column("eta_minutes", sa.Float(), nullable=True),
        sa.Column("progress_pct", sa.Float(), nullable=False, server_default="0"),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_ambulances_corridor", "ambulances", ["corridor"])

    op.create_table(
        "incidents",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("corridor", sa.String(32), nullable=False, server_default="odisha-nh16"),
        sa.Column("tracking_token", sa.String(64), nullable=True, unique=True),
        sa.Column("lat", sa.Float(), nullable=False),
        sa.Column("lng", sa.Float(), nullable=False),
        sa.Column("severity", sa.String(20), nullable=False, server_default="CRITICAL"),
        sa.Column("mechanism", sa.String(60), nullable=False),
        sa.Column("status", sa.String(40), nullable=False, server_default="ACTIVE"),
        sa.Column("triage_state", sa.String(120), nullable=False, server_default="INITIAL"),
        sa.Column("matched_hospital_id", sa.String(64), sa.ForeignKey("hospitals.id", ondelete="SET NULL"), nullable=True),
        sa.Column("nearest_hospital_id", sa.String(64), sa.ForeignKey("hospitals.id", ondelete="SET NULL"), nullable=True),
        sa.Column("referral_trap_avoided", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("offline_packet_b64", sa.String(200), nullable=False),
        sa.Column("crash_probability", sa.Float(), nullable=False, server_default="0"),
        sa.Column("imu_score", sa.Float(), nullable=False, server_default="0"),
        sa.Column("audio_score", sa.Float(), nullable=False, server_default="0"),
        sa.Column("pothole_rejected", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("failure_flags_json", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("assigned_ambulance_id", sa.String(64), nullable=True),
        sa.Column("matched_hospital_name", sa.String(200), nullable=True),
        sa.Column("nearest_hospital_name", sa.String(200), nullable=True),
        sa.Column("recommended_eta_minutes", sa.Float(), nullable=True),
        sa.Column("nearest_eta_minutes", sa.Float(), nullable=True),
        sa.Column("referral_trap_reason", sa.Text(), nullable=True),
        sa.Column("recommended_route_json", sa.Text(), nullable=True),
        sa.Column("nearest_route_json", sa.Text(), nullable=True),
        sa.Column("avpu", sa.String(4), nullable=False, server_default="V"),
        sa.Column("airway_ok", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("heavy_bleeding", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("helmet_on", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("lang", sa.String(8), nullable=False, server_default="en"),
        sa.Column("victim_count", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("vehicle_type", sa.String(40), nullable=False, server_default="TWO_WHEELER"),
        sa.Column("blood_group", sa.String(16), nullable=False, server_default="UNKNOWN"),
        sa.Column("pre_op_red_flags_json", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("abha_id", sa.String(32), nullable=True),
        sa.Column("medical_summary", sa.Text(), nullable=True),
        sa.Column("contact_alerts_json", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("cancel_deadline_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_incidents_corridor", "incidents", ["corridor"])
    op.create_index("ix_incidents_tracking_token", "incidents", ["tracking_token"])

    op.create_table(
        "users",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("email", sa.String(160), nullable=False, unique=True),
        sa.Column("password_hash", sa.String(256), nullable=False),
        sa.Column("full_name", sa.String(120), nullable=False),
        sa.Column("role", sa.String(32), nullable=False),
        sa.Column("hospital_id", sa.String(64), sa.ForeignKey("hospitals.id", ondelete="SET NULL"), nullable=True),
        sa.Column("unit_id", sa.String(64), sa.ForeignKey("ambulances.id", ondelete="SET NULL"), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_users_email", "users", ["email"])

    if bind.dialect.name == "postgresql":
        op.execute("CREATE EXTENSION IF NOT EXISTS postgis")
        for table in ("hospitals", "ambulances", "incidents"):
            op.execute(
                f"CREATE INDEX IF NOT EXISTS ix_{table}_geog "
                f"ON {table} USING GIST ("
                f"(ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography))"
            )


def downgrade() -> None:
    op.drop_table("users")
    op.drop_table("incidents")
    op.drop_table("ambulances")
    op.drop_table("medical_profiles")
    op.drop_table("hospitals")
