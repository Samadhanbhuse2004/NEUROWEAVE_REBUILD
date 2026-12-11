from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool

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
    root = Path(settings.private_upload_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)
    file_id = uuid4().hex
    target = root / f"{file_id}{suffix}"
    temporary_target = root / f".{file_id}.upload"
    size_bytes = 0
    temporary_created = False
    complete = False
    try:
        with temporary_target.open("xb") as output:
            temporary_created = True
            while chunk := await file.read(64 * 1024):
                size_bytes += len(chunk)
                if size_bytes > max_bytes:
                    raise HTTPException(
                        status_code=413,
                        detail=f"File exceeds {settings.max_upload_mb} MB limit",
                    )
                await run_in_threadpool(output.write, chunk)

        if not size_bytes:
            raise HTTPException(status_code=400, detail="Empty file")

        temporary_target.replace(target)
        complete = True
    finally:
        if temporary_created and not complete:
            temporary_target.unlink(missing_ok=True)

    return {
        "id": file_id,
        "original_name": file.filename,
        "size_bytes": size_bytes,
        "status": "staged",
    }




