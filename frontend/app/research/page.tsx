import Link from 'next/link';
import { Activity, BookOpen, ExternalLink, FileSearch, Scan, ShieldCheck } from 'lucide-react';

const resources = [
  { title: 'MNE-Python', category: 'EEG / SIGNAL PROCESSING', description: 'Open-source tools for reading, visualizing and processing EEG and other electrophysiology data.', href: 'https://mne.tools/stable/' },
  { title: 'OHIF Viewer', category: 'MEDICAL IMAGING', description: 'A web-based medical imaging viewer that can support DICOM imaging workflows.', href: 'https://ohif.org/' },
  { title: 'Orthanc', category: 'DICOM ARCHIVE', description: 'A lightweight DICOM server useful for learning about imaging archives and DICOMweb.', href: 'https://www.orthanc-server.com/' },
  { title: 'PhysioNet', category: 'RESEARCH DATASETS', description: 'A research resource for physiological signals and datasets; always check each dataset’s terms and permitted use.', href: 'https://physionet.org/' },
];

export default function Page() {
  return (
    <div className="workspace-page">
      <div className="eyebrow">NEUROWEAVE / KNOWLEDGE BASE</div>
      <h1 className="page-title">Research Library</h1>
      <p className="page-intro">A curated starting point for the tools, formats and research practices behind the platform.</p>
      <div className="demo-banner"><ShieldCheck size={16} /><span>Use public datasets only when their license permits it. Never publish identifiable patient records or reports.</span></div>
      <div className="resource-grid">
        {resources.map((item, index) => (
          <article className="resource-card" key={item.title}>
            <div className="resource-icon">{index === 0 ? <Activity /> : index === 1 ? <Scan /> : index === 2 ? <FileSearch /> : <BookOpen />}</div>
            <small>{item.category}</small>
            <h2>{item.title}</h2>
            <p>{item.description}</p>
            <a href={item.href} target="_blank" rel="noreferrer">Official resource <ExternalLink size={13} /></a>
          </article>
        ))}
      </div>
      <div className="medical-disclaimer">This library is for learning and software development. Inclusion of a tool or dataset does not mean it is clinically validated for this project.</div>
      <Link className="back-link" href="/">← Back to overview</Link>
    </div>
  );
}
