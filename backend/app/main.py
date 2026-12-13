from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.auth import router as auth_router
from app.api.assistant import router as assistant_router
from app.api.routes import router
from app.api.workspaces import router as workspaces_router
from app.core.config import settings
from app.core.upload_guard import UploadRequestGuard

app = FastAPI(
    title="NEUROWEAVE API",
    version="0.1.0",
    description="Research prototype API. Not for clinical diagnosis.",
)

app.add_middleware(UploadRequestGuard, max_upload_mb=settings.max_upload_mb)

origins = [x.strip().rstrip("/") for x in settings.cors_origins.split(",") if x.strip()]
if settings.public_app_origin.strip():
    origins.append(settings.public_app_origin.strip().rstrip("/"))
origins = list(dict.fromkeys(origins))
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["*"],
)

app.include_router(router, prefix="/api/v1")
app.include_router(auth_router, prefix="/api/v1")
app.include_router(assistant_router, prefix="/api/v1")
app.include_router(workspaces_router, prefix="/api/v1")


@app.get("/")
async def root():
    return {"name": "NEUROWEAVE", "version": "0.1.0", "docs": "/docs"}
