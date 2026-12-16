"""Password hashing (bcrypt), JWT token management, and FastAPI RBAC dependencies."""

from __future__ import annotations

from collections.abc import Callable
from datetime import datetime, timedelta, timezone
from typing import Any, Literal
from uuid import UUID

import bcrypt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db

RoleName = Literal["CITIZEN", "MAIN_OFFICE", "SUBDIVISION", "LOCAL_TEAM", "SYSTEM_ADMIN"]
VALID_ROLES: frozenset[str] = frozenset(
    {"CITIZEN", "MAIN_OFFICE", "SUBDIVISION", "LOCAL_TEAM", "SYSTEM_ADMIN"}
)

bearer_scheme = HTTPBearer(auto_error=False)


AuthProviderName = Literal["GOOGLE", "EMAIL"]


class AuthenticatedUser(BaseModel):
    """Normalized authenticated user record returned by auth dependencies."""

    id: UUID
    full_name: str
    email: str
    phone: str | None = None
    default_landmark: str | None = None
    role: RoleName
    municipality_id: int | None = None
    subdivision_id: int | None = None
    local_team_id: int | None = None
    has_password: bool = True
    auth_provider: AuthProviderName = "EMAIL"
    is_active: bool
    created_at: datetime


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using bcrypt ($2b$) compatible with seed_data.sql."""
    password_bytes = plain_password.encode("utf-8")
    if len(password_bytes) > 72:
        raise ValueError("Password must not exceed 72 UTF-8 bytes.")
    hashed = bcrypt.hashpw(password_bytes, bcrypt.gensalt(rounds=12))
    return hashed.decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored bcrypt ($2b$/$2a$/$2y$) hash."""
    if not plain_password or not password_hash:
        return False
    password_bytes = plain_password.encode("utf-8")
    if len(password_bytes) > 72:
        return False
    try:
        return bcrypt.checkpw(password_bytes, password_hash.encode("utf-8"))
    except ValueError:
        return False


def create_access_token(
    subject: str | UUID,
    role: str,
    extra_claims: dict[str, Any] | None = None,
    expires_delta: timedelta | None = None,
) -> str:
    """Create a signed JWT access token."""
    now = datetime.now(timezone.utc)
    expire = now + (
        expires_delta
        if expires_delta is not None
        else timedelta(minutes=settings.access_token_expire_minutes)
    )
    payload: dict[str, Any] = {
        "sub": str(subject),
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }
    if extra_claims:
        for key, value in extra_claims.items():
            if key not in {"sub", "role", "iat", "exp"}:
                payload[key] = value
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode and validate a signed JWT token."""
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
        )
    except JWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    subject = payload.get("sub")
    role = payload.get("role")
    if not subject or role not in VALID_ROLES:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token is missing required claims.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return payload


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> AuthenticatedUser:
    """FastAPI dependency that authenticates the Bearer JWT and loads the active user."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Bearer authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_access_token(credentials.credentials)
    try:
        user_uuid = UUID(str(payload["sub"]))
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed subject identifier in token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    row = (
        db.execute(
            text(
                """
                SELECT
                    id,
                    full_name,
                    email,
                    phone,
                    default_landmark,
                    password_hash,
                    google_sub,
                    role,
                    municipality_id,
                    subdivision_id,
                    local_team_id,
                    is_active,
                    created_at
                FROM users
                WHERE id = :user_id
                """
            ),
            {"user_id": user_uuid},
        )
        .mappings()
        .first()
    )

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authenticated user no longer exists.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not row["is_active"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive.",
        )

    data = dict(row)
    password_hash = data.pop("password_hash", None)
    google_sub = data.pop("google_sub", None)
    data["has_password"] = bool(password_hash)
    data["auth_provider"] = "GOOGLE" if google_sub else "EMAIL"
    return AuthenticatedUser(**data)


def require_roles(*allowed_roles: str) -> Callable[..., AuthenticatedUser]:
    """Return a FastAPI dependency enforcing that the caller holds one of allowed_roles."""
    invalid = set(allowed_roles) - VALID_ROLES
    if invalid:
        raise ValueError(f"Unsupported role(s) in require_roles: {sorted(invalid)}")
    if not allowed_roles:
        raise ValueError("require_roles requires at least one allowed role.")

    allowed_set = frozenset(allowed_roles)

    def _role_checker(
        current_user: AuthenticatedUser = Depends(get_current_user),
    ) -> AuthenticatedUser:
        if current_user.role not in allowed_set:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Role '{current_user.role}' is not authorized for this resource. "
                    f"Required role(s): {', '.join(sorted(allowed_set))}."
                ),
            )
        return current_user

    return _role_checker
