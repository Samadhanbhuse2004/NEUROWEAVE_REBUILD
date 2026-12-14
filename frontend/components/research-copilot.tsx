'use client';

import { API_BASE_URL } from '@/lib/api';
import { useEffect, useState, type FormEvent } from 'react';
import { Bot, RefreshCw, Search, ShieldCheck, ExternalLink } from 'lucide-react';
import styles from './research-copilot.module.css';

type VaultFile = {
  id: number;
  original_name: string;
  mime_type: string;
  size_bytes: number;
};
type EvidenceReference = {
  file_id: number;
  source_type: string;
  kind: 'pdf_page' | 'eeg_channel_feature' | 'mri_metadata';
  page?: number;
  field?: string;
  channel_reference?: string;
  feature?: string;
};
type Evidence = {
  file_id: number;
  source_type: string;
  sample_rate_hz?: number;
  sample_count?: number;
  duration_seconds?: number;
  channels?: Array<{
    channel_reference: string;
    bands: Record<string, { relative_percent: number | null; resolvable: boolean }>;
    standard_deviation?: number;
    peak_to_peak?: number;
    quality_flags: string[];
  }>;
  markers?: Array<{
    marker: string;
    value: number;
    reported_value: string;
    unit: string | null;
    reference_interval: { lower: number; upper: number } | null;
    reported_flag: string | null;
    source_page: number;
  }>;
  dimensions_voxels?: number[];
  voxel_spacing_mm?: number[];
  voxel_count?: number;
  slice_count?: number;
  modality?: string | null;
  intensity_percentile_range?: number[] | null;
};
type ProofClaim = {
  claim_id: string;
  text: string;
  provenance: 'source_fact' | 'computed_measurement' | 'model_explanation';
  support_status: 'reference_validated';
  evidence_refs: EvidenceReference[];
};
type ProofThreads = {
  schema_version: string;
  validation_status: string;
  claims: ProofClaim[];
  unlinked_count: number;
  limitations: string[];
};
type EvidenceConflict = {
  kind: string;
  marker: string;
  message: string;
  evidence_refs: EvidenceReference[];
};
type CopilotResult = {
  question: string;
  model_status: string;
  model: string | null;
  model_provider?: string | null;
  answer: string | null;
  message: string | null;
  processing_disclosure?: string | null;
  proof_threads?: ProofThreads;
  conflicts?: EvidenceConflict[];
  citation_check: {
    status: string;
    references: Array<{ file_id: number; page: number | null }>;
    invalid_references: Array<{ file_id: number; page: number | null }>;
  };
  evidence: Evidence[];
  warnings: string[];
  clinical_boundary: string;
};
type ApiError = { detail?: string };
type CsrfResponse = { csrf_token: string };

const apiBase = API_BASE_URL;

function formatSize(bytes: number) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function slug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function locatorId(reference: EvidenceReference) {
  if (reference.kind === 'pdf_page') {
    return 'evidence-' + reference.file_id + '-page-' + reference.page + '-' + slug(reference.field || '');
  }
  if (reference.kind === 'eeg_channel_feature') {
    return 'evidence-' + reference.file_id + '-channel-' + slug(reference.channel_reference || '') + '-' + slug(reference.feature || '');
  }
  return 'evidence-' + reference.file_id;
}

