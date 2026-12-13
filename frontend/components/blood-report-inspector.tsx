'use client';

import { useState, type FormEvent } from 'react';
import styles from './blood-report-inspector.module.css';
import BackendStatus from './backend-status';

type BloodMarker = {
  marker: string;
  reported_name: string;
  value: number;
  reported_value: string;
  unit: string | null;
  reference_interval: { lower: number; upper: number } | null;
  reported_flag: string | null;
  source_page: number;
  extraction_method?: 'text' | 'ocr';
  ocr_confidence?: number;
  human_review_required?: boolean;
};

type BloodExtraction = {
  processor_version: string;
  source_format: string;
  document_pages: number;
  text_pages: number;
  ocr_requested?: boolean;
  ocr_pages_processed?: number;
  extracted_result_count: number;
  markers: BloodMarker[];
  notes: string[];
};

type ApiSuccess = { filename: string; extraction: BloodExtraction };
type ApiError = { detail?: string };
type CsrfResponse = { csrf_token: string };

const apiBase = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/$/, '');

export default function BloodReportInspector() {
  const [file, setFile] = useState<File | null>(null);
  const [useOcr, setUseOcr] = useState(false);
  const [extraction, setExtraction] = useState<BloodExtraction | null>(null);
  const [filename, setFilename] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setStatus('');
    setExtraction(null);

    if (!apiBase) {
      setError('The live backend is not configured. Deploy the API, set NEXT_PUBLIC_API_URL to its HTTPS /api/v1 address, and rebuild the frontend.');
      return;
    }
    if (!file) {
      setError('Choose a PDF laboratory report first.');
      return;
    }
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError('This extraction workflow accepts PDF reports only.');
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
            ? 'Sign in from the Account page before extracting a report.'
            : 'Could not verify your session. Please sign in again.',
        );
      }
      const csrf = (await csrfResponse.json()) as CsrfResponse;
      const body = new FormData();
      body.append('file', file);
      body.append('use_ocr', String(useOcr));

      const response = await fetch(apiBase + '/blood/extract', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-CSRF-Token': csrf.csrf_token },
        body,
      });
      const payload = (await response.json().catch(() => ({}))) as ApiSuccess & ApiError;
      if (!response.ok) {
        throw new Error(payload.detail || ('Report extraction failed (HTTP ' + response.status + ').'));
      }

      setExtraction(payload.extraction);
      setFilename(payload.filename);
      setStatus((useOcr ? 'OCR-assisted extraction completed; manually verify every value. ' : 'Text extraction completed. ') + 'The original PDF was not saved to the NEUROWEAVE vault.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to extract this report.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.panel} aria-labelledby="blood-extractor-title">
      <div className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>PDF TEXT + OPTIONAL OCR · HUMAN REVIEW REQUIRED</span>
          <h2 id="blood-extractor-title">Laboratory report extractor</h2>
          <p>Extract supported numeric results with their original units, reported reference intervals and source page numbers.</p>
        </div>
        <span className={styles.method}>OCR optional</span>
      </div>

      <form className={styles.form} onSubmit={submit}>
        <label className={styles.fileField}>
          <span>Laboratory report PDF</span>
          <input
            type="file"
            accept=".pdf,application/pdf"
            onChange={event => {
              setFile(event.target.files?.[0] ?? null);
              setExtraction(null);
              setError('');
              setStatus('');
            }}
          />
          <small>{file ? file.name + ' · ' + (file.size / 1024).toFixed(1) + ' KB' : 'PDF only · up to 20 MB · maximum 50 pages'}</small>
        </label>
        <label className={styles.ocrOption}>
          <input type="checkbox" checked={useOcr} onChange={event => setUseOcr(event.target.checked)} />
          <span>Try OCR on scanned/image-only pages (backend OCR must be enabled and Tesseract installed; maximum 20 pages).</span>
        </label>
        <button className={styles.submit} type="submit" disabled={busy || !file}>
          {busy ? 'Extracting report…' : 'Extract lab results'}
        </button>
      </form>

      <div className={styles.guidance}>
        <b>Privacy + provenance:</b> by default, supported marker rows are extracted from selectable PDF text only. Optional OCR is restricted to pages with no selectable text. Each result keeps its source page; OCR results include confidence and require manual verification.
      </div>

      <BackendStatus feature="research" />
      {error && <p className={styles.error} role="alert">{error}</p>}
      {status && <p className={styles.success} role="status">{status}</p>}

      {extraction && (
        <div className={styles.results}>
          <div className={styles.resultTop}>
            <div>
              <span className={styles.eyebrow}>EXTRACTION RESULT · {extraction.source_format}</span>
              <h3>{filename}</h3>
            </div>
            <span className={styles.version}>{extraction.extracted_result_count} results</span>
          </div>

          <div className={styles.metrics}>
            <div><small>DOCUMENT PAGES</small><b>{extraction.document_pages}</b></div>
            <div><small>TEXT PAGES</small><b>{extraction.text_pages}</b></div>
            <div><small>RESULT ROWS</small><b>{extraction.extracted_result_count}</b></div>
          </div>

          {extraction.markers.length > 0 ? (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Marker</th>
                    <th>Value</th>
                    <th>Unit</th>
                    <th>Source reference interval</th>
                    <th>Reported flag</th>
                    <th>Page</th>
                  </tr>
                </thead>
                <tbody>
                  {extraction.markers.map((marker, index) => (
                    <tr key={marker.marker + '-' + marker.source_page + '-' + index}>
                      <td>
                        <b>{marker.marker.replaceAll('_', ' ')}</b>
                        <small>{marker.reported_name} · {marker.extraction_method === 'ocr' ? 'OCR ' + (marker.ocr_confidence ?? 0) + '% confidence' : 'PDF text'}</small>
                      </td>
                      <td>{marker.reported_value}</td>
                      <td>{marker.unit || 'Not stated'}</td>
                      <td>
                        {marker.reference_interval
                          ? marker.reference_interval.lower + ' – ' + marker.reference_interval.upper
                          : 'Not stated'}
                      </td>
                      <td>{marker.reported_flag || 'Not stated'}</td>
                      <td>{marker.source_page}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={styles.warning}>
              No supported numeric result rows were confidently extracted. The file may be scanned, image-only or use an unsupported table layout.
            </p>
          )}

          {extraction.notes.map(note => <p className={styles.note} key={note}>{note}</p>)}
        </div>
      )}

      <p className={styles.disclaimer}>
        Extraction is not validation. Verify every value, unit and reference interval against the original laboratory report. No clinical status, diagnosis or treatment advice is generated.
      </p>
    </section>
  );
}
