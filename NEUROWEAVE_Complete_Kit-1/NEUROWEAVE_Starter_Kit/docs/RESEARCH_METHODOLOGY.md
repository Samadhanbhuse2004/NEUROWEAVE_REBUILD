# Research Methodology

## Working title

**NEUROWEAVE: A Provenance-Aware Multimodal Neuroscience Research Platform for EEG Signal Analysis and Reproducible Evidence Exploration**

## Research objectives

1. Design a common metadata model for different neuroscience evidence modalities.
2. Implement a reproducible EEG processing workflow for supported public recordings.
3. Link derived features and model evaluations to source intervals and configurations.
4. Demonstrate interactive exploration of imaging/report metadata without presenting it as diagnosis.
5. Evaluate usability, technical correctness and reproducibility.

## Research stages

1. Literature and existing-tool review.
2. Dataset/licence selection and protocol definition.
3. System architecture and evidence graph design.
4. EEG ingestion and signal-processing implementation.
5. MRI/document viewer integration.
6. Model-evaluation protocol and baselines.
7. Audit and reproducibility testing.
8. Usability walkthrough and final report.

## EEG evaluation safeguards

- Prefer subject-wise splits for generalization claims.
- Avoid leakage from overlapping windows across train/test boundaries.
- Keep session and recording groups intact where appropriate.
- Define seizure/event labels from dataset annotations, not model output.
- Report class imbalance and event prevalence.
- Report sensitivity, specificity, precision, recall, F1, ROC-AUC and PR-AUC as applicable.
- Evaluate calibration and false alarms per hour when the task supports it.
- Include uncertainty and limitations.

## Claims policy

The output is experimental performance on a specific dataset and protocol. It is not clinical validation, not an individual diagnosis, and not evidence that a model generalizes to a new patient or hospital.

## Reproducibility record

For each experiment, record dataset release/version, file checksums, subject IDs, channel selection, sampling frequency, filters, epoch/window settings, guard intervals, feature list, split strategy, random seeds, software versions, model configuration and evaluation metrics.
