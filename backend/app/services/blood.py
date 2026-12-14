"""Conservative PDF lab-result extraction with optional bounded OCR.

OCR is opt-in, restricted to image-only pages and always requires human review.
No missing units/ranges are inferred and no clinical interpretation is performed.
"""
from __future__ import annotations

import io
import math
import re
from typing import Any
from threading import Lock

MAX_PDF_PAGES = 50
MAX_EXTRACTED_CHARS = 250_000
MAX_RESULTS = 500
MAX_LINE_LENGTH = 500
MAX_OCR_PAGES = 20
MAX_OCR_PAGE_PIXELS = 4_000_000
OCR_RENDER_DPI = 200
OCR_TIMEOUT_SECONDS = 12
OCR_LINE_CONFIDENCE = 60.0
OCR_NUMERIC_CONFIDENCE = 75.0

# PDFium is not thread-safe; serialize all PDFium text/OCR operations.
_PDFIUM_LOCK = Lock()

MARKERS: dict[str, tuple[str, ...]] = {
    "hemoglobin": ("hemoglobin", "haemoglobin", "hb"),
    "fasting_glucose": ("fasting blood glucose", "fasting glucose", "glucose fasting", "fbs"),
    "random_glucose": ("random blood glucose", "random glucose", "rbs"),
    "hba1c": ("glycated hemoglobin", "glycosylated hemoglobin", "hemoglobin a1c", "hba1c"),
    "platelets": ("platelet count", "platelets"),
    "wbc": ("total leukocyte count", "total leucocyte count", "white blood cell count", "wbc", "tlc"),
    "rbc": ("red blood cell count", "rbc count"),
    "creatinine": ("serum creatinine", "creatinine"),
    "urea": ("blood urea", "serum urea", "urea"),
    "bun": ("blood urea nitrogen", "bun"),
    "sodium": ("serum sodium", "sodium"),
    "potassium": ("serum potassium", "potassium"),
    "calcium": ("serum calcium", "calcium"),
    "total_cholesterol": ("total cholesterol", "cholesterol total"),
    "hdl": ("hdl cholesterol", "hdl-c", "hdl"),
    "ldl": ("ldl cholesterol", "ldl-c", "ldl"),
    "triglycerides": ("triglycerides", "triglyceride"),
    "tsh": ("thyroid stimulating hormone", "thyroid-stimulating hormone", "tsh"),
    "alt": ("alanine transaminase", "alanine aminotransferase", "sgpt", "alt"),
    "ast": ("aspartate transaminase", "aspartate aminotransferase", "sgot", "ast"),
    "total_bilirubin": ("total bilirubin", "bilirubin total"),
    "albumin": ("serum albumin", "albumin"),
}

_NUMBER = r"[<>]?\s*[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?"
_VALUE_RE = re.compile(rf"^\s*(?P<value>{_NUMBER})\s*(?P<rest>.*)$")
_RANGE_RE = re.compile(
    rf"(?P<low>{_NUMBER})\s*(?:-|–|—|\bto\b)\s*(?P<high>{_NUMBER})\s*$",
    re.IGNORECASE,
)
_FLAG_RE = re.compile(r"^(?P<flag>HIGH|LOW|H|L|ABNORMAL|ABN)\b\s*", re.IGNORECASE)
_SAFE_UNIT_RE = re.compile(r"^[A-Za-zµμ/%^0-9.*×·_+-]{1,32}$")


def _number(value: str) -> float | None:
    cleaned = value.replace(",", "").replace(" ", "")
    if cleaned.startswith(("<", ">")):
        cleaned = cleaned[1:]
    try:
        return float(cleaned)
    except ValueError:
        return None


def _resolve_marker(line: str) -> tuple[str, str] | None:
    normalized = re.sub(r"\s+", " ", line).strip()
    folded = normalized.casefold()
    candidates = sorted(
        (
            (alias, canonical)
            for canonical, aliases in MARKERS.items()
            for alias in aliases
        ),
        key=lambda item: len(item[0]),
        reverse=True,
    )
    for alias, canonical in candidates:
        alias_folded = alias.casefold()
        if not folded.startswith(alias_folded):
            continue
        after = normalized[len(alias):]
        if after and not after[0].isspace() and after[0] not in ":=":
            continue
        return canonical, after.lstrip(" \t:=")
    return None


def _parse_result_line(line: str, page_number: int) -> dict[str, Any] | None:
    if not line or len(line) > MAX_LINE_LENGTH:
        return None
    resolved = _resolve_marker(line)
    if resolved is None:
        return None
    marker, remainder = resolved

    match = _VALUE_RE.match(remainder)
    if match is None:
        return None

    raw_value = match.group("value")
    measured_value = _number(raw_value)
    if measured_value is None:
        return None

    rest = match.group("rest").strip()
    reported_flag = None
    flag_match = _FLAG_RE.match(rest)
    if flag_match is not None:
        reported_flag = flag_match.group("flag").upper()
        rest = rest[flag_match.end():].strip()

    reference_interval = None
    range_match = _RANGE_RE.search(rest)
    if range_match is not None:
        lower = _number(range_match.group("low"))
        upper = _number(range_match.group("high"))
        if lower is not None and upper is not None and lower <= upper:
            reference_interval = {"lower": lower, "upper": upper}
            rest = rest[:range_match.start()].strip()

    unit = re.sub(r"[\s,:;]+$", "", rest).strip() or None
    if unit and not _SAFE_UNIT_RE.fullmatch(unit):
        unit = None

    return {
        "marker": marker,
        "reported_name": line.strip()[:80],
        "value": measured_value,
        "reported_value": raw_value.strip(),
        "unit": unit,
        "reference_interval": reference_interval,
        "reported_flag": reported_flag,
        "source_page": page_number,
    }



