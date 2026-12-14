'use client';

import { API_BASE_URL, fetchWithTimeout } from '@/lib/api';
import { useState, type FormEvent } from 'react';
import styles from './mri-inspector.module.css';
import BackendStatus from './backend-status';

type MriInspection = {
  source_format: string;
  modality: string;
  dimensions_voxels: number[];
  voxel_spacing_mm: number[];
  voxel_count: number;
  slice_count: number;
  preview_slice_index: number;
  intensity_percentile_range: number[];
  preview_png_base64: string;
  views?: Record<'axial' | 'coronal' | 'sagittal', {
    slice_index: number;
    slice_count: number;
    preview_png_base64: string;
  }>;
  notes: string[];
};

type ApiSuccess = { filename: string; inspection: MriInspection };
type ApiError = { detail?: string };
type CsrfResponse = { csrf_token: string };

const apiBase = API_BASE_URL;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 108_000;
const SUPPORTED_MESSAGE = 'MRI accepts .nii, .nii.gz, .dcm, or a .zip containing exactly one MR DICOM series.';

function isSupportedMriFile(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.endsWith('.nii') || lower.endsWith('.nii.gz') ||
    lower.endsWith('.dcm') || lower.endsWith('.zip');
}

function describeUploadError(reason: unknown): string {
  if (reason instanceof Error && reason.name === 'TimeoutError') {
    return 'MRI inspection timed out. The backend did not finish within 108 seconds. The hosted service may be waking from idle; retry after its status shows connected, or use a smaller NIfTI volume / single-series DICOM ZIP.';
  }
  return reason instanceof Error ? reason.message : 'Unable to inspect this MRI file. Please try again.';
}

