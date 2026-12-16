import Link from 'next/link';
import ResearchCopilot from '@/components/research-copilot';
import { Activity, BookOpen, ExternalLink, ShieldCheck } from 'lucide-react';

const resources = [
  { title: 'MNE-Python', category: 'EEG / SIGNAL PROCESSING', description: 'Open-source tools for reading, visualizing and processing EEG and other electrophysiology data.', href: 'https://mne.tools/stable/' },
  { title: 'PhysioNet', category: 'RESEARCH DATASETS', description: 'A research resource for physiological signals and datasets; always check each dataset’s terms and permitted use.', href: 'https://physionet.org/' },
];

export default function Page() {
  return (
    <div className="workspace-page">
      <div className="eyebrow">NEUROWEAVE / EEG KNOWLEDGE BASE</div>
      <h1 className="page-title">EEG Research Library</h1>
      <div className="demo-status"><span className="status-dot" /> PARTLY AVAILABLE · PUBLIC RESOURCES LIVE</div>
      <p className="page-intro">A focused starting point for EEG signal formats, reproducible processing, research datasets and source-aware review. Private-source Copilot requests require a signed-in account; AI answers are optional and depend on backend model configuration.</p>
      <div className="demo-banner"><ShieldCheck size={16} /><span>Use de-identified EEG research data only. Never upload identifiable patient records. This prototype is not a medical device.</span></div>
      <ResearchCopilot />
      <div className="resource-grid">
        {resources.map(item => (
          <article className="resource-card" key={item.title}>
            <div className="resource-icon">{item.title === 'MNE-Python' ? <Activity /> : <BookOpen />}</div>
            <small>{item.category}</small>
            <h2>{item.title}</h2>
            <p>{item.description}</p>
            <a href={item.href} target="_blank" rel="noreferrer">Official resource <ExternalLink size={13} /></a>
          </article>
        ))}
      </div>
      <div className="medical-disclaimer">Educational research software only. EEG summaries are technical outputs, not diagnoses, seizure predictions or treatment recommendations. Verify every result against its source recording.</div>
      <Link className="back-link" href="/">← Back to overview</Link>
    </div>
  );
}