def _group_tesseract_data(data: dict[str, Any]) -> list[tuple[str, float]]:
    """Group OCR words into lines and reject weak lines/numeric tokens."""
    groups: dict[tuple[int, int, int], list[tuple[str, float]]] = {}
    count = len(data.get("text", []))
    for index in range(count):
        word = str(data["text"][index]).strip()
        if not word:
            continue
        try:
            confidence = float(data["conf"][index])
        except (TypeError, ValueError, KeyError):
            continue
        if confidence < 0:
            continue
        key = (
            int(data.get("block_num", [0] * count)[index]),
            int(data.get("par_num", [0] * count)[index]),
            int(data.get("line_num", [0] * count)[index]),
        )
        groups.setdefault(key, []).append((word, confidence))
    accepted: list[tuple[str, float]] = []
    for words in groups.values():
        line_confidence = min(score for _, score in words)
        if line_confidence < OCR_LINE_CONFIDENCE:
            continue
        if any(re.search(r"\d", word) and score < OCR_NUMERIC_CONFIDENCE for word, score in words):
            continue
        line = " ".join(word for word, _ in words)
        if line and len(line) <= MAX_LINE_LENGTH:
            accepted.append((line, round(line_confidence, 1)))
    return accepted


def _ocr_missing_pdf_pages(content: bytes, page_indexes: list[int]) -> dict[int, list[tuple[str, float]]]:
    """OCR only pages with no selectable text, in memory and under hard limits."""
    if len(page_indexes) > MAX_OCR_PAGES:
        raise ValueError(f"OCR is limited to {MAX_OCR_PAGES} pages per PDF")
    try:
        import pypdfium2 as pdfium
        import pytesseract
        from PIL import ImageOps
    except ImportError as exc:
        raise RuntimeError(
            "OCR support is unavailable. Install pypdfium2, pytesseract, Pillow and the Tesseract system binary."
        ) from exc
    output: dict[int, list[tuple[str, float]]] = {}
    document = None
    try:
        document = pdfium.PdfDocument(content)
        for page_index in page_indexes:
            page = bitmap = image = gray = None
            try:
                page = document[page_index]
                width, height = page.get_size()
                if width <= 0 or height <= 0:
                    raise ValueError("PDF page has invalid dimensions for OCR")
                max_scale = math.sqrt(MAX_OCR_PAGE_PIXELS / (width * height)) * 0.98
                scale = min(OCR_RENDER_DPI / 72.0, max_scale)
                if scale <= 0:
                    raise ValueError("PDF page is too large for bounded OCR rendering")
                bitmap = page.render(scale=scale)
                image = bitmap.to_pil()
                if image.width * image.height > MAX_OCR_PAGE_PIXELS:
                    factor = math.sqrt(MAX_OCR_PAGE_PIXELS / (image.width * image.height)) * 0.98
                    resized = image.resize((max(1, int(image.width * factor)), max(1, int(image.height * factor))))
                    image.close()
                    image = resized
                gray = ImageOps.grayscale(image)
                data = pytesseract.image_to_data(
                    gray, lang="eng", config="--psm 6",
                    output_type=pytesseract.Output.DICT, timeout=OCR_TIMEOUT_SECONDS,
                )
                output[page_index] = _group_tesseract_data(data)
            except ValueError:
                raise
            except Exception as exc:
                raise RuntimeError(
                    f"OCR failed or timed out on PDF page {page_index + 1}; verify Tesseract and try again."
                ) from exc
            finally:
                for item in (gray, image, bitmap, page):
                    if item is not None:
                        try:
                            item.close()
                        except Exception:
                            pass
    finally:
        if document is not None:
            document.close()
    return output


