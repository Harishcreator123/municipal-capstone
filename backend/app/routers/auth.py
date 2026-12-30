"""Authentication & Profile endpoints: registration, login, Google OAuth, profile update, portal password."""

from __future__ import annotations

from datetime import datetime, timezone
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.utils import formataddr
import hashlib
import hmac
import logging
import secrets
import smtplib
from typing import Any, Literal
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.security import (
    AuthenticatedUser,
    RoleName,
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/auth", tags=["Auth"])

AuthProviderName = Literal["GOOGLE", "EMAIL"]

_USER_SELECT_COLS = """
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
"""


class UserProfile(BaseModel):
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


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in_minutes: int
    user: UserProfile


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=25)
    password: str = Field(..., min_length=8, max_length=72)
    municipality_id: int | None = Field(default=None, gt=0)

    @field_validator("full_name")
    @classmethod
    def strip_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("phone")
    @classmethod
    def strip_phone(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("password")
    @classmethod
    def validate_password_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must not exceed 72 UTF-8 bytes.")
        return value


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=72)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class GoogleAuthRequest(BaseModel):
    credential: str = Field(..., min_length=20)

    @field_validator("credential")
    @classmethod
    def strip_credential(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Google ID token credential is required.")
        return cleaned


class UpdateProfileRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    phone: str | None = Field(default=None, max_length=25)
    municipality_id: int | None = Field(default=None, gt=0)
    default_landmark: str | None = Field(default=None, max_length=300)

    @field_validator("full_name")
    @classmethod
    def clean_full_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned

    @field_validator("phone", "default_landmark")
    @classmethod
    def clean_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class PortalPasswordRequest(BaseModel):
    current_password: str | None = Field(default=None, max_length=72)
    new_password: str = Field(..., min_length=8, max_length=72)

    @field_validator("new_password")
    @classmethod
    def validate_new_password_bytes(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must not exceed 72 UTF-8 bytes.")
        return value


class PortalPasswordResponse(BaseModel):
    message: str
    user: UserProfile


def _row_to_user_profile(row: Any) -> UserProfile:
    data = dict(row)
    password_hash = data.pop("password_hash", None)
    google_sub = data.pop("google_sub", None)
    data["has_password"] = bool(password_hash)
    data["auth_provider"] = "GOOGLE" if google_sub else "EMAIL"
    return UserProfile(**data)


class RequestOtpRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=150)
    email: EmailStr
    phone: str | None = Field(default=None, max_length=25)
    municipality_id: int | None = Field(default=None, gt=0)

    @field_validator("full_name")
    @classmethod
    def strip_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 characters.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("phone")
    @classmethod
    def strip_phone(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class RequestOtpResponse(BaseModel):
    message: str
    email: str
    expires_in_seconds: int = 600
    delivery_mode: Literal["SMTP"] = "SMTP"


class VerifyOtpRequest(BaseModel):
    email: EmailStr
    otp: str = Field(..., min_length=6, max_length=6)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()

    @field_validator("otp")
    @classmethod
    def validate_otp(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned.isdigit() or len(cleaned) != 6:
            raise ValueError("Verification code must be exactly 6 numeric digits.")
        return cleaned


def _hash_email_otp(email: str, otp: str) -> str:
    payload = f"{email.strip().lower()}:{otp.strip()}:{settings.jwt_secret}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def _send_otp_email(to_email: str, full_name: str, otp_code: str) -> None:
    """Send a clean HTML + plain-text 6-digit verification email via SMTP STARTTLS."""
    subject = f"{otp_code} is your verification code — {settings.smtp_from_name}"
    plain_body = (
        f"Hello {full_name},\n\n"
        f"Your 6-digit verification code for {settings.smtp_from_name} is: {otp_code}\n\n"
        "This code expires in 10 minutes. If you did not request this account, you can ignore this email.\n"
    )
    html_body = f"""
    <html>
      <body style="font-family: Arial, sans-serif; background: #f8fafc; padding: 24px; color: #0f172a;">
        <div style="max-width: 480px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 28px;">
          <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #0369a1;">
            {settings.smtp_from_name}
          </div>
          <h2 style="margin: 10px 0 8px; font-size: 20px; color: #0f172a;">Verify your email address</h2>
          <p style="margin: 0 0 18px; font-size: 14px; line-height: 1.5; color: #475569;">
            Hello <strong>{full_name}</strong>, enter the 6-digit verification code below to finish creating your Citizen Portal account:
          </p>
          <div style="text-align: center; background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 12px; padding: 16px; margin-bottom: 18px;">
            <span style="font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 0.25em; color: #0c4a6e;">
              {otp_code}
            </span>
          </div>
          <p style="margin: 0; font-size: 12px; color: #64748b;">
            This code expires in <strong>10 minutes</strong>. Do not share this code with anyone.
          </p>
        </div>
      </body>
    </html>
    """

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = formataddr((settings.SMTP_FROM_NAME, settings.SMTP_USER))
    msg["To"] = to_email
    msg.attach(MIMEText(plain_body, "plain", "utf-8"))
    msg.attach(MIMEText(html_body, "html", "utf-8"))

    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
        server.ehlo()
        server.starttls()
        server.ehlo()
        server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        server.sendmail(settings.SMTP_USER, [to_email], msg.as_string())


def _build_auth_response(user_profile: UserProfile) -> AuthResponse:
    token = create_access_token(
        subject=user_profile.id,
        role=user_profile.role,
        extra_claims={
            "email": user_profile.email,
            "municipality_id": user_profile.municipality_id,
            "subdivision_id": user_profile.subdivision_id,
            "local_team_id": user_profile.local_team_id,
        },
    )
    return AuthResponse(
        access_token=token,
        token_type="bearer",
        expires_in_minutes=settings.access_token_expire_minutes,
        user=user_profile,
    )


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new citizen account with email and portal password",
)
def register_citizen(
    payload: RegisterRequest,
    db: Session = Depends(get_db),
) -> AuthResponse:
    existing = db.execute(
        text("SELECT id FROM users WHERE LOWER(email) = :email"),
        {"email": payload.email},
    ).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    if payload.municipality_id is not None:
        municipality = db.execute(
            text("SELECT id FROM municipalities WHERE id = :mid AND is_active = TRUE"),
            {"mid": payload.municipality_id},
        ).first()
        if municipality is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected municipality does not exist or is inactive.",
            )

    password_hash = hash_password(payload.password)

    try:
        row = (
            db.execute(
                text(
                    f"""
                    INSERT INTO users (
                        full_name,
                        email,
                        phone,
                        password_hash,
                        role,
                        municipality_id,
                        is_active
                    )
                    VALUES (
                        :full_name,
                        :email,
                        :phone,
                        :password_hash,
                        'CITIZEN',
                        :municipality_id,
                        TRUE
                    )
                    RETURNING {_USER_SELECT_COLS}
                    """
                ),
                {
                    "full_name": payload.full_name,
                    "email": payload.email,
                    "phone": payload.phone,
                    "password_hash": password_hash,
                    "municipality_id": payload.municipality_id,
                },
            )
            .mappings()
            .one()
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        ) from exc

    return _build_auth_response(_row_to_user_profile(row))


@router.post(
    "/register/request-otp",
    response_model=RequestOtpResponse,
    summary="Request a 1-time 6-digit Email OTP for first-time citizen registration (no password required yet)",
)
def request_registration_otp(
    payload: RequestOtpRequest,
    db: Session = Depends(get_db),
) -> RequestOtpResponse:
    existing = db.execute(
        text("SELECT id FROM users WHERE LOWER(email) = :email"),
        {"email": payload.email},
    ).first()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This email is already registered. Please sign in with your portal password or Google.",
        )

    if payload.municipality_id is not None:
        municipality = db.execute(
            text("SELECT id FROM municipalities WHERE id = :mid AND is_active = TRUE"),
            {"mid": payload.municipality_id},
        ).first()
        if municipality is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected municipality does not exist or is inactive.",
            )

    if not settings.SMTP_USER or not settings.SMTP_PASSWORD:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Email service is not configured. Please set SMTP_USER and SMTP_PASSWORD in backend/.env.",
        )

    otp_code = f"{secrets.randbelow(900000) + 100000}"
    otp_hash = _hash_email_otp(payload.email, otp_code)

    db.execute(
        text("DELETE FROM email_verification_otps WHERE LOWER(email) = :email"),
        {"email": payload.email},
    )
    db.execute(
        text(
            """
            INSERT INTO email_verification_otps (
                email,
                otp_hash,
                full_name,
                phone,
                municipality_id,
                attempts,
                expires_at,
                created_at
            )
            VALUES (
                :email,
                :otp_hash,
                :full_name,
                :phone,
                :municipality_id,
                0,
                NOW() + INTERVAL '10 minutes',
                NOW()
            )
            """
        ),
        {
            "email": payload.email,
            "otp_hash": otp_hash,
            "full_name": payload.full_name,
            "phone": payload.phone,
            "municipality_id": payload.municipality_id,
        },
    )
    db.commit()

    try:
        _send_otp_email(payload.email, payload.full_name, otp_code)
    except Exception as exc:
        logger.exception("SMTP email OTP send failed for %s", payload.email)
        db.execute(
            text("DELETE FROM email_verification_otps WHERE LOWER(email) = :email"),
            {"email": payload.email},
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to send verification email via SMTP: {exc}",
        ) from exc

    return RequestOtpResponse(
        message=f"A 6-digit verification code has been sent to {payload.email}. Check your inbox (and spam folder). It expires in 10 minutes.",
        email=payload.email,
        expires_in_seconds=600,
        delivery_mode="SMTP",
    )


