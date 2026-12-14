import Link from 'next/link';
import ResearchCopilot from '@/components/research-copilot';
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
      <ResearchCopilot />
      <section className="resource-card" style={{ gridColumn: '1 / -1', marginTop: 16 }} aria-labelledby="aarav-case-title">
        <small>FICTIONAL TEACHING EXAMPLE · SYNTHETIC DATA ONLY</small>
        <h2 id="aarav-case-title">Aarav — Multimodal Research Case Study</h2>
        <p>Aarav is a fictional persona used to demonstrate how independent EEG, MRI and blood-report evidence can be organised on one research page. The values below are generated examples, not a real person's records and not a clinically linked dataset.</p>
        <div className="resource-grid">
          <article className="resource-card">
            <small>01 / EEG SIGNAL</small>
            <h2>Synthetic waveform</h2>
            <p>1,024 samples · 256 Hz · 3 channels. The demo heuristic shows 87/100 after a deliberately inserted artefact segment. This is not a validated EEG quality standard.</p>
          </article>
          <article className="resource-card">
            <small>02 / MRI IMAGING</small>
            <h2>Illustrative 3-plane preview</h2>
            <p>Demo dimensions: 192 × 224 × 160 voxels. Axial, coronal and sagittal drawings are SVG illustrations; the SNR is calculated from a toy 2D signal/noise field, not a real MRI.</p>
          </article>
          <article className="resource-card">
            <small>03 / BLOOD ANALYTICS</small>
            <h2>Example CBC values</h2>
            <p>Hemoglobin 13.8 g/dL, WBC 7.4 × 10³/µL and platelets 252 × 10³/µL. The displayed intervals and three-point hemoglobin trend are invented for UI demonstration.</p>
          </article>
        </div>
        <div className="medical-disclaimer">Research boundary: these three examples are not measurements from one subject and must not be combined to infer a diagnosis, prognosis, seizure risk or treatment. The case study demonstrates interface organisation and provenance only.</div>
      </section>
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
