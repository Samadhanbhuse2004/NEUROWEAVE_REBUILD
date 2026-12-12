from datetime import datetime, timezone


def utc_now() -> datetime:
    """Return a naive UTC datetime for SQLAlchemy DateTime columns."""
    return datetime.now(timezone.utc).replace(tzinfo=None)