@router.post(
    "/register/verify-otp",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Verify 6-digit Email OTP, create verified citizen (password_hash=NULL), and return JWT",
)
def verify_registration_otp(
    payload: VerifyOtpRequest,
    db: Session = Depends(get_db),
) -> AuthResponse:
    otp_row = (
        db.execute(
            text(
                """
                SELECT
                    id, email, otp_hash, full_name, phone,
                    municipality_id, attempts, expires_at
                FROM email_verification_otps
                WHERE LOWER(email) = :email
                ORDER BY created_at DESC, id DESC
                LIMIT 1
                """
            ),
            {"email": payload.email},
        )
        .mappings()
        .first()
    )

    if otp_row is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No pending verification code found for this email. Please request a new OTP.",
        )

    expires_at = otp_row["expires_at"]
    now_utc = datetime.now(timezone.utc)
    if expires_at is not None:
        exp_aware = expires_at if expires_at.tzinfo is not None else expires_at.replace(tzinfo=timezone.utc)
        if exp_aware < now_utc:
            db.execute(
                text("DELETE FROM email_verification_otps WHERE id = :oid"),
                {"oid": otp_row["id"]},
            )
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Verification code has expired. Please click 'Resend OTP' for a new code.",
            )

    current_attempts = int(otp_row["attempts"] or 0)
    if current_attempts >= 5:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many incorrect verification attempts (5/5). Please request a new OTP.",
        )

    expected_hash = _hash_email_otp(payload.email, payload.otp)
    if not hmac.compare_digest(expected_hash, str(otp_row["otp_hash"])):
        next_attempts = current_attempts + 1
        db.execute(
            text("UPDATE email_verification_otps SET attempts = :att WHERE id = :oid"),
            {"att": next_attempts, "oid": otp_row["id"]},
        )
        db.commit()
        if next_attempts >= 5:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many incorrect verification attempts (5/5). Please request a new OTP.",
            )
        remaining = 5 - next_attempts
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Incorrect 6-digit verification code. {remaining} attempt(s) remaining.",
        )

    # Check account does not already exist
    existing = db.execute(
        text("SELECT id FROM users WHERE LOWER(email) = :email"),
        {"email": payload.email},
    ).first()
    if existing is not None:
        db.execute(
            text("DELETE FROM email_verification_otps WHERE LOWER(email) = :email"),
            {"email": payload.email},
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This email is already registered. Please sign in with your portal password or Google.",
        )

    try:
        created_user = (
            db.execute(
                text(
                    f"""
                    INSERT INTO users (
                        full_name,
                        email,
                        phone,
                        password_hash,
                        role,
                        municipality_id,
                        is_active
                    )
                    VALUES (
                        :full_name,
                        :email,
                        :phone,
                        NULL,
                        'CITIZEN',
                        :municipality_id,
                        TRUE
                    )
                    RETURNING {_USER_SELECT_COLS}
                    """
                ),
                {
                    "full_name": otp_row["full_name"],
                    "email": payload.email,
                    "phone": otp_row["phone"],
                    "municipality_id": otp_row["municipality_id"],
                },
            )
            .mappings()
            .one()
        )
        db.execute(
            text("DELETE FROM email_verification_otps WHERE LOWER(email) = :email"),
            {"email": payload.email},
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This email is already registered. Please sign in with your portal password or Google.",
        ) from exc

    return _build_auth_response(_row_to_user_profile(created_user))


