from __future__ import annotations

import hashlib
import secrets
from datetime import timedelta
from typing import Any
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import RedirectResponse
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_session, get_current_user, require_csrf, require_csrf_session
from app.core.config import settings
from app.core.rate_limit import login_attempt_limiter
from app.core.security import (
    csrf_token_for_session,
    hash_password,
    hash_session_secret,
    new_session_secret,
    verify_password,
)
from app.core.time import utc_now
from app.db.models import OAuthAccount, OrganizationMembership, User, UserSession
from app.db.session import get_db
from app.schemas.auth import (
    AccountTypeUpdate,
    CsrfTokenResponse,
    LoginRequest,
    SessionResponse,
    UserCreate,
    UserRead,
)

router = APIRouter(prefix="/auth", tags=["auth"])

OAUTH_PROVIDERS = {
    "google": {
        "client_id_attr": "google_client_id",
        "client_secret_attr": "google_client_secret",
        "authorize_url": "https://accounts.google.com/o/oauth2/v2/auth",
        "token_url": "https://oauth2.googleapis.com/token",
        "scopes": "openid email profile",
    },
    "github": {
        "client_id_attr": "github_client_id",
        "client_secret_attr": "github_client_secret",
        "authorize_url": "https://github.com/login/oauth/authorize",
        "token_url": "https://github.com/login/oauth/access_token",
        "scopes": "read:user user:email",
    },
    "linkedin": {
        "client_id_attr": "linkedin_client_id",
        "client_secret_attr": "linkedin_client_secret",
        "authorize_url": "https://www.linkedin.com/oauth/v2/authorization",
        "token_url": "https://www.linkedin.com/oauth/v2/accessToken",
        "scopes": "openid profile email",
    },
}


def validate_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    allowed_origins = {
        item.strip().rstrip("/")
        for item in settings.cors_origins.split(",")
        if item.strip()
    }
    public_origin = settings.public_app_origin.strip().rstrip("/")
    if public_origin:
        allowed_origins.add(public_origin)
    if origin and origin.rstrip("/") not in allowed_origins:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Request origin is not allowed",
        )


def _provider_credentials(provider: str) -> tuple[str, str] | None:
    config = OAUTH_PROVIDERS.get(provider)
    if not config:
        return None
    client_id = getattr(settings, config["client_id_attr"], None)
    client_secret = getattr(settings, config["client_secret_attr"], None)
    if not client_id or not client_secret:
        return None
    return str(client_id), str(client_secret)


def _callback_url(provider: str) -> str:
    origin = settings.public_app_origin.strip().rstrip("/")
    return f"{origin}/api/v1/auth/oauth/{provider}/callback"


def _start_session(response: Response, user: User, db: Session) -> str:
    now = utc_now()
    db.execute(delete(UserSession).where(UserSession.expires_at <= now))
    session_secret = new_session_secret()
    db.add(UserSession(
        token_hash=hash_session_secret(session_secret),
        user_id=user.id,
        created_at=now,
        expires_at=now + timedelta(minutes=settings.session_expire_minutes),
    ))
    db.commit()
    response.set_cookie(
        key=settings.session_cookie_name,
        value=session_secret,
        max_age=settings.session_expire_minutes * 60,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite=settings.session_cookie_samesite,
        path="/",
    )
    return csrf_token_for_session(session_secret)


def _oauth_state_cookie(provider: str) -> str:
    return f"nw_oauth_state_{provider}"


def _oauth_failure(provider: str) -> RedirectResponse:
    response = RedirectResponse(
        url=f"{settings.public_app_origin.rstrip('/')}/account?oauth=failed",
        status_code=302,
    )
    response.delete_cookie(
        key=_oauth_state_cookie(provider),
        path=f"/api/v1/auth/oauth/{provider}",
        secure=settings.session_cookie_secure,
        httponly=True,
        samesite="lax",
    )
    return response