def _extract_blood_report_pdf_locked(content: bytes, use_ocr: bool = False) -> dict[str, Any]:
    """Extract supported numeric rows using native PDFium text extraction.

    OCR is opt-in and restricted to pages with no selectable text. PDFium
    performs the expensive text extraction in native code; pypdf is retained
    for password/structure validation and the existing page-count safeguards.
    """
    if not content:
        raise ValueError("The PDF file is empty")

    try:
        from pypdf import PdfReader
        import pypdfium2 as pdfium
    except ImportError as exc:
        raise RuntimeError(
            "PDF text extraction is unavailable: install pypdf and pypdfium2"
        ) from exc

    try:
        reader = PdfReader(io.BytesIO(content), strict=False)
    except Exception as exc:
        raise ValueError("The file could not be parsed as a valid PDF report") from exc

    if reader.is_encrypted:
        raise ValueError("Password-protected PDFs are not supported. Export an unlocked copy locally.")

    try:
        document = pdfium.PdfDocument(content)
    except Exception as exc:
        raise ValueError("The file could not be parsed as a valid PDF report") from exc

    try:
        page_count = len(document)
        if page_count < 1:
            raise ValueError("The PDF contains no pages")
        if page_count > MAX_PDF_PAGES:
            raise ValueError(f"PDF extraction page limit is {MAX_PDF_PAGES} pages")

        results: list[dict[str, Any]] = []
        text_page_count = 0
        extracted_chars = 0
        candidate_line_count = 0
        pages_without_text: list[int] = []

        for page_index in range(page_count):
            page = None
            text_page = None
            try:
                page = document.get_page(page_index)
                text_page = page.get_textpage()
                # get_text_bounded() supports full Unicode text and uses PDFium's
                # native text engine instead of pypdf's slower Python parser.
                page_text = text_page.get_text_bounded() or ""
            except Exception as exc:
                raise ValueError(
                    f"Text extraction failed on PDF page {page_index + 1}"
                ) from exc
            finally:
                if text_page is not None:
                    text_page.close()
                if page is not None:
                    page.close()

            extracted_chars += len(page_text)
            if extracted_chars > MAX_EXTRACTED_CHARS:
                raise ValueError(
                    f"PDF text exceeds the {MAX_EXTRACTED_CHARS:,}-character extraction limit"
                )

            if page_text.strip():
                text_page_count += 1
            else:
                pages_without_text.append(page_index)

            for raw_line in page_text.splitlines():
                line = re.sub(r"\\s+", " ", raw_line).strip()
                if not line or len(line) > MAX_LINE_LENGTH:
                    continue
                if _resolve_marker(line) is None:
                    continue
                candidate_line_count += 1
                parsed = _parse_result_line(line, page_index + 1)
                if parsed is not None:
                    parsed["extraction_method"] = "text"
                    parsed["human_review_required"] = True
                    results.append(parsed)
                    if len(results) > MAX_RESULTS:
                        raise ValueError(f"PDF contains more than the {MAX_RESULTS}-result limit")

        ocr_pages_processed = 0
        if use_ocr:
            if len(pages_without_text) > MAX_OCR_PAGES:
                raise ValueError(f"OCR is limited to {MAX_OCR_PAGES} pages per PDF")
            ocr_rows = _ocr_missing_pdf_pages(content, pages_without_text)
            ocr_pages_processed = len(pages_without_text)
            for page_index in pages_without_text:
                for line, confidence in ocr_rows.get(page_index, []):
                    normalized = re.sub(r"\\s+", " ", line).strip()
                    if _resolve_marker(normalized) is None:
                        continue
                    candidate_line_count += 1
                    parsed = _parse_result_line(normalized, page_index + 1)
                    if parsed is None:
                        continue
                    parsed["extraction_method"] = "ocr"
                    parsed["ocr_confidence"] = round(float(confidence), 1)
                    parsed["human_review_required"] = True
                    results.append(parsed)
                    if len(results) > MAX_RESULTS:
                        raise ValueError(f"PDF contains more than the {MAX_RESULTS}-result limit")

        notes = [
            "All extracted values require human verification against the original laboratory report; OCR confidence is not an accuracy guarantee.",
            "Marker aliases are mapped to canonical research labels; original reported labels and page numbers are retained.",
            "No reference interval is invented. Missing units or ranges remain blank.",
            "Reported high/low flags are copied only when explicitly present in source text; no clinical status is inferred.",
            "No diagnosis, treatment recommendation or medical interpretation is produced.",
        ]
        if text_page_count == 0 and not use_ocr:
            notes.append("No selectable text was found; no OCR was performed by default. This may be a scanned/image-only PDF; OCR can be requested separately when enabled by the backend operator.")
        elif use_ocr and ocr_pages_processed:
            notes.append("OCR was applied only to pages with no selectable text. Pages containing any selectable text were not OCRed, even if they also contain scanned tables or images.")
        elif not results:
            notes.append("Selectable text exists, but no supported numeric lab-result rows were confidently recognized.")
        elif len(results) < candidate_line_count:
            notes.append("Some candidate marker lines could not be parsed confidently and were omitted.")

        return {
            "processor_version": "0.2.0",
            "source_format": "PDF",
            "document_pages": page_count,
            "text_pages": text_page_count,
            "ocr_requested": use_ocr,
            "ocr_pages_processed": ocr_pages_processed,
            "extracted_result_count": len(results),
            "markers": results,
            "notes": notes,
        }
    finally:
        document.close()


def extract_blood_report_pdf(content: bytes, use_ocr: bool = False) -> dict[str, Any]:
    """Thread-safe entry point for bounded PDF text extraction."""
    with _PDFIUM_LOCK:
        return _extract_blood_report_pdf_locked(content, use_ocr)