@router.post(
    "/login",
    response_model=AuthResponse,
    summary="Authenticate user with email and Municipal Portal password",
)
def login_user(
    payload: LoginRequest,
    db: Session = Depends(get_db),
) -> AuthResponse:
    row = (
        db.execute(
            text(
                f"""
                SELECT {_USER_SELECT_COLS}
                FROM users
                WHERE LOWER(email) = :email
                """
            ),
            {"email": payload.email},
        )
        .mappings()
        .first()
    )

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or portal password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not row["password_hash"]:
        if row.get("google_sub"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "This email is registered with Google Sign-In and has no portal password yet. "
                    "Click 'Continue with Google' to sign in, then set a portal password in Profile Settings."
                ),
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Your email was verified via OTP, but no portal password is set yet. "
                "Please contact support or re-verify to set a portal password."
            ),
        )

    if not verify_password(payload.password, row["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or portal password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not row["is_active"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is deactivated. Contact a system administrator.",
        )

    return _build_auth_response(_row_to_user_profile(row))


@router.post(
    "/google",
    response_model=AuthResponse,
    summary="Verify a Google ID token and sign in or auto-provision a Google-linked CITIZEN account",
)
async def google_login(
    payload: GoogleAuthRequest,
    db: Session = Depends(get_db),
) -> AuthResponse:
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            token_resp = await client.get(
                "https://oauth2.googleapis.com/tokeninfo",
                params={"id_token": payload.credential},
            )
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to verify Google token with Google OAuth service: {exc}",
        ) from exc

    if token_resp.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Google ID token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    claims = token_resp.json()
    email_verified = str(claims.get("email_verified", "")).lower() == "true"
    if not email_verified:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google account email is not verified.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if settings.google_client_id and claims.get("aud") != settings.google_client_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google token audience does not match configured GOOGLE_CLIENT_ID.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    email = str(claims.get("email", "")).strip().lower()
    google_sub = str(claims.get("sub", "")).strip() or None
    if not email or "@" not in email:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google token did not include a valid email address.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    existing = (
        db.execute(
            text(
                f"""
                SELECT {_USER_SELECT_COLS}
                FROM users
                WHERE LOWER(email) = :email
                """
            ),
            {"email": email},
        )
        .mappings()
        .first()
    )

    if existing is not None:
        if not existing["is_active"]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="User account is deactivated. Contact a system administrator.",
            )
        # Link google_sub onto existing account if not recorded yet
        if google_sub and not existing.get("google_sub"):
            updated = (
                db.execute(
                    text(
                        f"""
                        UPDATE users
                        SET google_sub = :google_sub
                        WHERE id = :user_id
                        RETURNING {_USER_SELECT_COLS}
                        """
                    ),
                    {"google_sub": google_sub, "user_id": existing["id"]},
                )
                .mappings()
                .one()
            )
            db.commit()
            return _build_auth_response(_row_to_user_profile(updated))
        return _build_auth_response(_row_to_user_profile(existing))

    raw_name = str(claims.get("name", "")).strip()
    full_name = (raw_name or email.split("@", 1)[0])[:150]

    try:
        created = (
            db.execute(
                text(
                    f"""
                    INSERT INTO users (
                        full_name,
                        email,
                        phone,
                        password_hash,
                        google_sub,
                        role,
                        municipality_id,
                        is_active
                    )
                    VALUES (
                        :full_name,
                        :email,
                        NULL,
                        NULL,
                        :google_sub,
                        'CITIZEN',
                        1,
                        TRUE
                    )
                    RETURNING {_USER_SELECT_COLS}
                    """
                ),
                {
                    "full_name": full_name,
                    "email": email,
                    "google_sub": google_sub,
                },
            )
            .mappings()
            .one()
        )
        db.commit()
        return _build_auth_response(_row_to_user_profile(created))
    except IntegrityError:
        db.rollback()
        fetched = (
            db.execute(
                text(
                    f"""
                    SELECT {_USER_SELECT_COLS}
                    FROM users
                    WHERE LOWER(email) = :email
                    """
                ),
                {"email": email},
            )
            .mappings()
            .first()
        )
        if fetched is None:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to create citizen account via Google Sign-In.",
            )
        return _build_auth_response(_row_to_user_profile(fetched))


