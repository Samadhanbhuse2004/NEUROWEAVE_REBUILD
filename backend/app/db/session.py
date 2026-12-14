from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.config import settings

_engine_options = {
    "echo": False,
    "future": True,
    "pool_pre_ping": True,
}

# Render runs the API as a long-lived service. Validate connections before
# borrowing them and recycle idle PostgreSQL connections before infrastructure
# proxies expire them. Keep SQLite/dev use on SQLAlchemy's normal pool defaults.
if settings.database_url.startswith("postgresql"):
    _engine_options.update(
        pool_size=settings.db_pool_size,
        max_overflow=settings.db_max_overflow,
        pool_timeout=settings.db_pool_timeout_seconds,
        pool_recycle=1800,
    )

engine = create_engine(settings.database_url, **_engine_options)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
