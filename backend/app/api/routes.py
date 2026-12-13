import hashlib
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_csrf
from app.core.config import settings
from app.db.models import FileAsset, User
from app.db.session import get_db
from app.services.eeg import analyze_eeg_csv
from app.services.eeg_edf import analyze_eeg_edf
from app.services.mri import inspect_mri_file
from app.services.blood import extract_blood_report_pdf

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
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    _: None = Depends(require_csrf),
):
    if not settings.enable_uploads:
        raise HTTPException(
            status_code=403,
            detail="Uploads are disabled. Set ENABLE_UPLOADS=true for local testing only.",
        )

    original_name = (file.filename or "upload").replace("\\", "/").split("/")[-1]

    if not original_name or len(original_name) > 255:
        raise HTTPException(status_code=400, detail="Invalid filename")

    suffix = Path(original_name).suffix.lower()

    if suffix not in ALLOWED:
        raise HTTPException(status_code=415, detail="File type is not allowed")

    max_bytes = settings.max_upload_mb * 1024 * 1024
    root = Path(settings.private_upload_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)

    file_id = uuid4().hex
    target = root / f"{file_id}{suffix}"
    temporary_target = root / f".{file_id}.upload"

    size_bytes = 0
    sha256 = hashlib.sha256()
    temporary_created = False
    stored = False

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

                sha256.update(chunk)
                await run_in_threadpool(output.write, chunk)

        if not size_bytes:
            raise HTTPException(status_code=400, detail="Empty file")

        temporary_target.replace(target)
        stored = True

        asset = FileAsset(
            user_id=user.id,
            original_name=original_name,
            stored_path=str(target),
            mime_type=(file.content_type or "application/octet-stream")[:100],
            size_bytes=size_bytes,
            sha256=sha256.hexdigest(),
        )

        db.add(asset)
        db.commit()
        db.refresh(asset)

        return {
            "id": file_id,
            "asset_id": asset.id,
            "original_name": original_name,
            "size_bytes": size_bytes,
            "sha256": asset.sha256,
            "status": "staged",
        }

    except Exception:
        db.rollback()

        if stored:
            target.unlink(missing_ok=True)

        raise

    finally:
        if temporary_created:
            temporary_target.unlink(missing_ok=True)


@router.post("/eeg/analyze", tags=["eeg"])
async def analyze_eeg_csv_file(
    file: UploadFile = File(...),
    sample_rate_hz: float | None = Form(default=None, ge=2.0, le=4096.0),
    user: User = Depends(get_current_user),
    _: None = Depends(require_csrf),
):
    """Analyze CSV or EDF/EDF+ data temporarily; source files are not persisted."""
    if not settings.enable_uploads:
        raise HTTPException(
            status_code=403,
            detail="EEG CSV analysis is disabled. Set ENABLE_UPLOADS=true for controlled research testing.",
        )

    original_name = (file.filename or "").replace("\\", "/").split("/")[-1]
    if not original_name or len(original_name) > 255:
        raise HTTPException(status_code=400, detail="Invalid filename")
    suffix = Path(original_name).suffix.lower()
    if suffix not in {".csv", ".edf"}:
        raise HTTPException(status_code=415, detail="EEG analysis accepts CSV and EDF/EDF+ files only")
    if suffix == ".csv" and sample_rate_hz is None:
        raise HTTPException(status_code=422, detail="sample_rate_hz is required for CSV files")

    max_bytes = settings.max_upload_mb * 1024 * 1024
    try:
        content = await file.read(max_bytes + 1)
        if not content:
            raise HTTPException(status_code=400, detail="Empty EEG file")
        if len(content) > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"File exceeds {settings.max_upload_mb} MB limit",
            )
        try:
            if suffix == ".csv":
                analysis = await run_in_threadpool(
                    analyze_eeg_csv, content, sample_rate_hz
                )
                analysis["source_format"] = "CSV"
            else:
                analysis = await run_in_threadpool(analyze_eeg_edf, content)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        return {
            "filename": original_name,
            "analysis": analysis,
            "storage": "not_persisted",
        }
    finally:
        await file.close()


@router.post("/mri/inspect", tags=["mri"])
async def inspect_mri_upload(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    _: None = Depends(require_csrf),
):
    """Inspect one NIfTI/DICOM MRI input and return metadata plus a central slice preview."""
    if not settings.enable_uploads:
        raise HTTPException(
            status_code=403,
            detail="MRI inspection is disabled. Enable uploads only in a controlled research environment.",
        )

    original_name = (file.filename or "").replace("\\", "/").split("/")[-1]
    if not original_name or len(original_name) > 255:
        raise HTTPException(status_code=400, detail="Invalid filename")

    lower_name = original_name.lower()
    supported = (
        lower_name.endswith(".nii")
        or lower_name.endswith(".nii.gz")
        or lower_name.endswith(".dcm")
        or lower_name.endswith(".zip")
    )
    if not supported:
        raise HTTPException(
            status_code=415,
            detail="MRI inspection accepts NIfTI (.nii/.nii.gz), DICOM (.dcm) or DICOM ZIP (.zip)",
        )

    max_bytes = settings.max_upload_mb * 1024 * 1024
    try:
        content = await file.read(max_bytes + 1)
        if not content:
            raise HTTPException(status_code=400, detail="Empty MRI file")
        if len(content) > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"File exceeds {settings.max_upload_mb} MB limit",
            )
        try:
            result = await run_in_threadpool(inspect_mri_file, original_name, content)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        return {
            "filename": original_name,
            "inspection": result,
            "storage": "not_persisted",
        }
    finally:
        await file.close()


@router.post("/blood/extract", tags=["blood"])
async def extract_blood_report(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    _: None = Depends(require_csrf),
):
    """Extract explicitly reported lab rows from a text-based PDF without OCR or persistence."""
    if not settings.enable_uploads:
        raise HTTPException(
            status_code=403,
            detail="Blood report extraction is disabled. Enable uploads only in a controlled research environment.",
        )

    original_name = (file.filename or "").replace("\\", "/").split("/")[-1]
    if not original_name or len(original_name) > 255:
        raise HTTPException(status_code=400, detail="Invalid filename")
    if Path(original_name).suffix.lower() != ".pdf":
        raise HTTPException(status_code=415, detail="Blood report extraction currently accepts PDF files only")

    max_bytes = settings.max_upload_mb * 1024 * 1024
    try:
        content = await file.read(max_bytes + 1)
        if not content:
            raise HTTPException(status_code=400, detail="Empty PDF file")
        if len(content) > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"File exceeds {settings.max_upload_mb} MB limit",
            )
        try:
            result = await run_in_threadpool(extract_blood_report_pdf, content)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        return {
            "filename": original_name,
            "extraction": result,
            "storage": "not_persisted",
        }
    finally:
        await file.close()
