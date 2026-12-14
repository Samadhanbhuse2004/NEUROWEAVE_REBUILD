import json
import unittest

from app.services.proof_threads import (
    detect_evidence_conflicts,
    redact_evidence_for_model,
    validate_model_claims,
)


class ProofThreadsTests(unittest.TestCase):
    def setUp(self):
        self.evidence = [
            {
                "file_id": 11,
                "source_type": "laboratory_report_pdf",
                "document_pages": 3,
                "markers": [
                    {
                        "marker": "hemoglobin",
                        "value": 13.2,
                        "reported_value": "13.2",
                        "unit": "g/dL",
                        "reference_interval": {"lower": 12.0, "upper": 16.0},
                        "reported_flag": None,
                        "source_page": 2,
                    }
                ],
            },
            {
                "file_id": 12,
                "source_type": "EEG CSV",
                "sample_rate_hz": 256,
                "channels": [
                    {
                        "channel_reference": "EEG channel 1",
                        "standard_deviation": 0.4,
                        "peak_to_peak": 1.2,
                        "bands": {
                            "alpha": {"relative_percent": 40.0, "resolvable": True},
                            "gamma": {"relative_percent": None, "resolvable": False},
                        },
                    }
                ],
            },
            {
                "file_id": 13,
                "source_type": "NIfTI MRI",
                "modality": "MR",
                "dimensions_voxels": [64, 64, 32],
                "voxel_spacing_mm": [1.0, 1.0, 2.0],
                "voxel_count": 131072,
                "slice_count": 32,
                "intensity_percentile_range": [0.0, 255.0],
            },
        ]
        self.model_evidence, self.source_map = redact_evidence_for_model(self.evidence)

    def test_redacts_database_ids_before_model_call(self):
        self.assertNotIn("file_id", self.model_evidence[0])
        self.assertEqual(self.model_evidence[0]["source_ref"], "S1")
        self.assertEqual(self.source_map, {"S1": 11, "S2": 12, "S3": 13})

    def test_validates_pdf_eeg_and_mri_locators(self):
        payload = {
            "claims": [
                {
                    "text": "The source report lists hemoglobin as 13.2 g/dL.",
                    "provenance": "source_fact",
                    "evidence_refs": [
                        {"source_ref": "S1", "kind": "pdf_page", "page": 2, "field": "hemoglobin"}
                    ],
                },
                {
                    "text": "The alpha estimate for EEG channel 1 is 40.0 percent.",
                    "provenance": "computed_measurement",
                    "evidence_refs": [
                        {
                            "source_ref": "S2",
                            "kind": "eeg_channel_feature",
                            "channel_reference": "EEG channel 1",
                            "feature": "alpha",
                        }
                    ],
                },
                {
                    "text": "The MRI metadata reports 32 slices.",
                    "provenance": "source_fact",
                    "evidence_refs": [
                        {"source_ref": "S3", "kind": "mri_metadata", "field": "slice_count"}
                    ],
                },
            ],
            "limitations": ["MRI metadata is not a radiology interpretation."],
        }
        result = validate_model_claims(json.dumps(payload), self.model_evidence, self.source_map)

        self.assertEqual(result["validation_status"], "complete")
        self.assertEqual(len(result["claims"]), 3)
        self.assertEqual(result["claims"][0]["evidence_refs"][0]["file_id"], 11)
        self.assertEqual(result["claims"][1]["evidence_refs"][0]["feature"], "alpha")
        self.assertEqual(result["claims"][2]["evidence_refs"][0]["field"], "slice_count")

    def test_omits_claims_with_missing_or_invalid_references(self):
        payload = {
            "claims": [
                {
                    "text": "Unsupported statement.",
                    "provenance": "model_explanation",
                    "evidence_refs": [],
                },
                {
                    "text": "Invented PDF page.",
                    "provenance": "source_fact",
                    "evidence_refs": [
                        {"source_ref": "S1", "kind": "pdf_page", "page": 99, "field": "hemoglobin"}
                    ],
                },
                {
                    "text": "Unresolvable EEG band.",
                    "provenance": "computed_measurement",
                    "evidence_refs": [
                        {
                            "source_ref": "S2",
                            "kind": "eeg_channel_feature",
                            "channel_reference": "EEG channel 1",
                            "feature": "gamma",
                        }
                    ],
                },
            ],
        }
        result = validate_model_claims(json.dumps(payload), self.model_evidence, self.source_map)

        self.assertEqual(result["validation_status"], "invalid")
        self.assertEqual(result["claims"], [])
        self.assertEqual(result["unlinked_count"], 3)

    def test_rejects_unknown_sources_and_malformed_json(self):
        payload = {
            "claims": [
                {
                    "text": "Unknown source.",
                    "provenance": "source_fact",
                    "evidence_refs": [
                        {"source_ref": "S99", "kind": "pdf_page", "page": 2, "field": "hemoglobin"}
                    ],
                }
            ]
        }
        unknown = validate_model_claims(json.dumps(payload), self.model_evidence, self.source_map)
        malformed = validate_model_claims("not JSON", self.model_evidence, self.source_map)
        self.assertEqual(unknown["unlinked_count"], 1)
        self.assertEqual(malformed["validation_status"], "invalid")

    def test_detects_value_unit_range_and_printed_flag_conflicts(self):
        evidence = [
            {
                "file_id": 21,
                "source_type": "laboratory_report_pdf",
                "markers": [
                    {
                        "marker": "hemoglobin",
                        "value": 17.0,
                        "unit": "g/dL",
                        "reference_interval": {"lower": 12.0, "upper": 16.0},
                        "reported_flag": "LOW",
                        "source_page": 1,
                    }
                ],
            },
            {
                "file_id": 22,
                "source_type": "laboratory_report_pdf",
                "markers": [
                    {
                        "marker": "Hemoglobin",
                        "value": 13.0,
                        "unit": "mg/dL",
                        "reference_interval": {"lower": 11.0, "upper": 15.0},
                        "reported_flag": None,
                        "source_page": 4,
                    }
                ],
            },
        ]
        conflicts = detect_evidence_conflicts(evidence)
        kinds = {item["kind"] for item in conflicts}
        self.assertIn("reported_flag_conflict", kinds)
        self.assertIn("unit_mismatch", kinds)

    def test_detects_same_unit_value_and_reference_range_mismatches(self):
        evidence = [
            {
                "file_id": 31,
                "source_type": "laboratory_report_pdf",
                "markers": [
                    {
                        "marker": "sodium",
                        "value": 138.0,
                        "unit": "mmol/L",
                        "reference_interval": {"lower": 135.0, "upper": 145.0},
                        "source_page": 2,
                    }
                ],
            },
            {
                "file_id": 32,
                "source_type": "laboratory_report_pdf",
                "markers": [
                    {
                        "marker": "Sodium",
                        "value": 141.0,
                        "unit": "mmol/L",
                        "reference_interval": {"lower": 136.0, "upper": 146.0},
                        "source_page": 3,
                    }
                ],
            },
        ]
        kinds = {item["kind"] for item in detect_evidence_conflicts(evidence)}
        self.assertIn("value_mismatch", kinds)
        self.assertIn("reference_range_mismatch", kinds)


if __name__ == "__main__":
    unittest.main()
