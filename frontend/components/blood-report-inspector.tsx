'use client';

import { API_BASE_URL, fetchWithTimeout } from '@/lib/api';
import { useEffect, useState, type FormEvent } from 'react';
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
type HealthResponse = { status?: string; ocr_enabled?: boolean };

const apiBase = API_BASE_URL;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 108_000;

function describeUploadError(reason: unknown): string {
  if (reason instanceof Error && reason.name === 'TimeoutError') {
    return 'PDF extraction exceeded the 108-second response window. The hosted API may be waking from idle; retry after the backend status is connected, or export only the laboratory-result pages as a searchable PDF.';
  }
  return reason instanceof Error ? reason.message : 'Unable to extract this report. Please try again.';
}

export default function BloodReportInspector() {
  const [file, setFile] = useState<File | null>(null);
  const [useOcr, setUseOcr] = useState(false);
  const [ocrState, setOcrState] = useState<'checking' | 'enabled' | 'disabled' | 'unavailable'>('checking');
  const [extraction, setExtraction] = useState<BloodExtraction | null>(null);
  const [filename, setFilename] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    fetchWithTimeout(
      apiBase + '/health',
      { credentials: 'include', cache: 'no-store', signal: controller.signal },
      75_000,
    )
      .then(async response => {
        if (!response.ok) throw new Error('Could not read backend feature status');
        return await response.json() as HealthResponse;
      })
      .then(health => {
        if (controller.signal.aborted) return;
        setOcrState(health.status === 'ok' && health.ocr_enabled === true ? 'enabled' : 'disabled');
      })
      .catch(() => {
        if (!controller.signal.aborted) setOcrState('unavailable');
      });

    return () => controller.abort();
  }, []);

  function selectFile(selected: File | null, input: HTMLInputElement) {
    setExtraction(null);
    setFilename('');
    setStatus('');

    if (!selected) {
      setFile(null);
      setError('');
      return;
    }

    if (!selected.name.toLowerCase().endsWith('.pdf')) {
      setFile(null);
      input.value = '';
      setError('This extractor accepts PDF laboratory reports only. For NIfTI or DICOM brain images, use MRI Research Lab.');
      return;
    }

    if (selected.size === 0) {
      setFile(null);
      input.value = '';
      setError('The selected PDF is empty. Choose a valid laboratory report.');
      return;
    }

    if (selected.size > MAX_FILE_BYTES) {
      setFile(null);
      input.value = '';
      setError('This PDF is larger than the 20 MB upload limit. Choose a smaller or compressed report.');
      return;
    }

    setFile(selected);
    setError('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setStatus('');
    setExtraction(null);

    if (!file) {
      setError('Choose one PDF laboratory report before starting extraction.');
      return;
    }
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError('This extractor accepts PDF laboratory reports only.');
      return;
    }
    if (useOcr && ocrState !== 'enabled') {
      setUseOcr(false);
      setError('Scanned-page OCR is not enabled on the backend. Switch to searchable-PDF text extraction or ask the server operator to enable OCR.');
      return;
    }

    setBusy(true);
    setStatus('Verifying your session and preparing PDF extraction…');

    try {
      const csrfResponse = await fetchWithTimeout(
        apiBase + '/auth/csrf',
        { credentials: 'include', cache: 'no-store' },
        75_000,
      );
      if (!csrfResponse.ok) {
        throw new Error(
          csrfResponse.status === 401
            ? 'Please sign in from the Account page before extracting a report.'
            : 'Could not verify your session. Please sign in again.',
        );
      }

      const csrf = (await csrfResponse.json()) as CsrfResponse;
      if (!csrf.csrf_token) throw new Error('The session check did not return a security token. Please sign in again.');

      const body = new FormData();
      body.append('file', file);
      body.append('use_ocr', String(useOcr));

      setStatus(useOcr
        ? 'Uploading the PDF and inspecting text plus eligible scanned pages…'
        : 'Uploading the PDF and extracting selectable text… Large reports or an idle API may take up to about two minutes. Keep this page open.');

      const response = await fetchWithTimeout(
        apiBase + '/blood/extract',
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
          throw new Error('The PDF exceeds the server upload limit. Choose a smaller report.');
        }
        if (response.status === 415) {
          throw new Error('The selected file is not a supported PDF report.');
        }
        if (response.status === 403 && useOcr) {
          throw new Error('The backend has OCR disabled. Retry with the OCR option turned off.');
        }
        if (response.status === 503) {
          throw new Error(payload.detail || 'PDF extraction is temporarily unavailable on the backend.');
        }
        if (response.status === 504) {
          throw new Error(payload.detail || 'The backend exceeded the PDF processing deadline. Try a shorter searchable PDF.');
        }
        throw new Error(payload.detail || 'Report extraction failed (HTTP ' + response.status + ').');
      }

      const result = payload.extraction;
      if (!result || !Array.isArray(result.markers) || !Array.isArray(result.notes)) {
        throw new Error('The backend returned an incomplete extraction response. Please retry the PDF.');
      }

      setExtraction(result);
      setFilename(payload.filename || file.name);
      setStatus(
        (useOcr ? 'OCR-assisted extraction completed; manually verify every value. ' : 'PDF text extraction completed. ') +
        'The original PDF was processed temporarily and was not saved to the NEUROWEAVE Vault.',
      );
    } catch (reason) {
      setStatus('');
      setError(describeUploadError(reason));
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
          <p>Extract supported numeric results while keeping their original units, source reference intervals and source page numbers.</p>
        </div>
        <span className={styles.method}>
          {ocrState === 'enabled' ? 'OCR available' : 'PDF text'}
        </span>
      </div>

      <form className={styles.form} onSubmit={submit}>
        <label className={styles.fileField}>
          <span>Laboratory report PDF</span>
          <input
            type="file"
            accept=".pdf,application/pdf"
            disabled={busy}
            onChange={event => selectFile(event.currentTarget.files?.[0] ?? null, event.currentTarget)}
          />
          <small>{file ? file.name + ' · ' + (file.size / 1024 / 1024).toFixed(2) + ' MB' : 'PDF only · up to 20 MB · maximum 50 pages'}</small>
        </label>

        {ocrState === 'enabled' ? (
          <label className={styles.ocrOption}>
            <input type="checkbox" checked={useOcr} disabled={busy} onChange={event => setUseOcr(event.target.checked)} />
            <span>Also read scanned/image-only pages (maximum 20 pages; OCR results need manual verification).</span>
          </label>
        ) : (
          <p className={styles.ocrNotice}>
            {ocrState === 'checking'
              ? 'Checking whether optional scanned-page OCR is enabled…'
              : ocrState === 'disabled'
                ? 'Scanned-page OCR is disabled on this server. Searchable PDF text extraction remains available.'
                : 'OCR availability could not be verified. OCR stays off; searchable PDF text extraction can still be used.'}
          </p>
        )}

        <button className={styles.submit} type="submit" disabled={busy || !file}>
          {busy ? 'Extracting PDF…' : 'Extract lab results'}
        </button>
      </form>

      <div className={styles.guidance}>
        <b>Privacy + provenance:</b> the default workflow reads selectable PDF text only. OCR, when enabled by the server, is limited to pages without selectable text. Each extracted row retains its source page; no missing unit or reference interval is inferred.
      </div>

      <BackendStatus feature="blood" />
      {error && <p className={styles.error} role="alert">{error}</p>}
      {status && <p className={styles.success} role="status" aria-live="polite">{status}</p>}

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
              No supported numeric result rows were confidently extracted. This PDF may be image-only, scanned, password-protected or use an unsupported table layout. With OCR disabled, image-only pages cannot be read.
            </p>
          )}

          {extraction.notes.map((note, index) => <p className={styles.note} key={index}>{note}</p>)}
        </div>
      )}

      <p className={styles.disclaimer}>
        Extraction is not validation. Verify every value, unit and reference interval against the original laboratory report. No clinical status, diagnosis or treatment advice is generated.
      </p>
    </section>
  );
}
