'use client';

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
  const [windowSize, setWindowSize] = useState(10);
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
        <span><b>Demo mode:</b> sample values are synthetic. Selected files stay in this browser session only; this screen does not upload or store medical records.</span>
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
              <h2>{isVault ? 'Add to your file queue' : 'Load a local file'}</h2>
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
                  isMri ? 'Viewer integration is the next engineering milestone.' :
                    isBlood ? 'Fictional values for interface testing only.' :
                      'A safe starting point for document organization.'}
              </p>
            </div>
          </div>

          {isEeg && (
            <div className="signal-demo">
              <div className="signal-labels"><span>Fp1–F7</span><span>Fp2–F8</span><span>C3–P3</span><span>Time →</span></div>
              <svg viewBox="0 0 720 240" role="img" aria-label="Illustrative EEG waveform with three sample channels">
                <path d="M0 38 H720 M0 115 H720 M0 192 H720" className="chart-grid" />
                <path d="M0 38 L20 36 L34 40 L48 35 L62 39 L78 21 L90 55 L105 37 L123 39 L140 34 L156 40 L173 37 L190 29 L205 47 L222 36 L240 39 L258 34 L278 39 L295 37 L312 18 L326 61 L341 36 L360 39 L379 34 L398 40 L417 37 L436 27 L450 49 L466 36 L484 39 L502 35 L520 40 L538 37 L556 20 L570 56 L586 36 L604 39 L622 34 L640 40 L658 37 L676 28 L690 47 L720 38" className="wave-line wave-one" />
                <path d="M0 115 L20 113 L34 118 L48 112 L62 116 L78 99 L90 130 L105 114 L123 116 L140 111 L156 117 L173 114 L190 106 L205 123 L222 113 L240 116 L258 111 L278 116 L295 114 L312 95 L326 138 L341 113 L360 116 L379 111 L398 117 L417 114 L436 104 L450 126 L466 113 L484 116 L502 112 L520 117 L538 114 L556 97 L570 132 L586 113 L604 116 L622 111 L640 117 L658 114 L676 105 L690 124 L720 115" className="wave-line wave-two" />
                <path d="M0 192 L20 190 L34 195 L48 189 L62 193 L78 176 L90 207 L105 191 L123 193 L140 188 L156 194 L173 191 L190 183 L205 200 L222 190 L240 193 L258 188 L278 193 L295 191 L312 172 L326 215 L341 190 L360 193 L379 188 L398 194 L417 191 L436 181 L450 203 L466 190 L484 193 L502 189 L520 194 L538 191 L556 174 L570 209 L586 190 L604 193 L622 188 L640 194 L658 191 L676 182 L690 201 L720 192" className="wave-line wave-three" />
              </svg>
              <div className="signal-legend">
                <span><i className="legend-a" /> Channel 1</span>
                <span><i className="legend-b" /> Channel 2</span>
                <span><i className="legend-c" /> Channel 3</span>
              </div>
              <label className="control-row">
                <span>Visible window</span><b>{windowSize} seconds</b>
                <input type="range" min="5" max="30" value={windowSize} onChange={event => setWindowSize(Number(event.target.value))} />
              </label>
            </div>
          )}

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