export default function MriInspector() {
  const [file, setFile] = useState<File | null>(null);
  const [inspection, setInspection] = useState<MriInspection | null>(null);
  const [filename, setFilename] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  function selectFile(selected: File | null, input: HTMLInputElement) {
    setInspection(null);
    setFilename('');
    setStatus('');

    if (!selected) {
      setFile(null);
      setError('');
      return;
    }

    if (!isSupportedMriFile(selected.name)) {
      setFile(null);
      input.value = '';
      setError(
        selected.name.toLowerCase().endsWith('.pdf')
          ? 'You selected a PDF report. ' + SUPPORTED_MESSAGE + ' Use Blood Analytics for laboratory PDF reports.'
          : 'Unsupported MRI file. ' + SUPPORTED_MESSAGE,
      );
      return;
    }

    if (selected.size === 0) {
      setFile(null);
      input.value = '';
      setError('The selected file is empty. Choose a valid MRI image or DICOM series.');
      return;
    }

    if (selected.size > MAX_FILE_BYTES) {
      setFile(null);
      input.value = '';
      setError('This file is larger than the 20 MB upload limit. Use a smaller research volume or DICOM series.');
      return;
    }

    setFile(selected);
    setError('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setStatus('');
    setInspection(null);

    if (!file) {
      setError('Choose one supported MRI file before starting inspection.');
      return;
    }
    if (!isSupportedMriFile(file.name)) {
      setError(SUPPORTED_MESSAGE);
      return;
    }

    setBusy(true);
    setStatus('Verifying your session and preparing the MRI inspection…');

    try {
      const csrfResponse = await fetchWithTimeout(
        apiBase + '/auth/csrf',
        { credentials: 'include', cache: 'no-store' },
        75_000,
      );
      if (!csrfResponse.ok) {
        throw new Error(
          csrfResponse.status === 401
            ? 'Please sign in from the Account page before inspecting an MRI file.'
            : 'Could not verify your session. Please sign in again.',
        );
      }

      const csrf = (await csrfResponse.json()) as CsrfResponse;
      if (!csrf.csrf_token) throw new Error('The session check did not return a security token. Please sign in again.');

      const body = new FormData();
      body.append('file', file);

      setStatus('Uploading and generating the three MRI slice previews… Large files or a sleeping free-tier API may take up to about two minutes. Keep this page open.');
      const response = await fetchWithTimeout(
        apiBase + '/mri/inspect',
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'X-CSRF-Token': csrf.csrf_token },
          body,
        },
        REQUEST_TIMEOUT_MS,
      );

      const payload = (await response.json().catch(() => ({}))) as ApiSuccess & ApiError;
      if (!response.ok) {
        if (response.status === 413) {
          throw new Error('The MRI file exceeds the server upload limit. Choose a smaller volume or DICOM series.');
        }
        if (response.status === 415) throw new Error(SUPPORTED_MESSAGE);
        if (response.status === 503) {
          throw new Error(payload.detail || 'MRI inspection is temporarily disabled by the backend operator.');
        }
        if (response.status === 504) {
          throw new Error(payload.detail || 'MRI inspection exceeded the 110-second server processing window. Try a smaller volume or DICOM ZIP.');
        }
        throw new Error(payload.detail || 'MRI inspection failed (HTTP ' + response.status + ').');
      }

      const result = payload.inspection;
      if (
        !result ||
        !Array.isArray(result.dimensions_voxels) ||
        !Array.isArray(result.voxel_spacing_mm) ||
        !Array.isArray(result.notes) ||
        (!result.preview_png_base64 && !result.views)
      ) {
        throw new Error('The backend returned an incomplete MRI preview. Please retry with a valid NIfTI or DICOM input.');
      }

      setInspection(result);
      setFilename(payload.filename || file.name);
      setStatus('MRI inspection completed. The source file was processed temporarily and was not saved to the NEUROWEAVE Vault.');
    } catch (reason) {
      setStatus('');
      setError(describeUploadError(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.panel} aria-labelledby="mri-inspector-title">
      <div className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>NIFTI + DICOM · TEMPORARY PROCESSING</span>
          <h2 id="mri-inspector-title">MRI volume inspector</h2>
          <p>Upload one 3D NIfTI volume, one DICOM image, or a ZIP containing a single DICOM MR series. The inspector generates axial, coronal and sagittal central-slice previews.</p>
        </div>
        <span className={styles.method}>3-plane preview</span>
      </div>

      <form className={styles.form} onSubmit={submit}>
        <label className={styles.fileField}>
          <span>MRI source file</span>
          <input
            type="file"
            accept=".nii,.nii.gz,.dcm,.zip,application/zip,application/x-zip-compressed"
            disabled={busy}
            onChange={event => selectFile(event.currentTarget.files?.[0] ?? null, event.currentTarget)}
          />
          <small>{file ? file.name + ' · ' + (file.size / 1024 / 1024).toFixed(2) + ' MB' : 'NIfTI / NIfTI.GZ / DICOM / one-series DICOM ZIP · up to 20 MB'}</small>
        </label>
        <button className={styles.submit} type="submit" disabled={busy || !file}>
          {busy ? 'Inspecting MRI…' : 'Inspect MRI file'}
        </button>
      </form>

      <div className={styles.guidance}>
        <b>Accepted formats:</b> {SUPPORTED_MESSAGE} PDF reports, CT reports and screenshots are not MRI image volumes. ZIP archives must contain one MR series only.
      </div>

      <BackendStatus feature="mri" />
      {error && <p className={styles.error} role="alert">{error}</p>}
      {status && <p className={styles.success} role="status" aria-live="polite">{status}</p>}

      {inspection && (
        <div className={styles.results}>
          <div className={styles.resultTop}>
            <div>
              <span className={styles.eyebrow}>INSPECTION RESULT · {inspection.source_format}</span>
              <h3>{filename}</h3>
            </div>
            <span className={styles.version}>{inspection.modality}</span>
          </div>

          <div className={styles.metrics}>
            <div><small>DIMENSIONS</small><b>{inspection.dimensions_voxels.join(' × ')}</b></div>
            <div><small>VOXELS</small><b>{inspection.voxel_count.toLocaleString()}</b></div>
            <div><small>SLICES</small><b>{inspection.slice_count}</b></div>
            <div><small>PREVIEW SLICE</small><b>{inspection.preview_slice_index + 1}</b></div>
          </div>

          {inspection.views ? (
            <div className={styles.viewsGrid}>
              {(['axial', 'coronal', 'sagittal'] as const).map(axis => {
                const view = inspection.views![axis];
                return (
                  <div className={styles.previewWrap} key={axis}>
                    <div className={styles.viewTitle}>{axis} · {view.slice_count} slices</div>
                    <img
                      className={styles.preview}
                      src={'data:image/png;base64,' + view.preview_png_base64}
                      alt={'Intensity-normalized central ' + axis + ' MRI slice preview'}
                    />
                    <div className={styles.previewCaption}>
                      Central {axis} slice · index {view.slice_index + 1} · technical preview only
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className={styles.previewWrap}>
              <img
                className={styles.preview}
                src={'data:image/png;base64,' + inspection.preview_png_base64}
                alt="Intensity-normalized central axial MRI slice preview"
              />
              <div className={styles.previewCaption}>
                Central axial slice · intensity-normalized preview · not for diagnosis
              </div>
            </div>
          )}

          <div className={styles.metadata}>
            <div><span>Voxel spacing (mm)</span><b>{inspection.voxel_spacing_mm.map(value => value.toFixed(3)).join(' × ')}</b></div>
            <div><span>1st–99th percentile intensity</span><b>{inspection.intensity_percentile_range.map(value => value.toFixed(3)).join(' – ')}</b></div>
          </div>
          {inspection.notes.map(note => <p className={styles.note} key={note}>{note}</p>)}
        </div>
      )}

      <p className={styles.disclaimer}>
        This is a technical file preview only. It does not provide radiological interpretation, segmentation, lesion detection or diagnosis. Use de-identified research data only.
      </p>
    </section>
  );
}
