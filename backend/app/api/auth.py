from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_session, get_current_user, require_csrf, require_csrf_session
from app.core.config import settings
from app.core.security import (
    csrf_token_for_session,
    hash_password,
    hash_session_secret,
    new_session_secret,
    verify_password,
)
from app.core.time import utc_now
from app.db.models import OrganizationMembership, User, UserSession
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


@router.post("/register", response_model=UserRead, status_code=201)
def register(
    payload: UserCreate,
    request: Request,
    db: Session = Depends(get_db),
):
    validate_origin(request)
    email = str(payload.email).strip().lower()
    existing = db.scalar(
        select(User).where(func.lower(User.email) == email)
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered",
        )
    user = User(
        email=email,
        hashed_password=hash_password(payload.password),
        account_type=payload.account_type,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered",
        )
    db.refresh(user)
    return user


@router.post("/login", response_model=SessionResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    validate_origin(request)
    email = str(payload.email).strip().lower()
    user = db.scalar(select(User).where(func.lower(User.email) == email))
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    now = utc_now()
    db.execute(delete(UserSession).where(UserSession.expires_at <= now))
    session_secret = new_session_secret()
    user_session = UserSession(
        token_hash=hash_session_secret(session_secret),
        user_id=user.id,
        created_at=now,
        expires_at=now + timedelta(minutes=settings.session_expire_minutes),
    )
    db.add(user_session)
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
    return SessionResponse(
        user=user,
        csrf_token=csrf_token_for_session(session_secret),
    )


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
    if membership is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Leave all lab workspaces before changing this account type",
        )
    user.account_type = payload.account_type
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