@router.get(
    "/me",
    response_model=UserProfile,
    summary="Get the currently authenticated user's profile (including has_password & auth_provider)",
)
def read_current_user(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> UserProfile:
    return UserProfile(**current_user.model_dump())


@router.put(
    "/profile",
    response_model=UserProfile,
    summary="Update authenticated user's name, emergency callback phone, home corporation, and default landmark",
)
def update_profile(
    payload: UpdateProfileRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserProfile:
    updates = payload.model_dump(exclude_unset=True)

    next_full_name = (
        updates["full_name"]
        if "full_name" in updates and updates["full_name"] is not None
        else current_user.full_name
    )
    next_phone = updates["phone"] if "phone" in updates else current_user.phone
    next_landmark = (
        updates["default_landmark"]
        if "default_landmark" in updates
        else current_user.default_landmark
    )
    next_muni_id = (
        updates["municipality_id"]
        if "municipality_id" in updates
        else current_user.municipality_id
    )

    if next_muni_id is not None:
        muni = db.execute(
            text("SELECT id FROM municipalities WHERE id = :mid AND is_active = TRUE"),
            {"mid": next_muni_id},
        ).first()
        if muni is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected municipal corporation does not exist or is inactive.",
            )

    updated = (
        db.execute(
            text(
                f"""
                UPDATE users
                SET full_name = :full_name,
                    phone = :phone,
                    municipality_id = :municipality_id,
                    default_landmark = :default_landmark
                WHERE id = :user_id
                RETURNING {_USER_SELECT_COLS}
                """
            ),
            {
                "full_name": next_full_name,
                "phone": next_phone,
                "municipality_id": next_muni_id,
                "default_landmark": next_landmark,
                "user_id": current_user.id,
            },
        )
        .mappings()
        .one()
    )
    db.commit()
    return _row_to_user_profile(updated)


@router.post(
    "/portal-password",
    response_model=PortalPasswordResponse,
    summary="Set or reset the Municipal Portal password only (never modifies Google/Gmail credentials)",
)
def set_or_change_portal_password(
    payload: PortalPasswordRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PortalPasswordResponse:
    row = (
        db.execute(
            text("SELECT password_hash, google_sub FROM users WHERE id = :user_id"),
            {"user_id": current_user.id},
        )
        .mappings()
        .first()
    )
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User account not found.",
        )

    existing_hash = row.get("password_hash")
    has_google_link = bool(row.get("google_sub"))
    creating_first_password = not bool(existing_hash)

    # Only pure email/password accounts (password_hash set AND google_sub NULL) must verify current_password.
    # Google-authenticated users (google_sub set) or accounts with no password yet can set/reset directly.
    if not creating_first_password and not has_google_link:
        if not payload.current_password or not verify_password(
            payload.current_password, existing_hash
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current portal password is incorrect.",
            )

    new_hash = hash_password(payload.new_password)
    updated = (
        db.execute(
            text(
                f"""
                UPDATE users
                SET password_hash = :new_hash
                WHERE id = :user_id
                RETURNING {_USER_SELECT_COLS}
                """
            ),
            {"new_hash": new_hash, "user_id": current_user.id},
        )
        .mappings()
        .one()
    )
    db.commit()

    if creating_first_password:
        msg = "Portal password created! You can now sign in with your email & portal password or Continue with Google."
    elif has_google_link:
        msg = "Portal password set/reset successfully! Your Google/Gmail password was not changed."
    else:
        msg = "Portal password updated successfully."

    return PortalPasswordResponse(
        message=msg,
        user=_row_to_user_profile(updated),
    )


@router.get(
    "/demo-directory",
    summary="List prototype demo accounts for Main Office or Subdivision login picker (404 when DEMO_MODE=false)",
)
def get_demo_directory(
    portal: Literal["main_office", "subdivision"] = Query(
        ...,
        description="Target officer portal: 'main_office' or 'subdivision'.",
    ),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    if not settings.DEMO_MODE:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Prototype demo directory is disabled.",
        )

    if portal == "main_office":
        admin_row = (
            db.execute(
                text(
                    """
                    SELECT email, full_name, role
                    FROM users
                    WHERE role = 'SYSTEM_ADMIN'
                      AND is_active = TRUE
                    ORDER BY
                        CASE WHEN LOWER(email) = 'admin@municipal.gov.in' THEN 0 ELSE 1 END,
                        created_at ASC
                    LIMIT 1
                    """
                )
            )
            .mappings()
            .first()
        )
        system_admin = (
            {
                "email": admin_row["email"],
                "full_name": admin_row["full_name"],
                "role": admin_row["role"],
                "municipality_id": None,
                "municipality_code": "STATEWIDE",
                "municipality_name": "Statewide (All Tamil Nadu Corporations)",
                "district": "Tamil Nadu",
            }
            if admin_row
            else None
        )

        muni_rows = (
            db.execute(
                text(
                    """
                    SELECT DISTINCT ON (m.id)
                        u.email,
                        u.full_name,
                        u.role,
                        m.id AS municipality_id,
                        m.code AS municipality_code,
                        m.name AS municipality_name,
                        m.district
                    FROM municipalities m
                    JOIN users u
                        ON u.municipality_id = m.id
                       AND u.role = 'MAIN_OFFICE'
                       AND u.is_active = TRUE
                    WHERE m.is_active = TRUE
                    ORDER BY
                        m.id ASC,
                        CASE
                            WHEN LOWER(u.email) = 'mainoffice@municipal.gov.in' THEN 0
                            WHEN LOWER(u.email) = 'mainoffice.' || LOWER(m.code) || '@municipal.gov.in' THEN 1
                            ELSE 2
                        END ASC,
                        u.created_at ASC
                    """
                )
            )
            .mappings()
            .all()
        )

        return {
            "portal": "main_office",
            "demo_mode": True,
            "system_admin": system_admin,
            "accounts": [dict(row) for row in muni_rows],
        }

    # portal == "subdivision": return municipalities -> subdivisions -> supervisor + teams
    sub_rows = (
        db.execute(
            text(
                """
                SELECT
                    m.id AS municipality_id,
                    m.code AS municipality_code,
                    m.name AS municipality_name,
                    m.district,
                    s.id AS subdivision_id,
                    s.code AS subdivision_code,
                    s.name AS subdivision_name,
                    z.name AS zone_name,
                    d.code AS department_code,
                    d.name AS department_name
                FROM subdivisions s
                JOIN municipalities m ON m.id = s.municipality_id
                JOIN zones z ON z.id = s.zone_id
                JOIN departments d ON d.id = s.department_id
                WHERE m.is_active = TRUE
                ORDER BY m.id ASC, z.id ASC, d.id ASC, s.id ASC
                """
            )
        )
        .mappings()
        .all()
    )

    supervisor_rows = (
        db.execute(
            text(
                """
                SELECT DISTINCT ON (u.subdivision_id)
                    u.subdivision_id,
                    u.email,
                    u.full_name,
                    u.role,
                    u.municipality_id
                FROM users u
                WHERE u.role = 'SUBDIVISION'
                  AND u.is_active = TRUE
                  AND u.subdivision_id IS NOT NULL
                ORDER BY
                    u.subdivision_id ASC,
                    CASE
                        WHEN LOWER(u.email) = 'subdivision@municipal.gov.in' THEN 0
                        WHEN LOWER(u.email) LIKE 'sub.%@municipal.gov.in' THEN 1
                        ELSE 2
                    END ASC,
                    u.created_at ASC
                """
            )
        )
        .mappings()
        .all()
    )
    supervisor_by_sub: dict[int, dict[str, Any]] = {
        int(row["subdivision_id"]): dict(row) for row in supervisor_rows
    }

    team_rows = (
        db.execute(
            text(
                """
                SELECT DISTINCT ON (u.local_team_id)
                    u.local_team_id,
                    u.subdivision_id,
                    u.municipality_id,
                    u.email,
                    u.full_name,
                    u.role,
                    lt.name AS local_team_name
                FROM users u
                JOIN local_teams lt ON lt.id = u.local_team_id
                WHERE u.role = 'LOCAL_TEAM'
                  AND u.is_active = TRUE
                  AND lt.is_active = TRUE
                  AND u.subdivision_id IS NOT NULL
                  AND u.local_team_id IS NOT NULL
                ORDER BY
                    u.local_team_id ASC,
                    CASE
                        WHEN LOWER(u.email) = 'localteam@municipal.gov.in' THEN 0
                        WHEN LOWER(u.email) LIKE 'team.%@municipal.gov.in' THEN 1
                        ELSE 2
                    END ASC,
                    u.created_at ASC
                """
            )
        )
        .mappings()
        .all()
    )
    teams_by_sub: dict[int, list[dict[str, Any]]] = {}
    for row in team_rows:
        sid = int(row["subdivision_id"])
        teams_by_sub.setdefault(sid, []).append(dict(row))

    muni_map: dict[int, dict[str, Any]] = {}
    muni_order: list[int] = []
    sub_count = 0
    team_count = 0

    for row in sub_rows:
        mid = int(row["municipality_id"])
        sid = int(row["subdivision_id"])
        sup = supervisor_by_sub.get(sid)
        teams = teams_by_sub.get(sid, [])
        if sup is None and not teams:
            continue

        if mid not in muni_map:
            muni_order.append(mid)
            muni_map[mid] = {
                "municipality_id": mid,
                "municipality_code": row["municipality_code"],
                "municipality_name": row["municipality_name"],
                "district": row["district"],
                "subdivisions": [],
            }

        sub_entry = {
            "subdivision_id": sid,
            "subdivision_code": row["subdivision_code"],
            "subdivision_name": row["subdivision_name"],
            "zone_name": row["zone_name"],
            "department_code": row["department_code"],
            "department_name": row["department_name"],
            "supervisor": (
                {
                    "email": sup["email"],
                    "full_name": sup["full_name"],
                    "role": sup["role"],
                    "municipality_id": mid,
                    "municipality_code": row["municipality_code"],
                    "municipality_name": row["municipality_name"],
                    "subdivision_id": sid,
                    "subdivision_name": row["subdivision_name"],
                    "local_team_id": None,
                    "local_team_name": None,
                }
                if sup
                else None
            ),
            "teams": [
                {
                    "email": t["email"],
                    "full_name": t["full_name"],
                    "role": t["role"],
                    "municipality_id": mid,
                    "municipality_code": row["municipality_code"],
                    "municipality_name": row["municipality_name"],
                    "subdivision_id": sid,
                    "subdivision_name": row["subdivision_name"],
                    "local_team_id": int(t["local_team_id"]),
                    "local_team_name": t["local_team_name"],
                }
                for t in teams
            ],
        }
        muni_map[mid]["subdivisions"].append(sub_entry)
        if sup:
            sub_count += 1
        team_count += len(teams)

    return {
        "portal": "subdivision",
        "demo_mode": True,
        "municipality_count": len(muni_order),
        "subdivision_count": sub_count,
        "team_count": team_count,
        "municipalities": [muni_map[mid] for mid in muni_order],
    }