async def _fetch_oauth_identity(
    provider: str,
    code: str,
    client_id: str,
    client_secret: str,
) -> tuple[str, str, bool]:
    callback = _callback_url(provider)
    async with httpx.AsyncClient(timeout=20, trust_env=False, follow_redirects=False) as client:
        if provider == "google":
            token_response = await client.post(
                OAUTH_PROVIDERS[provider]["token_url"],
                data={
                    "code": code,
                    "client_id": client_id,
                    "client_secret": client_secret,
                    "redirect_uri": callback,
                    "grant_type": "authorization_code",
                },
                headers={"Accept": "application/json"},
            )
            token_response.raise_for_status()
            access_token = token_response.json().get("access_token")
            if not access_token:
                raise ValueError("Provider did not return an access token")
            profile_response = await client.get(
                "https://openidconnect.googleapis.com/v1/userinfo",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            profile_response.raise_for_status()
            profile = profile_response.json()
            email = profile.get("email")
            subject = profile.get("sub")
            verified = profile.get("email_verified") is True

        elif provider == "github":
            token_response = await client.post(
                OAUTH_PROVIDERS[provider]["token_url"],
                data={
                    "code": code,
                    "client_id": client_id,
                    "client_secret": client_secret,
                    "redirect_uri": callback,
                },
                headers={"Accept": "application/json"},
            )
            token_response.raise_for_status()
            access_token = token_response.json().get("access_token")
            if not access_token:
                raise ValueError("Provider did not return an access token")
            headers = {
                "Authorization": f"Bearer {access_token}",
                "Accept": "application/vnd.github+json",
                "X-GitHub-Api-Version": "2022-11-28",
            }
            profile_response = await client.get("https://api.github.com/user", headers=headers)
            profile_response.raise_for_status()
            profile = profile_response.json()
            subject = str(profile.get("id") or "")
            emails_response = await client.get("https://api.github.com/user/emails", headers=headers)
            emails_response.raise_for_status()
            email_rows = emails_response.json()
            primary = next(
                (item for item in email_rows if item.get("primary") and item.get("verified")),
                None,
            )
            if not primary:
                primary = next(
                    (item for item in email_rows if item.get("verified")),
                    None,
                )
            email = primary.get("email") if primary else None
            verified = bool(primary and primary.get("verified"))

        else:  # LinkedIn OpenID Connect
            token_response = await client.post(
                OAUTH_PROVIDERS[provider]["token_url"],
                data={
                    "grant_type": "authorization_code",
                    "code": code,
                    "client_id": client_id,
                    "client_secret": client_secret,
                    "redirect_uri": callback,
                },
                headers={"Content-Type": "application/x-www-form-urlencoded"},
            )
            token_response.raise_for_status()
            access_token = token_response.json().get("access_token")
            if not access_token:
                raise ValueError("Provider did not return an access token")
            profile_response = await client.get(
                "https://api.linkedin.com/v2/userinfo",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            profile_response.raise_for_status()
            profile = profile_response.json()
            email = profile.get("email")
            subject = profile.get("sub")
            verified = profile.get("email_verified") is True

    email = str(email or "").strip().lower()
    subject = str(subject or "").strip()
    if not email or not subject or not verified or "@" not in email:
        raise ValueError("Provider did not return a verified email address")
    return subject, email, True


def _user_for_oauth_identity(
    db: Session,
    provider: str,
    provider_user_id: str,
    email: str,
) -> tuple[User, bool]:
    identity = db.scalar(
        select(OAuthAccount).where(
            OAuthAccount.provider == provider,
            OAuthAccount.provider_user_id == provider_user_id,
        )
    )
    if identity:
        user = db.get(User, identity.user_id)
        if not user:
            raise ValueError("Linked account is no longer available")
        return user, False

    user = db.scalar(select(User).where(func.lower(User.email) == email))
    created = user is None
    if user is None:
        user = User(
            email=email,
            hashed_password=hash_password(secrets.token_urlsafe(48)),
            account_type="patient",
        )
        db.add(user)
        db.flush()

    db.add(OAuthAccount(
        user_id=user.id,
        provider=provider,
        provider_user_id=provider_user_id,
        email=email,
        created_at=utc_now(),
    ))
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        identity = db.scalar(
            select(OAuthAccount).where(
                OAuthAccount.provider == provider,
                OAuthAccount.provider_user_id == provider_user_id,
            )
        )
        if identity:
            user = db.get(User, identity.user_id)
            if user:
                return user, False
        raise
    return user, created


@router.get("/providers")
def list_oauth_providers():
    environment_names = {
        "google": ("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"),
        "github": ("GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"),
        "linkedin": ("LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"),
    }
    providers = []
    for provider, config in OAUTH_PROVIDERS.items():
        missing = []
        if not getattr(settings, config["client_id_attr"], None):
            missing.append(environment_names[provider][0])
        if not getattr(settings, config["client_secret_attr"], None):
            missing.append(environment_names[provider][1])
        providers.append({
            "id": provider,
            "label": {"google": "Google", "github": "GitHub", "linkedin": "LinkedIn"}[provider],
            "configured": not missing,
            "missing_environment_variables": missing,
            "callback_url": _callback_url(provider),
        })
    return {"providers": providers}


@router.get("/connections")
def list_oauth_connections(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    rows = db.scalars(
        select(OAuthAccount)
        .where(OAuthAccount.user_id == user.id)
        .order_by(OAuthAccount.created_at.asc(), OAuthAccount.id.asc())
    ).all()
    return {
        "connections": [
            {
                "provider": row.provider,
                "email": row.email,
                "created_at": row.created_at.isoformat() + "Z",
            }
            for row in rows
        ]
    }


@router.get("/oauth/{provider}")
def start_oauth(provider: str, request: Request):
    config = OAUTH_PROVIDERS.get(provider)
    credentials = _provider_credentials(provider)
    if not config:
        raise HTTPException(status_code=404, detail="Unknown sign-in provider")
    if not credentials:
        raise HTTPException(status_code=503, detail="This sign-in provider is not configured")

    client_id, _ = credentials
    state = secrets.token_urlsafe(32)
    params = {
        "client_id": client_id,
        "redirect_uri": _callback_url(provider),
        "response_type": "code",
        "scope": config["scopes"],
        "state": state,
    }
    if provider == "google":
        params["access_type"] = "online"
        params["prompt"] = "select_account"
    url = config["authorize_url"] + "?" + urlencode(params)
    response = RedirectResponse(url, status_code=302)
    response.set_cookie(
        key=_oauth_state_cookie(provider),
        value=state,
        max_age=600,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite="lax",
        path=f"/api/v1/auth/oauth/{provider}",
    )
    return response


@router.get("/oauth/{provider}/callback")
async def oauth_callback(
    provider: str,
    request: Request,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
    db: Session = Depends(get_db),
):
    config = OAUTH_PROVIDERS.get(provider)
    credentials = _provider_credentials(provider)
    if not config or not credentials:
        return _oauth_failure(provider)
    if error or not code or not state:
        return _oauth_failure(provider)

    cookie_state = request.cookies.get(_oauth_state_cookie(provider))
    if not cookie_state or not secrets.compare_digest(cookie_state, state):
        return _oauth_failure(provider)

    client_id, client_secret = credentials
    try:
        provider_user_id, email, _ = await _fetch_oauth_identity(
            provider, code, client_id, client_secret,
        )
        user, is_new_user = _user_for_oauth_identity(
            db, provider, provider_user_id, email,
        )
        db.commit()
        db.refresh(user)
    except (httpx.HTTPError, ValueError, KeyError, TypeError, IntegrityError):
        db.rollback()
        return _oauth_failure(provider)

    destination = (
        "/onboarding" if not user.onboarding_completed
        else "/lab" if user.account_type == "researcher"
        else "/patient"
    )
    response = RedirectResponse(
        url=f"{settings.public_app_origin.rstrip('/')}{destination}",
        status_code=302,
    )
    _start_session(response, user, db)
    response.delete_cookie(
        key=_oauth_state_cookie(provider),
        path=f"/api/v1/auth/oauth/{provider}",
        secure=settings.session_cookie_secure,
        httponly=True,
        samesite="lax",
    )
    return response


@router.post("/register", response_model=SessionResponse, status_code=201)
def register(
    payload: UserCreate,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    validate_origin(request)
    email = str(payload.email).strip().lower()
    existing = db.scalar(select(User).where(func.lower(User.email) == email))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered",
        )
    user = User(
        email=email,
        hashed_password=hash_password(payload.password),
        account_type="patient",
    )
    db.add(user)
    try:
        # Flush the user ID but do not commit yet. _start_session adds the
        # session row and commits both records together.
        db.flush()
        csrf_token = _start_session(response, user, db)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered",
        )
    except Exception:
        db.rollback()
        raise
    db.refresh(user)
    return SessionResponse(user=user, csrf_token=csrf_token)


@router.post("/login", response_model=SessionResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    validate_origin(request)
    email = str(payload.email).strip().lower()
    rate_key = hashlib.sha256(email.encode("utf-8")).hexdigest()
    retry_after = login_attempt_limiter.retry_after(
        rate_key, limit=5, window_seconds=15 * 60
    )
    if retry_after:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed sign-in attempts. Try again later.",
            headers={"Retry-After": str(retry_after)},
        )

    user = db.scalar(select(User).where(func.lower(User.email) == email))
    if not user or not verify_password(payload.password, user.hashed_password):
        login_attempt_limiter.record_failure(
            rate_key, limit=5, window_seconds=15 * 60
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    login_attempt_limiter.clear(rate_key)
    csrf_token = _start_session(response, user, db)
    return SessionResponse(user=user, csrf_token=csrf_token)


@router.get("/me", response_model=UserRead)
def me(current_user: User = Depends(get_current_user)):
    return current_user


@router.get("/csrf", response_model=CsrfTokenResponse)
def csrf_token(
    request: Request,
    _: UserSession = Depends(get_current_session),
):
    session_secret = request.cookies[settings.session_cookie_name]
    return CsrfTokenResponse(
        csrf_token=csrf_token_for_session(session_secret)
    )


@router.put("/account-type", response_model=UserRead)
def update_account_type(
    payload: AccountTypeUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    _: None = Depends(require_csrf),
):
    membership = db.scalar(
        select(OrganizationMembership.id).where(
            OrganizationMembership.user_id == user.id
        ).limit(1)
    )
    if user.onboarding_completed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Your workspace selection has already been completed.",
        )
    if membership is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Leave all lab workspaces before changing this account type",
        )
    user.account_type = payload.account_type
    user.onboarding_completed = True
    db.commit()
    db.refresh(user)
    return user


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    response: Response,
    user_session: UserSession = Depends(require_csrf_session),
    db: Session = Depends(get_db),
):
    db.delete(user_session)
    db.commit()
    response.delete_cookie(
        key=settings.session_cookie_name,
        path="/",
        secure=settings.session_cookie_secure,
        httponly=True,
        samesite=settings.session_cookie_samesite,
    )
    response.status_code = status.HTTP_204_NO_CONTENT
    return response
