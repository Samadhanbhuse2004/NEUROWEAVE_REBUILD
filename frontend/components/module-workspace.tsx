'use client';

import EegSignalLab from "./eeg-signal-lab";
import EegCsvAnalyzer from "./eeg-csv-analyzer";
import MriInspector from "./mri-inspector";
import BloodReportInspector from "./blood-report-inspector";
import MedicalVault from "./medical-vault";
import { useMemo, useState, type ChangeEvent } from 'react';
import {
  Activity, CheckCircle2, FileImage, FileText, Info,
  Scan, ShieldCheck, Trash2, UploadCloud
} from 'lucide-react';

type Kind = 'eeg' | 'mri' | 'blood' | 'vault';
type Metric = { label: string; value: string; note: string };
type Props = {
  kind: Kind;
  eyebrow: string;
  title: string;
  description: string;
  accept: string;
  formats: string[];
  metrics: Metric[];
};

const sampleBlood = [
  { name: 'Hemoglobin', value: '13.8', unit: 'g/dL', range: '13.0–17.0*' },
  { name: 'Fasting glucose', value: '92', unit: 'mg/dL', range: '70–99*' },
  { name: 'Sodium', value: '139', unit: 'mmol/L', range: '135–145*' },
  { name: 'Platelets', value: '2.4', unit: 'lakh/µL', range: '1.5–4.5*' },
];

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ModuleWorkspace(props: Props) {
  const [files, setFiles] = useState<File[]>([]);
  const [slice, setSlice] = useState(18);
  const [notice, setNotice] = useState('');

  const totalSize = useMemo(
    () => files.reduce((sum, file) => sum + file.size, 0),
    [files]
  );

  function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const incoming = Array.from(event.target.files ?? []);
    if (incoming.length) {
      setFiles(current => [...current, ...incoming].slice(0, 10));
      setNotice('Files added to this browser preview. Nothing has been uploaded.');
    }
    event.target.value = '';
  }

  function removeFile(index: number) {
    setFiles(current => current.filter((_, fileIndex) => fileIndex !== index));
  }

  const isEeg = props.kind === 'eeg';
  const isMri = props.kind === 'mri';
  const isBlood = props.kind === 'blood';
  const isVault = props.kind === 'vault';

  return (
    <div className="workspace-page">
      <div className="module-topline">
        <div>
          <div className="eyebrow">{props.eyebrow}</div>
          <h1 className="page-title">{props.title}</h1>
          <p className="page-intro">{props.description}</p>
        </div>
        <div className="demo-status"><span className="status-dot" /> PROTOTYPE WORKSPACE</div>
      </div>

      <div className="demo-banner">
        <Info size={16} />
        {isEeg ? (
          <span><b>Research mode:</b> the waveform is synthetic. The CSV/EDF analyzer below sends a selected recording to your authenticated backend for temporary processing; the source file is not saved to the NEUROWEAVE file store. The separate file queue remains local.</span>
        ) : isMri ? (
          <span><b>MRI research mode:</b> the inspector below sends one NIfTI volume, DICOM image or single-series DICOM ZIP to your authenticated backend for temporary metadata and slice-preview generation. The source is not saved; the separate file queue remains local.</span>
        ) : isBlood ? (
          <span><b>Blood research mode:</b> the sample table is fictional. The PDF extractor below sends a selected text-based report to the authenticated backend for temporary extraction; it is not saved to the vault. The separate file queue stays local.</span>
        ) : isVault ? (
          <span><b>Private vault:</b> uploaded files are stored in the authenticated backend's private directory. Listing, download and deletion are restricted to the signed-in owner. No file is published to the static website.</span>
        ) : (
          <span><b>Demo mode:</b> sample values are synthetic. Selected files stay in this browser session only; this screen does not upload or store medical records.</span>
        )}
      </div>

      <section className="module-metrics">
        {props.metrics.map(metric => (
          <article className="metric-card" key={metric.label}>
            <span>{metric.label}</span>
            <strong>{metric.value}</strong>
            <small>{metric.note}</small>
          </article>
        ))}
      </section>

      <div className="module-grid-layout">
        <section className="workspace-card upload-card">
          <div className="card-heading">
            <div className="card-icon"><UploadCloud size={18} /></div>
            <div>
              <h2>{isVault ? 'Optional local preview' : 'Load a local file'}</h2>
              <p>Choose supported files to preview their metadata.</p>
            </div>
          </div>

          <label className="drop-zone">
            <input type="file" accept={props.accept} multiple onChange={addFiles} />
            <UploadCloud size={27} />
            <b>Choose files</b>
            <span>or browse from this Mac</span>
            <small>{props.formats.join(' · ')}</small>
          </label>

          <div className="privacy-note">
            <ShieldCheck size={15} />
            <span>Local preview only · no network upload · cleared when this page is refreshed</span>
          </div>

          {notice && <p className="inline-notice" role="status">{notice}</p>}

          <div className="file-list-heading">
            <b>Selected files</b>
            <span>{files.length}/10</span>
          </div>

          {files.length === 0 ? (
            <div className="empty-files"><FileText size={19} /><span>No files selected yet</span></div>
          ) : (
            <div className="selected-files">
              {files.map((file, index) => (
                <div className="selected-file" key={`${file.name}-${file.lastModified}-${index}`}>
                  <div className="file-kind-icon">
                    {file.type.startsWith('image/') ? <FileImage size={17} /> : <FileText size={17} />}
                  </div>
                  <div className="file-meta">
                    <b title={file.name}>{file.name}</b>
                    <small>{formatBytes(file.size)} · {file.type || 'File type not reported'}</small>
                  </div>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Remove ${file.name}`}
                    onClick={() => removeFile(index)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              <div className="queue-total">Queue size <b>{formatBytes(totalSize)}</b></div>
            </div>
          )}
        </section>

        <section className="workspace-card analysis-card">
          <div className="card-heading">
            <div className="card-icon">
              {isEeg ? <Activity size={18} /> : isMri ? <Scan size={18} /> : <FileText size={18} />}
            </div>
            <div>
              <h2>{isEeg ? 'Signal preview' : isMri ? 'Slice navigator' : isBlood ? 'Example report values' : 'Vault overview'}</h2>
              <p>
                {isEeg ? 'Illustrative waveform — not a recorded EEG.' :
                  isMri ? 'Upload a scan in the MRI inspector below to generate a temporary central-slice preview.' :
                    isBlood ? 'Fictional values for interface testing only.' :
                      'A safe starting point for document organization.'}
              </p>
            </div>
          </div>

          {isEeg && <EegSignalLab />}

          {isMri && (
            <div className="mri-demo">
              <div className="mri-slice"><span>ILLUSTRATIVE VIEW ONLY</span><div className="mri-brain" /></div>
              <div className="slice-caption"><span>Axial orientation · sample navigation</span><b>Slice {slice} / 36</b></div>
              <label className="control-row">
                <span>Browse slices</span><b>{slice}</b>
                <input type="range" min="1" max="36" value={slice} onChange={event => setSlice(Number(event.target.value))} />
              </label>
              <div className="viewer-footnote">No patient scan is loaded. DICOM/NIfTI rendering and window-level controls will be integrated in a later phase.</div>
            </div>
          )}

          {isBlood && (
            <div className="blood-table-wrap">
              <table className="blood-table">
                <thead><tr><th>Marker</th><th>Value</th><th>Illustrative interval*</th></tr></thead>
                <tbody>
                  {sampleBlood.map(row => (
                    <tr key={row.name}>
                      <td><b>{row.name}</b><small>Synthetic sample</small></td>
                      <td>{row.value} <small>{row.unit}</small></td>
                      <td>{row.range}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="viewer-footnote">*Fictional demonstration intervals only. Real reference intervals must come from the source laboratory report and depend on the lab and patient context.</div>
            </div>
          )}

          {isVault && (
            <div className="vault-benefits">
              <div><CheckCircle2 size={17} /><span><b>Organize by test type</b><small>EEG, MRI, blood reports and prescriptions.</small></span></div>
              <div><CheckCircle2 size={17} /><span><b>Keep source context</b><small>Document date, issuing lab and report notes.</small></span></div>
              <div><CheckCircle2 size={17} /><span><b>Private by design</b><small>Authentication and protected storage are required before real uploads.</small></span></div>
            </div>
          )}
        </section>
      </div>

      {isEeg && <EegCsvAnalyzer />}
      {isMri && <MriInspector />}
      {isBlood && <BloodReportInspector />}
      {isVault && <MedicalVault />}

      <section className="workflow-strip">
        <div><span className="workflow-number">01</span><b>Import</b><small>Validate file and format</small></div>
        <div><span className="workflow-number">02</span><b>Inspect</b><small>Review source and metadata</small></div>
        <div><span className="workflow-number">03</span><b>Analyze</b><small>Run a documented pipeline</small></div>
        <div><span className="workflow-number">04</span><b>Review</b><small>Human verification and export</small></div>
      </section>

      <div className="medical-disclaimer">
        NEUROWEAVE is an educational research prototype, not a clinical device. It does not diagnose, predict seizures, or recommend treatment. Do not use real patient records in this prototype.
      </div>
    </div>
  );
}
