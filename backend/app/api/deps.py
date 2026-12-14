import secrets

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    csrf_token_for_session,
    decode_access_token,
    hash_session_secret,
)
from app.db.models import User, UserSession
from app.db.session import get_db
from app.core.time import utc_now

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    raw_session = request.cookies.get(settings.session_cookie_name)
    if raw_session:
        user_session = db.get(UserSession, hash_session_secret(raw_session))
        if user_session is None or user_session.expires_at <= utc_now():
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired session",
            )
        user = db.get(User, user_session.user_id)
        if user is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User not found",
            )
        return user

    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authorization header",
            headers={"WWW-Authenticate": "Bearer"},
        )
    subject = decode_access_token(credentials.credentials)
    if subject is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    try:
        user_id = int(subject)
    except ValueError:
        user_id = None
    user = db.get(User, user_id) if user_id is not None else None
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
        )
    return user


def get_current_session(
    request: Request,
    db: Session = Depends(get_db),
) -> UserSession:
    raw_session = request.cookies.get(settings.session_cookie_name)
    if not raw_session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing session cookie",
        )
    user_session = db.get(UserSession, hash_session_secret(raw_session))
    if user_session is None or user_session.expires_at <= utc_now():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session",
        )
    return user_session


def require_csrf(
    request: Request,
    db: Session = Depends(get_db),
) -> None:
    raw_session = request.cookies.get(settings.session_cookie_name)
    if not raw_session:
        return
    user_session = db.get(UserSession, hash_session_secret(raw_session))
    supplied_token = request.headers.get("x-csrf-token", "")
    if user_session is None or user_session.expires_at <= utc_now():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session",
        )
    if not secrets.compare_digest(
        supplied_token,
        csrf_token_for_session(raw_session),
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Missing or invalid CSRF token",
        )


def require_csrf_session(
    request: Request,
    user_session: UserSession = Depends(get_current_session),
) -> UserSession:
    supplied_token = request.headers.get("x-csrf-token", "")
    if not secrets.compare_digest(
        supplied_token,
        csrf_token_for_session(request.cookies[settings.session_cookie_name]),
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Missing or invalid CSRF token",
        )
    return user_session

def require_completed_onboarding(user: User = Depends(get_current_user)) -> User:
    """Require the first-time workspace choice before any protected app feature."""
    if not user.onboarding_completed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Complete your Patient / Researcher workspace selection before using NEUROWEAVE tools.",
        )
    return user


def require_researcher(user: User = Depends(require_completed_onboarding)) -> User:
    """Restrict laboratory processing endpoints to the Researcher workspace."""
    if user.account_type != "researcher":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This tool requires a Lab / Researcher account.",
        )
    return user
