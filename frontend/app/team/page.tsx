import Link from 'next/link';
import { Code2, FileCheck2, ShieldCheck, Users } from 'lucide-react';

export default function Page() {
  return (
    <div className="workspace-page">
      <div className="eyebrow">NEUROWEAVE / PROJECT STUDIO</div>
      <h1 className="page-title">Team & Mission</h1>
      <p className="page-intro">A student-led project exploring how neurological records and research workflows can be made more organized, transparent and understandable.</p>
      <div className="team-grid">
        <article className="team-card"><div className="team-avatar">PE</div><small>PROJECT ENGINEERING</small><h2>Platform Engineering</h2><p>Platform architecture, data workflows, AI integration and EEG/MRI/Blood module development.</p></article>
        <article className="team-card"><div className="team-avatar alt">QE</div><small>QUALITY & EXPERIENCE</small><h2>Quality & Experience</h2><p>Interface review, feature testing, documentation, learning content and presentation support.</p></article>
      </div>
      <div className="section-head"><div><div className="eyebrow">PROJECT PRINCIPLES</div><h2>What guides the build</h2></div></div>
      <div className="principles-grid">
        <div className="principle-card"><ShieldCheck size={19} /><div><b>Patient privacy</b><p>Build private-by-design workflows and use synthetic data in public demos.</p></div></div>
        <div className="principle-card"><FileCheck2 size={19} /><div><b>Evidence and provenance</b><p>Keep source, units, processing steps and limitations attached to each result.</p></div></div>
        <div className="principle-card"><Code2 size={19} /><div><b>Reproducible engineering</b><p>Prefer documented pipelines, test cases and transparent model versions.</p></div></div>
        <div className="principle-card"><Users size={19} /><div><b>Human-centered support</b><p>Explain complex information without replacing qualified clinicians.</p></div></div>
      </div>
      <Link className="back-link" href="/">← Back to overview</Link>
    </div>
  );
}
