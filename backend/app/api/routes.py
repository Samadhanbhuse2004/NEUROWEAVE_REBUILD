import hashlib
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_csrf, require_researcher
from app.core.config import settings
from app.db.models import Analysis, FileAsset, User
from app.db.session import get_db
from app.services.eeg import analyze_eeg_csv
from app.services.eeg_edf import analyze_eeg_edf
from app.services.eeg_brainvision import analyze_eeg_brainvision_zip
from app.services.eeg_mne import analyze_eeg_mne_file
from app.services.eeg_mat import analyze_eeg_mat
from app.services.mri import inspect_mri_file
from app.services.blood import extract_blood_report_pdf
from app.services.research_copilot import answer_research_question
from app.schemas.research import ResearchQuestion

router = APIRouter()

ALLOWED = {".pdf", ".png", ".jpg", ".jpeg", ".csv", ".edf", ".nii", ".gz", ".dcm", ".zip"}


@router.get("/health")
async def health():
    return {
        "status": "ok",
        "service": "neuroweave-api",
        "environment": settings.app_env,
        "uploads_enabled": settings.enable_uploads,
        "eeg_analysis_enabled": settings.enable_eeg_analysis,
        "research_inspection_enabled": settings.enable_research_inspection,
        "ocr_enabled": settings.enable_ocr,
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




def _private_asset_path(asset: FileAsset) -> Path:
    root = Path(settings.private_upload_dir).resolve()
    target = Path(asset.stored_path).resolve()
    if target.parent != root or target == root:
        raise HTTPException(status_code=500, detail="Stored file path failed the private-storage boundary check")
    if not target.is_file():
        raise HTTPException(status_code=404, detail="Stored file is missing")
    return target


@router.get("/uploads", tags=["vault"])
def list_private_files(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """List only file assets owned by the authenticated user."""
    assets = db.scalars(
        select(FileAsset)
        .where(FileAsset.user_id == user.id)
        .order_by(FileAsset.created_at.desc(), FileAsset.id.desc())
    ).all()
    return {
        "files": [
            {
                "id": asset.id,
                "original_name": asset.original_name,
                "mime_type": asset.mime_type,
                "size_bytes": asset.size_bytes,
                "sha256": asset.sha256,
                "created_at": asset.created_at.isoformat(),
            }
            for asset in assets
        ]
    }


@router.get("/uploads/{asset_id}/download", tags=["vault"])
def download_private_file(
    asset_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Download an owned private asset as an attachment."""
    asset = db.scalar(
        select(FileAsset).where(
            FileAsset.id == asset_id,
            FileAsset.user_id == user.id,
        )
    )
    if asset is None:
        raise HTTPException(status_code=404, detail="File not found")

    path = _private_asset_path(asset)
    return FileResponse(
        path=path,
        media_type=asset.mime_type or "application/octet-stream",
        filename=asset.original_name,
        headers={
            "Cache-Control": "no-store, private",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.delete("/uploads/{asset_id}", tags=["vault"])
def delete_private_file(
    asset_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    _: None = Depends(require_csrf),
):
    """Delete only an owned file; temporarily quarantine the path during DB deletion."""
    asset = db.scalar(
        select(FileAsset).where(
            FileAsset.id == asset_id,
            FileAsset.user_id == user.id,
        )
    )
    if asset is None:
        raise HTTPException(status_code=404, detail="File not found")

    referenced = db.scalar(
        select(Analysis.id)
        .where(
            Analysis.file_id == asset.id,
            Analysis.user_id == user.id,
        )
        .limit(1)
    )
    if referenced is not None:
        raise HTTPException(
            status_code=409,
            detail="File is referenced by an analysis and cannot be deleted yet",
        )

    path = _private_asset_path(asset)
    quarantine = path.with_name(f".{path.name}.{uuid4().hex}.deleting")
    try:
        path.replace(quarantine)
    except OSError as exc:
        raise HTTPException(status_code=500, detail="Could not quarantine the private file for deletion") from exc

    try:
        db.delete(asset)
        db.commit()
    except Exception:
        db.rollback()
        try:
            quarantine.replace(path)
        except OSError:
            pass
        raise

    cleanup_pending = False
    try:
        quarantine.unlink(missing_ok=True)
    except OSError:
        cleanup_pending = True

    return {
        "deleted": True,
        "asset_id": asset_id,
        "storage_cleanup_pending": cleanup_pending,
    }


@router.post("/eeg/analyze", tags=["eeg"])
async def analyze_eeg_csv_file(
    file: UploadFile = File(...),
    sample_rate_hz: float | None = Form(default=None, ge=2.0, le=4096.0),
    highpass_hz: float = Form(default=0.0, ge=0.0, le=2048.0),
    lowpass_hz: float = Form(default=0.0, ge=0.0, le=4096.0),
    notch_hz: float = Form(default=0.0, ge=0.0, le=4096.0),
    user: User = Depends(require_researcher),
    _: None = Depends(require_csrf),
):
    """Analyze supported EEG formats temporarily; uploaded source files are not persisted."""
    if not settings.enable_eeg_analysis:
        raise HTTPException(
            status_code=503,
            detail="EEG analysis is disabled by the backend operator. Set ENABLE_EEG_ANALYSIS=true to enable controlled research processing.",
        )

    original_name = (file.filename or "").replace("\\", "/").split("/")[-1]
    if not original_name or len(original_name) > 255:
        raise HTTPException(status_code=400, detail="Invalid filename")
    lower_name = original_name.lower()
    is_fif_gzip = lower_name.endswith(".fif.gz")
    suffix = ".fif.gz" if is_fif_gzip else Path(original_name).suffix.lower()
    supported = {".csv", ".edf", ".zip", ".bdf", ".set", ".fif", ".mat", ".fif.gz"}
    if suffix not in supported:
        raise HTTPException(
            status_code=415,
            detail="EEG accepts CSV, EDF/EDF+, BrainVision ZIP, BDF, embedded-data EEGLAB SET, FIF/FIF.GZ and MATLAB MAT files",
        )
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
                    analyze_eeg_csv,
                    content,
                    sample_rate_hz,
                    highpass_hz,
                    lowpass_hz,
                    notch_hz,
                )
                analysis["source_format"] = "CSV"
            elif suffix == ".edf":
                analysis = await run_in_threadpool(
                    analyze_eeg_edf, content, highpass_hz, lowpass_hz, notch_hz
                )
            elif suffix == ".zip":
                analysis = await run_in_threadpool(
                    analyze_eeg_brainvision_zip,
                    content,
                    highpass_hz,
                    lowpass_hz,
                    notch_hz,
                )
            elif suffix == ".mat":
                analysis = await run_in_threadpool(
                    analyze_eeg_mat,
                    content,
                    sample_rate_hz,
                    highpass_hz,
                    lowpass_hz,
                    notch_hz,
                )
            else:
                analysis = await run_in_threadpool(
                    analyze_eeg_mne_file,
                    content,
                    original_name,
                    highpass_hz,
                    lowpass_hz,
                    notch_hz,
                )
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc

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
    user: User = Depends(require_researcher),
    _: None = Depends(require_csrf),
):
    """Inspect one NIfTI/DICOM MRI input and return metadata plus a central slice preview."""
    if not settings.enable_research_inspection:
        raise HTTPException(
            status_code=503,
            detail="MRI inspection is disabled by the backend operator. Set ENABLE_RESEARCH_INSPECTION=true for temporary research processing.",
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
    use_ocr: bool = Form(default=False),
    user: User = Depends(require_researcher),
    _: None = Depends(require_csrf),
):
    """Extract reported lab rows from a PDF; OCR is optional and never persisted."""
    if not settings.enable_research_inspection:
        raise HTTPException(
            status_code=503,
            detail="Blood report extraction is disabled by the backend operator. Set ENABLE_RESEARCH_INSPECTION=true for temporary research processing.",
        )

    original_name = (file.filename or "").replace("\\", "/").split("/")[-1]
    if not original_name or len(original_name) > 255:
        raise HTTPException(status_code=400, detail="Invalid filename")
    if Path(original_name).suffix.lower() != ".pdf":
        raise HTTPException(status_code=415, detail="Blood report extraction currently accepts PDF files only")
    if use_ocr and not settings.enable_ocr:
        raise HTTPException(status_code=403, detail="OCR is disabled by the backend operator. Set ENABLE_OCR=true only after installing the Tesseract system binary.")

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
            result = await run_in_threadpool(extract_blood_report_pdf, content, use_ocr)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc

        return {
            "filename": original_name,
            "extraction": result,
            "storage": "not_persisted",
        }
    finally:
        await file.close()


@router.post("/research/ask", tags=["research"])
async def research_copilot(
    payload: ResearchQuestion,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    _: None = Depends(require_csrf),
):
    """Answer only from a Researcher account's own private evidence."""
    if user.account_type != "researcher" or not user.onboarding_completed:
        raise HTTPException(status_code=403, detail="Research Copilot requires a completed Lab / Researcher onboarding.")
    try:
        return await answer_research_question(
            db=db,
            user=user,
            question=payload.question,
            file_ids=payload.file_ids,
            sample_rate_hz=payload.sample_rate_hz,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
