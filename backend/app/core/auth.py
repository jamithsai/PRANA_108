"""Zero-dependency PBKDF2-SHA256 password hashing & HMAC-SHA256 signed tokens for RBAC."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import os
import time
from dataclasses import dataclass
from typing import Callable, Optional

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.database import get_db
from app.db.models import User

logger = logging.getLogger(__name__)

VALID_ROLES = ("ambulance_108", "hospital_er", "admin")
SELF_REGISTER_ROLES = ("ambulance_108", "hospital_er")
PBKDF2_ITERATIONS = 600_000


@dataclass(frozen=True)
class AuthUser:
    id: str
    email: str
    full_name: str
    role: str
    hospital_id: Optional[str] = None
    unit_id: Optional[str] = None


def hash_password(password: str) -> str:
    """Hash a password with a random 16-byte salt using PBKDF2-HMAC-SHA256."""
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Constant-time verification against stored PBKDF2 hash."""
    try:
        scheme, iters_s, salt_hex, hash_hex = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iters = int(iters_s)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
    except (ValueError, TypeError):
        return False
    computed = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iters)
    return hmac.compare_digest(computed, expected)


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    padding = "=" * (-len(encoded) % 4)
    return base64.urlsafe_b64decode(encoded + padding)


def _signing_key() -> bytes:
    settings = get_settings()
    settings.validate_production_safety()
    return settings.auth_secret.encode("utf-8")


def create_access_token(user: AuthUser) -> tuple[str, int]:
    """Create a compact HMAC-SHA256 signed JWT-compatible token."""
    settings = get_settings()
    now = int(time.time())
    ttl_sec = max(60, settings.auth_token_ttl_minutes * 60)
    exp = now + ttl_sec

    header = _b64url_encode(
        json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode("utf-8")
    )
    payload_dict = {
        "iss": "prana-108",
        "sub": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "hospital_id": user.hospital_id,
        "unit_id": user.unit_id,
        "iat": now,
        "exp": exp,
    }
    payload = _b64url_encode(
        json.dumps(payload_dict, separators=(",", ":")).encode("utf-8")
    )
    signing_input = f"{header}.{payload}".encode("ascii")
    sig = _b64url_encode(hmac.new(_signing_key(), signing_input, hashlib.sha256).digest())
    return f"{header}.{payload}.{sig}", exp


def decode_access_token(token: str) -> AuthUser:
    """Verify header, signature, and expiry, returning the authenticated user claim."""
    parts = token.split(".")
    if len(parts) != 3:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token format.",
        )
    header_b64, payload_b64, sig_b64 = parts
    try:
        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        sig_ascii = sig_b64.encode("ascii")
    except UnicodeEncodeError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token encoding.",
        ) from exc

    expected_sig = _b64url_encode(
        hmac.new(_signing_key(), signing_input, hashlib.sha256).digest()
    ).encode("ascii")
    if not hmac.compare_digest(sig_ascii, expected_sig):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token signature.",
        )

    try:
        header = json.loads(_b64url_decode(header_b64).decode("utf-8"))
        if not isinstance(header, dict) or header.get("alg") != "HS256" or header.get("typ") != "JWT":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Unsupported authentication token header.",
            )
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        if not isinstance(payload, dict):
            raise ValueError("Token payload must be an object")
        exp = int(payload["exp"])
        sub = str(payload["sub"]).strip()
        if not sub:
            raise ValueError("Missing sub claim")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Corrupted authentication token payload.",
        ) from exc

    if time.time() >= exp:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has expired. Please sign in again.",
        )

    role = payload.get("role", "")
    if role not in VALID_ROLES:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid role claim in authentication token.",
        )

    return AuthUser(
        id=sub,
        email=str(payload.get("email", "")),
        full_name=str(payload.get("full_name", "")),
        role=role,
        hospital_id=payload.get("hospital_id"),
        unit_id=payload.get("unit_id"),
    )


def _extract_bearer(authorization: Optional[str]) -> Optional[str]:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    return parts[1].strip() or None


def _resolve_active_user(token: str, db: Session) -> AuthUser:
    claim = decode_access_token(token)
    row = db.get(User, claim.id)
    if row is None or not row.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account no longer exists or is inactive.",
        )
    return AuthUser(
        id=row.id,
        email=row.email,
        full_name=row.full_name,
        role=row.role,
        hospital_id=row.hospital_id,
        unit_id=row.unit_id,
    )


def get_optional_user(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> Optional[AuthUser]:
    token = _extract_bearer(authorization)
    if not token:
        return None
    try:
        return _resolve_active_user(token, db)
    except HTTPException:
        return None


def get_current_user(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> AuthUser:
    token = _extract_bearer(authorization)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Sign in with an authorized account.",
        )
    return _resolve_active_user(token, db)


def require_roles(*allowed_roles: str) -> Callable[..., AuthUser]:
    def _dep(user: AuthUser = Depends(get_current_user)) -> AuthUser:
        if user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Access denied for role '{user.role}'. "
                    f"Required role: {', '.join(allowed_roles)}."
                ),
            )
        return user

    return _dep
