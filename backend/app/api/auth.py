"""Role-Based Authentication Router (Login, Scoped Register, Session Profile)."""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.auth import (
    SELF_REGISTER_ROLES,
    AuthUser,
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from app.core.config import get_settings
from app.db.database import get_db
from app.db.models import Ambulance, Hospital, User

router = APIRouter(prefix="/api/auth", tags=["auth"])


class UserOut(BaseModel):
    id: str
    email: str
    full_name: str
    role: Literal["ambulance_108", "hospital_er", "admin"]
    hospital_id: Optional[str] = None
    unit_id: Optional[str] = None
    is_active: bool = True


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=160)
    password: str = Field(..., min_length=1, max_length=128)


class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=160)
    password: str = Field(..., min_length=8, max_length=128)
    full_name: str = Field(..., min_length=2, max_length=120)
    role: Literal["ambulance_108", "hospital_er"]
    hospital_id: Optional[str] = None
    unit_id: Optional[str] = None
    invite_code: Optional[str] = Field(default=None, max_length=128)


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_at: int
    user: UserOut


class ConfigOut(BaseModel):
    demo_accounts_enabled: bool
    environment: str


def _to_user_out(row: User) -> UserOut:
    return UserOut(
        id=row.id,
        email=row.email,
        full_name=row.full_name,
        role=row.role,  # type: ignore[arg-type]
        hospital_id=row.hospital_id,
        unit_id=row.unit_id,
        is_active=row.is_active,
    )


@router.post("/login", response_model=AuthTokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    email_norm = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email_norm).first()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated.",
        )

    auth_user = AuthUser(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        hospital_id=user.hospital_id,
        unit_id=user.unit_id,
    )
    token, exp = create_access_token(auth_user)
    return AuthTokenResponse(access_token=token, expires_at=exp, user=_to_user_out(user))


@router.post("/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    """Register a new 108 ambulance responder or hospital ER staff account (never admin)."""
    if payload.role not in SELF_REGISTER_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Self-registration is restricted to ambulance_108 or hospital_er roles.",
        )

    email_norm = payload.email.strip().lower()
    if "@" not in email_norm or "." not in email_norm.split("@", 1)[-1]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please provide a valid email address.",
        )

    existing = db.query(User).filter(User.email == email_norm).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    hospital_id: Optional[str] = None
    unit_id: Optional[str] = None
    if payload.role == "hospital_er":
        if not payload.hospital_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="hospital_id is required for hospital_er accounts.",
            )
        if db.get(Hospital, payload.hospital_id) is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Hospital '{payload.hospital_id}' not found.",
            )
        hospital_id = payload.hospital_id
    elif payload.role == "ambulance_108" and payload.unit_id:
        if db.get(Ambulance, payload.unit_id) is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Ambulance unit '{payload.unit_id}' not found.",
            )
        unit_id = payload.unit_id

    settings = get_settings()
    is_prod = settings.environment.strip().lower() == "production"
    invite_ok = bool(
        settings.staff_invite_code
        and payload.invite_code
        and secrets.compare_digest(
            payload.invite_code.strip().encode("utf-8"),
            settings.staff_invite_code.encode("utf-8"),
        )
    )
    if (is_prod or settings.staff_invite_code) and not invite_ok:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="A valid organization invite code is required to register a staff account.",
        )

    user = User(
        id=f"usr-{uuid.uuid4().hex[:10]}",
        email=email_norm,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        role=payload.role,
        hospital_id=hospital_id,
        unit_id=unit_id,
        is_active=True,
        created_at=datetime.now(timezone.utc),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    auth_user = AuthUser(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        hospital_id=user.hospital_id,
        unit_id=user.unit_id,
    )
    token, exp = create_access_token(auth_user)
    return AuthTokenResponse(access_token=token, expires_at=exp, user=_to_user_out(user))


@router.get("/config", response_model=ConfigOut)
def get_auth_config() -> ConfigOut:
    """Expose safe runtime auth flags (never credentials)."""
    settings = get_settings()
    return ConfigOut(
        demo_accounts_enabled=settings.enable_demo_accounts,
        environment=settings.environment,
    )


@router.get("/me", response_model=UserOut)
def get_me(user: AuthUser = Depends(get_current_user), db: Session = Depends(get_db)) -> UserOut:
    row = db.get(User, user.id)
    if row is None or not row.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account no longer exists or is inactive.",
        )
    return _to_user_out(row)
