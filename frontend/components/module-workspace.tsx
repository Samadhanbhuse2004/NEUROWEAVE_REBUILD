'use client';

import EegSignalLab from "./eeg-signal-lab";
import EegCsvAnalyzer from "./eeg-csv-analyzer";
import MriInspector from "./mri-inspector";
import BloodReportInspector from "./blood-report-inspector";
import MedicalVault from "./medical-vault";
import ResearchSampleDemos from "./research-sample-demos";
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

const WORKFLOWS: Record<Kind, { title: string; detail: string }[]> = {
  eeg: [
    { title: 'Import', detail: 'Select a supported recording' },
    { title: 'Inspect', detail: 'Check channels and sampling' },
    { title: 'Analyze', detail: 'Run the documented pipeline' },
    { title: 'Review', detail: 'Verify plots and metrics' },
  ],
  mri: [
    { title: 'Import volume', detail: 'NIfTI or one MR DICOM series' },
    { title: 'Inspect', detail: 'Validate image and metadata' },
    { title: 'Preview', detail: 'Review three orthogonal slices' },
    { title: 'Verify', detail: 'Check dimensions and spacing' },
  ],
  blood: [
    { title: 'Select PDF', detail: 'Choose a laboratory report' },
    { title: 'Extract', detail: 'Read supported numeric rows' },
    { title: 'Trace source', detail: 'Check page, unit and interval' },
    { title: 'Confirm', detail: 'Manually verify every value' },
  ],
  vault: [
    { title: 'Upload', detail: 'Add a file to private storage' },
    { title: 'Organize', detail: 'Keep document context' },
    { title: 'Retrieve', detail: 'Download your own files' },
    { title: 'Delete', detail: 'Remove files securely' },
  ],
};

export default function ModuleWorkspace(props: Props) {
  const isEeg = props.kind === 'eeg';
  const isMri = props.kind === 'mri';
  const isBlood = props.kind === 'blood';
  const isVault = props.kind === 'vault';
  const showOverviewCards = isEeg || isVault;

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
          <span><b>Research mode:</b> the overview waveform is synthetic. The analyzer processes supported EEG files temporarily; source recordings are not saved to the Vault.</span>
        ) : isMri ? (
          <span><b>MRI research mode:</b> choose a NIfTI volume, one DICOM image, or a ZIP containing exactly one MR series. The inspector returns technical metadata and central-slice previews only; it does not interpret scans.</span>
        ) : isBlood ? (
          <span><b>Blood research mode:</b> choose a text-searchable laboratory PDF. Only supported numeric rows are extracted; every value, unit and reference interval must be checked against the original report.</span>
        ) : isVault ? (
          <span><b>Vault demo mode:</b> hosted uploads are disabled until durable private storage is configured. The sample file labels are placeholders, not stored records.</span>
        ) : (
          <span><b>Demo mode:</b> sample values are synthetic. This screen does not upload or store medical records.</span>
        )}
      </div>

      <section className="module-metrics" aria-label="Workspace capabilities">
        {props.metrics.map(metric => (
          <article className="metric-card" key={metric.label}>
            <span>{metric.label}</span>
            <strong>{metric.value}</strong>
            <small>{metric.note}</small>
          </article>
        ))}
      </section>

      {showOverviewCards && (
        <div className="module-grid-layout">
          <section className="workspace-card upload-card">
            <div className="card-heading">
              <div className="card-icon"><UploadCloud size={18} /></div>
              <div>
                <h2>{isVault ? 'Vault storage status' : 'EEG recording input'}</h2>
                <p>{isVault ? 'Hosted uploads are disabled; review the demo-only file labels below.' : 'Choose a supported recording in the EEG analyzer below.'}</p>
              </div>
            </div>
            <div className="drop-zone" aria-label="File handling guidance">
              <UploadCloud size={27} />
              <b>{isVault ? 'Demo Mode · Upload Disabled' : 'Run EEG analysis'}</b>
              <span>{isVault ? 'No files are stored by the public demo; sample labels are illustrative only.' : 'The EEG analyzer below handles the actual upload.'}</span>
              <small>{props.formats.join(' · ')}</small>
            </div>
            <div className="privacy-note">
              <ShieldCheck size={15} />
              <span>{isVault ? 'Durable private storage is not configured for this hosted demo.' : 'EEG processing is temporary; the original recording is not added to the Vault.'}</span>
            </div>
          </section>

          <section className="workspace-card analysis-card">
            <div className="card-heading">
              <div className="card-icon">
                {isEeg ? <Activity size={18} /> : <FileText size={18} />}
              </div>
              <div>
                <h2>{isEeg ? 'Signal preview' : 'Vault overview'}</h2>
                <p>{isEeg ? 'Illustrative waveform — not a recorded EEG.' : 'A safe starting point for document organization.'}</p>
              </div>
            </div>

            {isEeg && <EegSignalLab />}

            {isVault && (
              <div className="vault-benefits">
                <div><CheckCircle2 size={17} /><span><b>Organize by test type</b><small>EEG, MRI, blood reports and prescriptions.</small></span></div>
                <div><CheckCircle2 size={17} /><span><b>Keep source context</b><small>Document date, issuing lab and report notes.</small></span></div>
                <div><CheckCircle2 size={17} /><span><b>Private by design</b><small>Authentication and protected storage are required before real uploads.</small></span></div>
              </div>
            )}
          </section>
        </div>
      )}

      {isEeg && <ResearchSampleDemos kind="eeg" />}
      {isMri && <ResearchSampleDemos kind="mri" />}
      {isBlood && <ResearchSampleDemos kind="blood" />}
      {isEeg && <EegCsvAnalyzer />}
      {isMri && <MriInspector />}
      {isBlood && <BloodReportInspector />}
      {isVault && <MedicalVault />}

      <section className="workflow-strip" aria-label="Workflow steps">
        {WORKFLOWS[props.kind].map((step, index) => (
          <div key={step.title}>
            <span className="workflow-number">{String(index + 1).padStart(2, '0')}</span>
            <b>{step.title}</b>
            <small>{step.detail}</small>
          </div>
        ))}
      </section>

      <div className="medical-disclaimer">
        NEUROWEAVE is an educational research prototype, not a clinical device. It does not diagnose, predict seizures, interpret radiology, or recommend treatment. Use de-identified research files only; do not upload identifiable patient records.
      </div>
    </div>
  );
}