export default function ResearchCopilot() {
  const [files, setFiles] = useState<VaultFile[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [question, setQuestion] = useState('');
  const [sampleRate, setSampleRate] = useState('256');
  const [allowAIProcessing, setAllowAIProcessing] = useState(false);
  const [result, setResult] = useState<CopilotResult | null>(null);
  const [loadingFiles, setLoadingFiles] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadFiles() {
    if (!apiBase) {
      setLoadingFiles(false);
      setError('Backend URL is not configured. Set NEXT_PUBLIC_API_URL and rebuild the frontend.');
      return;
    }
    setLoadingFiles(true);
    try {
      const response = await fetch(apiBase + '/uploads', {
        credentials: 'include',
        cache: 'no-store',
      });
      const payload = (await response.json().catch(() => ({}))) as { files?: VaultFile[] } & ApiError;
      if (!response.ok) {
        throw new Error(response.status === 401
          ? 'Sign in from the Account page to use your private research sources.'
          : payload.detail || 'Could not load private files.');
      }
      setFiles(payload.files || []);
      setSelectedIds(current => current.filter(id => (payload.files || []).some(file => file.id === id)));
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load private files.');
    } finally {
      setLoadingFiles(false);
    }
  }

  useEffect(() => {
    void loadFiles();
  }, []);

  function toggleFile(id: number) {
    setSelectedIds(current =>
      current.includes(id) ? current.filter(item => item !== id) : [...current, id].slice(0, 10),
    );
    setResult(null);
    setError('');
    setNotice('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    setResult(null);

    if (!apiBase) {
      setError('Backend URL is not configured.');
      return;
    }
    if (!question.trim() || question.trim().length < 3) {
      setError('Enter a research question with at least 3 characters.');
      return;
    }
    if (selectedIds.length === 0) {
      setError('Select at least one file from your private vault.');
      return;
    }
    if (selectedIds.length > 10) {
      setError('Select no more than 10 files at a time.');
      return;
    }

    const hasCsv = files.some(file =>
      selectedIds.includes(file.id) && file.original_name.toLowerCase().endsWith('.csv'),
    );
    const parsedRate = Number(sampleRate);
    if (hasCsv && (!Number.isFinite(parsedRate) || parsedRate < 2 || parsedRate > 4096)) {
      setError('EEG CSV sampling rate must be between 2 and 4096 Hz.');
      return;
    }

    const consentForThisRequest = allowAIProcessing;
    setAllowAIProcessing(false);
    setBusy(true);
    try {
      const csrfResponse = await fetch(apiBase + '/auth/csrf', {
        credentials: 'include',
        cache: 'no-store',
      });
      const csrfPayload = (await csrfResponse.json().catch(() => ({}))) as CsrfResponse & ApiError;
      if (!csrfResponse.ok || !csrfPayload.csrf_token) {
        throw new Error(csrfPayload.detail || 'Your session is missing or expired. Sign in again.');
      }

      const response = await fetch(apiBase + '/research/ask', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfPayload.csrf_token,
        },
        body: JSON.stringify({
          question: question.trim(),
          file_ids: selectedIds,
          ...(hasCsv ? { sample_rate_hz: parsedRate } : {}),
          allow_ai_processing: consentForThisRequest,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as CopilotResult & ApiError;
      if (!response.ok) {
        throw new Error(payload.detail || ('Research request failed (HTTP ' + response.status + ').'));
      }
      setResult(payload);
      if (payload.model_status === 'consent_required') {
        setNotice('Evidence retrieval succeeded. No AI request was made because optional AI consent was not selected.');
      } else if (payload.model_status === 'not_configured') {
        setNotice('Evidence retrieval succeeded. Configure AI_API_BASE_URL and AI_API_KEY, or a private Ollama service, to enable structured AI claims.');
      } else if (payload.model_status === 'unavailable') {
        setNotice('Evidence retrieval succeeded, but the configured AI service is currently unavailable.');
      } else if (payload.model_status === 'invalid_response') {
        setNotice('The model output did not pass Proof Threads validation. Unsupported AI claims were not displayed.');
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to complete this research query.');
    } finally {
      setBusy(false);
    }
  }

  function sourceName(fileId: number) {
    return files.find(file => file.id === fileId)?.original_name || ('Vault file #' + fileId);
  }

  function openEvidence(reference: EvidenceReference) {
    const exactTarget = document.getElementById(locatorId(reference));
    const fallbackTarget = document.getElementById('evidence-' + reference.file_id);
    const target = exactTarget || fallbackTarget;
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.focus({ preventScroll: true });
    }
  }

  return (
    <section className={styles.panel} aria-labelledby="research-copilot-title">
      <div className={styles.heading}>
        <div className={styles.icon}><Bot size={18} /></div>
        <div className={styles.headingCopy}>
          <span className={styles.eyebrow}>EVIDENCE-FIRST · PROOF THREADS</span>
          <h2 id="research-copilot-title">Research Copilot</h2>
          <p>Ask questions about your selected private EEG, MRI and laboratory sources. Each supported statement links to its source item.</p>
        </div>
        <button className={styles.refresh} type="button" onClick={() => void loadFiles()} disabled={loadingFiles || busy} aria-label="Refresh private sources">
          <RefreshCw size={14} />
        </button>
      </div>

      <form onSubmit={submit} className={styles.form}>
        <fieldset className={styles.sources}>
          <legend>Choose private evidence sources (up to 10)</legend>
          {loadingFiles ? (
            <p className={styles.empty}>Loading private vault…</p>
          ) : files.length === 0 ? (
            <p className={styles.empty}>No private files found. Upload de-identified research files in the Medical Vault first.</p>
          ) : (
            <div className={styles.sourceList}>
              {files.map(file => (
                <label className={styles.source} key={file.id}>
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(file.id)}
                    onChange={() => toggleFile(file.id)}
                    disabled={!selectedIds.includes(file.id) && selectedIds.length >= 10}
                  />
                  <span className={styles.sourceText}>
                    <b>{file.original_name}</b>
                    <small>{formatSize(file.size_bytes)} · {file.mime_type}</small>
                  </span>
                </label>
              ))}
            </div>
          )}
        </fieldset>

        {files.some(file => selectedIds.includes(file.id) && file.original_name.toLowerCase().endsWith('.csv')) && (
          <label className={styles.rate}>
            <span>EEG CSV sampling rate (Hz)</span>
            <input
              type="number"
              min="2"
              max="4096"
              step="any"
              value={sampleRate}
              onChange={event => setSampleRate(event.target.value)}
            />
          </label>
        )}

        <label className={styles.question}>
          <span>Your research question</span>
          <textarea
            value={question}
            onChange={event => setQuestion(event.target.value)}
            maxLength={1200}
            rows={3}
            placeholder="Example: Summarize the extracted hemoglobin value and show the report page that contains it."
          />
          <small>{question.length}/1200</small>
        </label>

        <label className={styles.consent}>
          <input
            type="checkbox"
            checked={allowAIProcessing}
            onChange={event => setAllowAIProcessing(event.target.checked)}
          />
          <span>
            <b>Allow AI processing for this request (optional)</b>
            <small>
              I consent to sending my question and de-identified extracted evidence to the configured AI endpoint.
              Raw EEG, MRI and PDF files are not sent. The endpoint may be a third-party service; review its privacy
              and retention terms. Leave unchecked to retrieve evidence without calling AI.
            </small>
          </span>
        </label>

        <button className={styles.submit} type="submit" disabled={busy || loadingFiles || files.length === 0}>
          <Search size={14} /> {busy ? 'Retrieving evidence…' : 'Retrieve evidence & ask copilot'}
        </button>
      </form>

      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}

      {result && (
        <div className={styles.results}>
          <div className={styles.resultHeader}>
            <div>
              <span className={styles.eyebrow}>RESEARCH RESPONSE</span>
              <h3>{result.model ? 'Model: ' + result.model : 'Structured evidence retrieval'}</h3>
              {result.model_provider && <small className={styles.provider}>Provider: {result.model_provider.replaceAll('_', ' ')}</small>}
            </div>
            <span className={styles.state}>{result.model_status.replaceAll('_', ' ')}</span>
          </div>

          {result.proof_threads?.claims?.length ? (
            <section className={styles.proofSection} aria-labelledby="proof-threads-heading">
              <div className={styles.sectionTitle}>
                <b id="proof-threads-heading">Proof Threads</b>
                <span>{result.proof_threads.claims.length} supported claims</span>
              </div>
              <p className={styles.proofIntro}>
                Each statement below has at least one source locator validated by the backend. This does not establish medical correctness.
              </p>
              {result.proof_threads.claims.map(claim => (
                <article className={styles.proofClaim} key={claim.claim_id}>
                  <p>{claim.text}</p>
                  <div className={styles.claimMeta}>
                    <span>{claim.provenance.replaceAll('_', ' ')}</span>
                    <span>Reference validated</span>
                  </div>
                  <div className={styles.referenceList} aria-label="Evidence sources">
                    {claim.evidence_refs.map((reference, index) => (
                      <button
                        className={styles.referenceButton}
                        type="button"
                        key={claim.claim_id + '-' + index}
                        onClick={() => openEvidence(reference)}
                      >
                        <ExternalLink size={12} />
                        {sourceName(reference.file_id)}
                        {reference.kind === 'pdf_page'
                          ? ' · page ' + reference.page + ' · ' + reference.field
                          : reference.kind === 'eeg_channel_feature'
                            ? ' · ' + reference.channel_reference + ' · ' + reference.feature
                            : ' · MRI metadata · ' + reference.field}
                      </button>
                    ))}
                  </div>
                </article>
              ))}
              {result.proof_threads.unlinked_count > 0 && (
                <p className={styles.notice}>
                  {result.proof_threads.unlinked_count} unsupported statement(s) were omitted because their source references were missing or invalid.
                </p>
              )}
            </section>
          ) : result.answer ? (
            <div className={styles.answer}>{result.answer}</div>
          ) : (
            <p className={styles.notice}>{result.message || 'No validated AI-generated claim was returned.'}</p>
          )}

          {result.conflicts && result.conflicts.length > 0 && (
            <section className={styles.conflictSection} aria-labelledby="conflict-heading">
              <div className={styles.sectionTitle}>
                <b id="conflict-heading">Evidence requiring review</b>
                <span>{result.conflicts.length} flag(s)</span>
              </div>
              <p className={styles.proofIntro}>These are deterministic extraction mismatches, not a decision about which report is correct.</p>
              {result.conflicts.map((conflict, index) => (
                <article className={styles.conflict} key={conflict.kind + '-' + index}>
                  <b>{conflict.marker} · {conflict.kind.replaceAll('_', ' ')}</b>
                  <p>{conflict.message}</p>
                  <div className={styles.referenceList}>
                    {conflict.evidence_refs.map((reference, refIndex) => (
                      <button
                        className={styles.referenceButton}
                        type="button"
                        key={conflict.kind + '-' + index + '-' + refIndex}
                        onClick={() => openEvidence(reference)}
                      >
                        <ExternalLink size={12} />
                        {sourceName(reference.file_id)} · page {reference.page}
                      </button>
                    ))}
                  </div>
                </article>
              ))}
            </section>
          )}

          {result.proof_threads?.limitations && result.proof_threads.limitations.length > 0 && (
            <section className={styles.limitations} aria-labelledby="limitations-heading">
              <b id="limitations-heading">What NEUROWEAVE Cannot Determine</b>
              <ul>
                {result.proof_threads.limitations.map((limitation, index) => <li key={index}>{limitation}</li>)}
              </ul>
            </section>
          )}

          {result.processing_disclosure && (
            <p className={styles.disclosure}>{result.processing_disclosure}</p>
          )}

          <div className={styles.evidenceHeading}>
            <b>Retrieved evidence</b>
            <span>{result.evidence.length} source summaries</span>
          </div>
          {result.evidence.map((item, index) => (
            <article className={styles.evidence} id={'evidence-' + item.file_id} tabIndex={-1} key={item.file_id + '-' + index}>
              <b>{sourceName(item.file_id)}</b>
              <small>{item.source_type.replaceAll('_', ' ')}</small>
              {item.markers?.map((marker, markerIndex) => (
                <p
                  id={'evidence-' + item.file_id + '-page-' + marker.source_page + '-' + slug(marker.marker)}
                  tabIndex={-1}
                  className={styles.sourceTarget}
                  key={marker.marker + '-' + markerIndex}
                >
                  {marker.marker.replaceAll('_', ' ')}: {marker.reported_value} {marker.unit || '(unit not stated)'}
                  {marker.reference_interval
                    ? ' · source range ' + marker.reference_interval.lower + '–' + marker.reference_interval.upper
                    : ''}
                  {' · page ' + marker.source_page}
                </p>
              ))}
              {item.channels?.map((channel, channelIndex) => (
                <div className={styles.channelEvidence} key={channel.channel_reference + '-' + channelIndex}>
                  <b>{channel.channel_reference}</b>
                  {Object.entries(channel.bands).map(([name, value]) => (
                    <p
                      id={'evidence-' + item.file_id + '-channel-' + slug(channel.channel_reference) + '-' + slug(name)}
                      tabIndex={-1}
                      className={styles.sourceTarget}
                      key={name}
                    >
                      {name}: {value.resolvable && value.relative_percent != null ? value.relative_percent.toFixed(1) + '%' : 'Not resolvable from this recording'}
                    </p>
                  ))}
                  {channel.quality_flags.length > 0 && <small>Quality flags: {channel.quality_flags.join(', ')}</small>}
                </div>
              ))}
              {item.dimensions_voxels && (
                <p>MRI technical metadata: {item.dimensions_voxels.join(' × ')} voxels · {item.voxel_spacing_mm?.join(' × ')} mm spacing · {item.slice_count} slices</p>
              )}
            </article>
          ))}
          {result.warnings.map((warning, index) => <p className={styles.warning} key={index}>{warning}</p>)}
          <p className={styles.disclaimer}>{result.clinical_boundary}</p>
        </div>
      )}

      <p className={styles.disclaimer}>
        <ShieldCheck size={13} /> NEUROWEAVE is a research and educational tool, not a medical device. Reference validation is not clinical verification. No diagnosis, prognosis, seizure prediction or treatment recommendation is provided.
      </p>
    </section>
  );
}
