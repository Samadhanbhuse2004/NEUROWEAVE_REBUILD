from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile

from app.api.deps import get_current_user

from app.core.config import settings

router = APIRouter()

ALLOWED = {".pdf", ".png", ".jpg", ".jpeg", ".csv", ".edf", ".nii", ".gz", ".dcm"}


@router.get("/health")
async def health():
    return {
        "status": "ok",
        "service": "neuroweave-api",
        "environment": settings.app_env,
        "uploads_enabled": settings.enable_uploads,
    }


@router.post("/uploads", status_code=202)
async def upload_private_file(
    file: UploadFile = File(...), _user=Depends(get_current_user)
):
    if not settings.enable_uploads:
        raise HTTPException(
            status_code=403,
            detail="Uploads are disabled. Set ENABLE_UPLOADS=true for local testing only.",
        )

    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in ALLOWED:
        raise HTTPException(status_code=415, detail="File type is not allowed")

    max_bytes = settings.max_upload_mb * 1024 * 1024
    content = await file.read(max_bytes + 1)
    if len(content) > max_bytes:
        raise HTTPException(status_code=413, detail=f"File exceeds {settings.max_upload_mb} MB limit")
    if not content:
        raise HTTPException(status_code=400, detail="Empty file")

    root = Path(settings.private_upload_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)
    file_id = uuid4().hex
    target = root / f"{file_id}{suffix}"
    target.write_bytes(content)

    return {
        "id": file_id,
        "original_name": file.filename,
        "size_bytes": len(content),
        "status": "staged",
    }




