'use client';

import { useState, type FormEvent } from 'react';
import styles from './mri-inspector.module.css';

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

const apiBase = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '');

export default function MriInspector() {
  const [file, setFile] = useState<File | null>(null);
  const [inspection, setInspection] = useState<MriInspection | null>(null);
  const [filename, setFilename] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setStatus('');
    setInspection(null);

    if (!apiBase) {
      setError('Backend URL is not configured. Set NEXT_PUBLIC_API_URL and rebuild the frontend.');
      return;
    }
    if (!file) {
      setError('Choose one NIfTI, DICOM or DICOM ZIP file first.');
      return;
    }

    const name = file.name.toLowerCase();
    const supported = name.endsWith('.nii') || name.endsWith('.nii.gz') ||
      name.endsWith('.dcm') || name.endsWith('.zip');
    if (!supported) {
      setError('Supported formats are .nii, .nii.gz, .dcm and .zip (one DICOM series).');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError('The default backend upload limit is 20 MB.');
      return;
    }

    setBusy(true);
    try {
      const csrfResponse = await fetch(apiBase + '/auth/csrf', {
        credentials: 'include',
      });
      if (!csrfResponse.ok) {
        throw new Error(
          csrfResponse.status === 401
            ? 'Sign in from the Account page before inspecting an MRI file.'
            : 'Could not verify your session. Please sign in again.',
        );
      }
      const csrf = (await csrfResponse.json()) as CsrfResponse;
      const body = new FormData();
      body.append('file', file);

      const response = await fetch(apiBase + '/mri/inspect', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-CSRF-Token': csrf.csrf_token },
        body,
      });
      const payload = (await response.json().catch(() => ({}))) as ApiSuccess & ApiError;
      if (!response.ok) {
        throw new Error(payload.detail || ('MRI inspection failed (HTTP ' + response.status + ').'));
      }

      setInspection(payload.inspection);
      setFilename(payload.filename);
      setStatus('MRI inspection completed. The source file was processed temporarily and not added to the NEUROWEAVE vault.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to inspect this MRI file.');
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
          <p>Inspect a 3D NIfTI volume, one DICOM image or a ZIP containing a single DICOM MR series. Three orthogonal central-slice previews are generated.</p>
        </div>
        <span className={styles.method}>3-plane preview</span>
      </div>

      <form className={styles.form} onSubmit={submit}>
        <label className={styles.fileField}>
          <span>MRI source file</span>
          <input
            type="file"
            accept=".nii,.nii.gz,.dcm,.zip,application/zip,application/octet-stream"
            onChange={event => {
              setFile(event.target.files?.[0] ?? null);
              setInspection(null);
              setError('');
              setStatus('');
            }}
          />
          <small>{file ? file.name + ' · ' + (file.size / 1024).toFixed(1) + ' KB' : 'NIfTI / DICOM / DICOM ZIP · up to 20 MB'}</small>
        </label>
        <button className={styles.submit} type="submit" disabled={busy || !file}>
          {busy ? 'Inspecting volume…' : 'Inspect MRI file'}
        </button>
      </form>

      <div className={styles.guidance}>
        <b>ZIP rule:</b> include one MR DICOM series only. Archive members are read without extracting paths to disk. Patient identifiers and free-text header fields are not returned.
      </div>

      {!apiBase && <p className={styles.warning}>Backend is not connected in this build. Configure NEXT_PUBLIC_API_URL and redeploy the frontend.</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {status && <p className={styles.success} role="status">{status}</p>}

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
                      Central {axis} slice · index {view.slice_index + 1} · not for diagnosis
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
