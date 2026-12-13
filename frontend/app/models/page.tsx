import Link from 'next/link';
import { Activity, BrainCircuit, CheckCircle2, CircleDashed, Cpu, Database } from 'lucide-react';
import ResearchCopilot from '@/components/research-copilot';

const models = [
  { name: 'Ollama local runtime', role: 'Local model serving', status: 'Installed on developer Mac; runtime check still required', icon: Cpu },
  { name: 'Qwen vision-language model', role: 'Image and document understanding', status: 'Candidate model; choose a small quantized model after memory testing', icon: BrainCircuit },
  { name: 'MNE-Python', role: 'EEG signal processing', status: 'Planned integration for supported electrophysiology files', icon: Activity },
  { name: 'OHIF + Orthanc', role: 'DICOM image viewing and archive', status: 'Planned imaging integration', icon: Database },
];


export default function Page() {
  return (
    <div className="workspace-page">
      <div className="eyebrow">NEUROWEAVE / MODEL GOVERNANCE</div>
      <h1 className="page-title">Model & Tool Lab</h1>
      <p className="page-intro">Track the AI models and scientific tools used by the prototype. A listed integration is not the same as a working or validated feature.</p>
      <div className="model-list">
        {models.map((model) => {
          const Icon = model.icon;
          return (
            <article className="model-card" key={model.name}>
              <div className="model-icon"><Icon /></div>
              <div className="model-copy"><small>{model.role}</small><h2>{model.name}</h2><p>{model.status}</p></div>
              <span className="model-state"><CircleDashed size={13} /> PLANNED / CHECK</span>
            </article>
          );
        })}
      </div>
      <ResearchCopilot />
      <div className="demo-banner"><CheckCircle2 size={16} /><span>Model outputs must show the model name, version, input source, limitations and human-review status. No diagnostic output is enabled.</span></div>
      <Link className="back-link" href="/">← Back to overview</Link>
    </div>
  );
}
