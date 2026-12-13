"""Conservative PDF lab-result extraction with page-level provenance.

This is deterministic text extraction only. It does not OCR scanned pages,
infer missing units, assign clinical status or provide medical advice.
"""
from __future__ import annotations

import io
import re
from typing import Any

MAX_PDF_PAGES = 50
MAX_EXTRACTED_CHARS = 250_000
MAX_RESULTS = 500
MAX_LINE_LENGTH = 500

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


def extract_blood_report_pdf(content: bytes) -> dict[str, Any]:
    """Extract supported numeric lab rows from a text-based PDF."""
    if not content:
        raise ValueError("The PDF file is empty")

    try:
        from pypdf import PdfReader
    except ImportError as exc:
        raise RuntimeError("PDF text extraction is unavailable: pypdf is not installed") from exc

    try:
        reader = PdfReader(io.BytesIO(content), strict=True)
    except Exception as exc:
        raise ValueError("The file could not be parsed as a valid PDF report") from exc

    if reader.is_encrypted:
        raise ValueError("Password-protected PDFs are not supported. Export an unlocked copy locally.")
    page_count = len(reader.pages)
    if page_count < 1:
        raise ValueError("The PDF contains no pages")
    if page_count > MAX_PDF_PAGES:
        raise ValueError(f"PDF extraction page limit is {MAX_PDF_PAGES} pages")

    results: list[dict[str, Any]] = []
    text_page_count = 0
    extracted_chars = 0
    candidate_line_count = 0

    for page_index, page in enumerate(reader.pages):
        try:
            page_text = page.extract_text() or ""
        except Exception as exc:
            raise ValueError(
                f"Text extraction failed on PDF page {page_index + 1}"
            ) from exc

        extracted_chars += len(page_text)
        if extracted_chars > MAX_EXTRACTED_CHARS:
            raise ValueError(
                f"PDF text exceeds the {MAX_EXTRACTED_CHARS:,}-character extraction limit"
            )

        if page_text.strip():
            text_page_count += 1

        for raw_line in page_text.splitlines():
            line = re.sub(r"\s+", " ", raw_line).strip()
            if not line or len(line) > MAX_LINE_LENGTH:
                continue
            if _resolve_marker(line) is None:
                continue
            candidate_line_count += 1
            parsed = _parse_result_line(line, page_index + 1)
            if parsed is not None:
                results.append(parsed)
                if len(results) > MAX_RESULTS:
                    raise ValueError(f"PDF contains more than the {MAX_RESULTS}-result limit")

    notes = [
        "Only text explicitly present in the PDF was extracted; no OCR was performed.",
        "Marker aliases are mapped to canonical research labels; original reported labels and page numbers are retained.",
        "No reference interval is invented. Missing units or ranges remain blank.",
        "Reported high/low flags are copied only when explicitly present in source text; no clinical status is inferred.",
        "No diagnosis, treatment recommendation or medical interpretation is produced.",
    ]
    if text_page_count == 0:
        notes.append("No selectable text was found; this may be a scanned/image-only PDF and requires a separately reviewed OCR workflow.")
    elif not results:
        notes.append("Selectable text exists, but no supported numeric lab-result rows were confidently recognized.")
    elif len(results) < candidate_line_count:
        notes.append("Some candidate marker lines could not be parsed confidently and were omitted.")

    return {
        "processor_version": "0.1.0",
        "source_format": "PDF",
        "document_pages": page_count,
        "text_pages": text_page_count,
        "extracted_result_count": len(results),
        "markers": results,
        "notes": notes,
    }
