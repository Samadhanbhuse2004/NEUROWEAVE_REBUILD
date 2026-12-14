"""Claim-level evidence validation and deterministic source conflict checks.

A valid reference means that a referenced source item exists in this request's
evidence. It does not prove semantic truth or medical correctness.
"""
from __future__ import annotations

import json
import math
import re
from typing import Any

PROOF_THREADS_SCHEMA = "proof-threads.v1"
_ALLOWED_PROVENANCE = {"source_fact", "computed_measurement", "model_explanation"}
_MRI_FIELDS = {
    "modality", "dimensions_voxels", "voxel_spacing_mm",
    "voxel_count", "slice_count", "intensity_percentile_range",
}
_EEG_SCALAR_FEATURES = {"standard_deviation", "peak_to_peak"}


def _normalise_label(value: Any) -> str:
    return re.sub(r"[^a-z0-9]+", "", str(value or "").casefold())


def redact_evidence_for_model(
    evidence: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """Replace internal database IDs with per-request aliases before model calls."""
    model_evidence: list[dict[str, Any]] = []
    source_map: dict[str, int] = {}
    for index, item in enumerate(evidence, start=1):
        source_ref = f"S{index}"
        source_map[source_ref] = int(item["file_id"])
        safe_item = json.loads(json.dumps(item))
        safe_item.pop("file_id", None)
        safe_item["source_ref"] = source_ref
        model_evidence.append(safe_item)
    return model_evidence, source_map


def _validate_locator(
    reference: Any,
    evidence_by_ref: dict[str, dict[str, Any]],
    source_map: dict[str, int],
) -> dict[str, Any] | None:
    if not isinstance(reference, dict):
        return None
    source_ref = reference.get("source_ref")
    if not isinstance(source_ref, str) or source_ref not in source_map:
        return None
    item = evidence_by_ref.get(source_ref)
    if item is None:
        return None

    kind = reference.get("kind")
    common = {
        "file_id": source_map[source_ref],
        "source_type": item.get("source_type", "unknown"),
        "kind": kind,
    }

    if kind == "pdf_page" and item.get("source_type") == "laboratory_report_pdf":
        page = reference.get("page")
        field = reference.get("field")
        if isinstance(page, bool) or not isinstance(page, int) or page < 1:
            return None
        if not isinstance(field, str) or not field.strip():
            return None
        match = any(
            int(marker.get("source_page", -1)) == page
            and _normalise_label(marker.get("marker")) == _normalise_label(field)
            and isinstance(marker.get("value"), (int, float))
            and not isinstance(marker.get("value"), bool)
            and math.isfinite(float(marker.get("value")))
            for marker in item.get("markers", [])
        )
        return {**common, "page": page, "field": field.strip()} if match else None

    if kind == "eeg_channel_feature" and "channels" in item:
        channel_reference = reference.get("channel_reference")
        feature = reference.get("feature")
        if not isinstance(channel_reference, str) or not isinstance(feature, str):
            return None
        channel = next(
            (candidate for candidate in item.get("channels", [])
             if candidate.get("channel_reference") == channel_reference),
            None,
        )
        if channel is None:
            return None
        if feature in channel.get("bands", {}):
            band = channel["bands"][feature]
            percentage = band.get("relative_percent")
            if (
                not band.get("resolvable")
                or not isinstance(percentage, (int, float))
                or isinstance(percentage, bool)
                or not math.isfinite(float(percentage))
            ):
                return None
        elif feature in _EEG_SCALAR_FEATURES:
            value = channel.get(feature)
            if not isinstance(value, (int, float)) or isinstance(value, bool) or not math.isfinite(float(value)):
                return None
        else:
            return None
        return {
            **common,
            "channel_reference": channel_reference,
            "feature": feature,
        }

    if kind == "mri_metadata" and str(item.get("source_type", "")).endswith("MRI"):
        field = reference.get("field")
        if field not in _MRI_FIELDS or item.get(field) is None:
            return None
        return {**common, "field": field}
    return None


def validate_model_claims(
    raw_content: str,
    evidence: list[dict[str, Any]],
    source_map: dict[str, int],
) -> dict[str, Any]:
    """Parse a structured response and keep only claims with valid source locators."""
    empty = {
        "schema_version": PROOF_THREADS_SCHEMA,
        "validation_status": "invalid",
        "claims": [],
        "unlinked_count": 0,
        "limitations": [
            "The model response could not be validated as structured evidence-linked claims."
        ],
    }
    if not isinstance(raw_content, str) or not raw_content.strip():
        return empty

    content = raw_content.strip()
    fence = chr(96) * 3
    if content.startswith(fence):
        lines = content.splitlines()
        if lines and lines[0].strip().lower() in {fence, fence + "json"}:
            lines = lines[1:]
        if lines and lines[-1].strip() == fence:
            lines = lines[:-1]
        content = "\n".join(lines).strip()

    try:
        start, end = content.find("{"), content.rfind("}")
        if start < 0 or end <= start:
            return empty
        payload = json.loads(content[start : end + 1])
    except (json.JSONDecodeError, TypeError, ValueError):
        return empty
    if not isinstance(payload, dict) or not isinstance(payload.get("claims"), list):
        return empty

    evidence_by_ref = {
        f"S{index}": item for index, item in enumerate(evidence, start=1)
    }
    claims: list[dict[str, Any]] = []
    unlinked_count = 0

    for raw_claim in payload["claims"][:30]:
        if not isinstance(raw_claim, dict):
            unlinked_count += 1
            continue
        claim_text = raw_claim.get("text")
        provenance = raw_claim.get("provenance")
        references = raw_claim.get("evidence_refs")
        if (
            not isinstance(claim_text, str)
            or not claim_text.strip()
            or len(claim_text.strip()) > 800
            or provenance not in _ALLOWED_PROVENANCE
            or not isinstance(references, list)
            or not 1 <= len(references) <= 5
        ):
            unlinked_count += 1
            continue
        validated_refs = [
            _validate_locator(ref, evidence_by_ref, source_map)
            for ref in references
        ]
        if any(ref is None for ref in validated_refs):
            unlinked_count += 1
            continue
        claims.append({
            "claim_id": f"claim-{len(claims) + 1:03d}",
            "text": claim_text.strip(),
            "provenance": provenance,
            "support_status": "reference_validated",
            "evidence_refs": validated_refs,
        })

    raw_limitations = payload.get("limitations", [])
    limitations = [
        value.strip()[:300]
        for value in raw_limitations[:8]
        if isinstance(value, str) and value.strip()
    ] if isinstance(raw_limitations, list) else []
    if unlinked_count:
        limitations.append(
            f"{unlinked_count} model statement(s) were omitted because their evidence references were missing or invalid."
        )
    if not claims:
        limitations.append(
            "No claim passed source-reference validation. Review the original evidence directly."
        )
    limitations.append(
        "Reference validation confirms that a source locator exists; it does not prove semantic accuracy or clinical correctness."
    )
    return {
        "schema_version": PROOF_THREADS_SCHEMA,
        "validation_status": (
            "complete" if claims and not unlinked_count
            else "partial" if claims
            else "invalid"
        ),
        "claims": claims,
        "unlinked_count": unlinked_count,
        "limitations": list(dict.fromkeys(limitations))[:10],
    }


def detect_evidence_conflicts(evidence: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Flag only explicit, deterministic mismatches between extracted PDF rows."""
    grouped: dict[str, list[tuple[dict[str, Any], dict[str, Any]]]] = {}
    conflicts: list[dict[str, Any]] = []

    for item in evidence:
        if item.get("source_type") != "laboratory_report_pdf":
            continue
        for marker in item.get("markers", []):
            label = str(marker.get("marker") or "").strip()
            key = _normalise_label(label)
            if not key:
                continue
            grouped.setdefault(key, []).append((item, marker))

            value = marker.get("value")
            interval = marker.get("reference_interval")
            flag = str(marker.get("reported_flag") or "").strip().casefold()
            if isinstance(value, (int, float)) and isinstance(interval, dict):
                lower, upper = interval.get("lower"), interval.get("upper")
                if isinstance(lower, (int, float)) and isinstance(upper, (int, float)):
                    contradiction = (
                        ("high" in flag and value <= upper)
                        or ("low" in flag and value >= lower)
                    )
                    if contradiction:
                        conflicts.append({
                            "kind": "reported_flag_conflict",
                            "marker": label,
                            "message": "The printed HIGH/LOW flag does not match the value and reference interval extracted from the same row. Check the original report.",
                            "evidence_refs": [{
                                "file_id": int(item["file_id"]),
                                "kind": "pdf_page",
                                "page": int(marker["source_page"]),
                                "field": label,
                            }],
                        })

    for rows in grouped.values():
        for left_index, (left_item, left) in enumerate(rows):
            for right_item, right in rows[left_index + 1:]:
                left_unit, right_unit = (
                    _normalise_label(left.get("unit")),
                    _normalise_label(right.get("unit")),
                )
                refs = [
                    {
                        "file_id": int(left_item["file_id"]),
                        "kind": "pdf_page",
                        "page": int(left["source_page"]),
                        "field": str(left.get("marker", "")),
                    },
                    {
                        "file_id": int(right_item["file_id"]),
                        "kind": "pdf_page",
                        "page": int(right["source_page"]),
                        "field": str(right.get("marker", "")),
                    },
                ]
                if left_unit != right_unit:
                    conflicts.append({
                        "kind": "unit_mismatch",
                        "marker": str(left.get("marker", "")),
                        "message": "The same extracted marker appears with different or missing units. Values were not converted or compared.",
                        "evidence_refs": refs,
                    })
                    continue
                if not left_unit:
                    continue

                left_value, right_value = left.get("value"), right.get("value")
                if (
                    isinstance(left_value, (int, float))
                    and isinstance(right_value, (int, float))
                    and not math.isclose(
                        float(left_value), float(right_value),
                        rel_tol=1e-9, abs_tol=1e-9,
                    )
                ):
                    conflicts.append({
                        "kind": "value_mismatch",
                        "marker": str(left.get("marker", "")),
                        "message": "The same extracted marker has different numeric values in the selected reports. Review both original pages; NEUROWEAVE does not choose which value is correct.",
                        "evidence_refs": refs,
                    })

                left_range, right_range = (
                    left.get("reference_interval"), right.get("reference_interval")
                )
                if (
                    isinstance(left_range, dict)
                    and isinstance(right_range, dict)
                    and left_range != right_range
                ):
                    conflicts.append({
                        "kind": "reference_range_mismatch",
                        "marker": str(left.get("marker", "")),
                        "message": "The selected reports show different reference intervals for the same marker.",
                        "evidence_refs": refs,
                    })

    unique: dict[tuple[Any, ...], dict[str, Any]] = {}
    for conflict in conflicts:
        key = (
            conflict["kind"],
            _normalise_label(conflict.get("marker")),
            tuple((ref["file_id"], ref["page"]) for ref in conflict.get("evidence_refs", [])),
        )
        unique[key] = conflict
    return list(unique.values())
