'use client';

import EegSignalLab from "./eeg-signal-lab";
import EegCsvAnalyzer from "./eeg-csv-analyzer";
import MriInspector from "./mri-inspector";
import BloodReportInspector from "./blood-report-inspector";
import MedicalVault from "./medical-vault";
import { useState } from 'react';
import {
  Activity, CheckCircle2, FileText, Info, Scan, ShieldCheck, UploadCloud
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

export default function ModuleWorkspace(props: Props) {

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
          <span><b>Research mode:</b> the waveform is synthetic. The CSV/EDF analyzer below sends a selected recording to your authenticated backend for temporary processing; the source file is not saved to the NEUROWEAVE file store. Use the dedicated EEG form below; there is no separate browser-only file queue.</span>
        ) : isMri ? (
          <span><b>MRI research mode:</b> the inspector below sends one NIfTI volume, DICOM image or single-series DICOM ZIP to your authenticated backend for temporary metadata and slice-preview generation. The source is not saved; select the source in the MRI inspector below.</span>
        ) : isBlood ? (
          <span><b>Blood research mode:</b> the sample table is fictional. The PDF extractor below sends a selected text-based report to the authenticated backend for temporary extraction; it is not saved to the vault. select the PDF in the report extractor below.</span>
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
              <h2>{isVault ? 'Private file storage' : isEeg ? 'EEG recording input' : isMri ? 'MRI scan input' : 'Laboratory PDF input'}</h2>
              <p>{isVault ? 'Use the authenticated Vault panel below to store and manage files.' : isEeg ? 'Choose one supported recording in the EEG analyzer below.' : isMri ? 'Choose one supported NIfTI or DICOM file in the MRI inspector below.' : 'Choose one PDF report in the laboratory extractor below.'}</p>
            </div>
          </div>
          <div className="drop-zone" aria-label="Dedicated file handling guidance">
            <UploadCloud size={27} />
            <b>{isVault ? 'Private upload' : isEeg ? 'Run EEG analysis' : isMri ? 'Inspect MRI file' : 'Extract lab results'}</b>
            <span>{isVault ? 'Owner-only storage and file management' : 'Use the dedicated form further down this page'}</span>
            <small>{props.formats.join(' · ')}</small>
          </div>
          <div className="privacy-note">
            <ShieldCheck size={15} />
            <span>{isVault ? 'Files are stored only when durable private storage is enabled.' : 'This is guidance only; the dedicated form below handles the actual file and backend request.'}</span>
          </div>
        </section>

        <section className="workspace-card analysis-card">
          <div className="card-heading">
            <div className="card-icon">
              {isEeg ? <Activity size={18} /> : isMri ? <Scan size={18} /> : <FileText size={18} />}
            </div>
            <div>
              <h2>{isEeg ? 'Signal preview' : isMri ? 'Imaging preview status' : isBlood ? 'Example report values' : 'Vault overview'}</h2>
              <p>
                {isEeg ? 'Illustrative waveform — not a recorded EEG.' :
                  isMri ? 'No scan loaded yet. The MRI inspector below generates axial, coronal and sagittal previews from a supported file.' :
                    isBlood ? 'Fictional values for interface testing only.' :
                      'A safe starting point for document organization.'}
              </p>
            </div>
          </div>

          {isEeg && <EegSignalLab />}

          {isMri && (
            <div className="vault-benefits">
              <div><CheckCircle2 size={17} /><span><b>No scan loaded</b><small>Choose a .nii, .nii.gz, .dcm or single-series DICOM ZIP below.</small></span></div>
              <div><CheckCircle2 size={17} /><span><b>3-plane preview</b><small>The MRI inspector returns axial, coronal and sagittal central slices.</small></span></div>
              <div><CheckCircle2 size={17} /><span><b>Temporary processing</b><small>Source images are not automatically stored in the Vault.</small></span></div>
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
