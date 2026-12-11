import Link from 'next/link';
import {
  Activity, ArrowUpRight, BookOpen, CheckCircle2, Database,
  Droplets, FolderLock, Scan, ShieldCheck, Sparkles
} from 'lucide-react';

const modules = [
  { href: '/eeg', name: 'EEG Signal Lab', code: '01 / SIGNALS', desc: 'Explore sample brain-wave data and prepare a traceable signal workflow.', icon: Activity, state: 'Interactive demo' },
  { href: '/mri', name: 'MRI Research Lab', code: '02 / IMAGING', desc: 'Preview an imaging workspace designed for DICOM and NIfTI studies.', icon: Scan, state: 'Viewer scaffold' },
  { href: '/blood', name: 'Blood Analytics', code: '03 / LAB DATA', desc: 'Review synthetic laboratory values with units and source-range context.', icon: Droplets, state: 'Interactive demo' },
  { href: '/vault', name: 'Medical Vault', code: '04 / RECORDS', desc: 'Stage documents locally and plan a private longitudinal record system.', icon: FolderLock, state: 'Local preview' },
];

export default function Home() {
  return (
    <div className="home-page">
      <div className="topline">
        <div className="eyebrow">MULTIMODAL NEUROSCIENCE / PLATFORM 01</div>
        <div className="status"><span className="status-dot" /> DEVELOPMENT BUILD · 0.2</div>
      </div>

      <section className="hero hero-upgraded">
        <div className="hero-orbit" aria-hidden="true" />
        <div className="hero-copy">
          <div className="eyebrow">RESEARCH · EVIDENCE · EXPLAINABILITY</div>
          <h1>A clearer view of<br /><span className="mint">neurological evidence.</span></h1>
          <p>
            NEUROWEAVE brings neurological test records, research workflows and patient-friendly learning into one organized workspace — with transparent data handling at every step.
          </p>
          <div className="hero-actions">
            <Link className="btn primary" href="/eeg">Open EEG workspace <ArrowUpRight size={14} /></Link>
            <Link className="btn" href="/research">Explore research library</Link>
          </div>
        </div>
        <div className="hero-side-card">
          <div className="orbit-mark"><Activity size={28} /></div>
          <span className="micro-label">PLATFORM FOCUS</span>
          <strong>EEG <i>·</i> MRI <i>·</i> Blood</strong>
          <small>Longitudinal records and explainable workflows</small>
        </div>
      </section>

      <section className="section-block">
        <div className="section-head">
          <div><div className="eyebrow">YOUR WORKSPACE</div><h2>Research modules</h2></div>
          <span>SELECT A MODULE TO EXPLORE</span>
        </div>
        <div className="module-grid module-grid-upgraded">
          {modules.map(({ href, name, code, desc, icon: Icon, state }) => (
            <Link href={href} className="module module-upgraded" key={href}>
              <div className="module-card-top"><span className="module-icon"><Icon size={18} /></span><span className="module-state">{state}</span></div>
              <small className="module-code">{code}</small>
              <b>{name}</b>
              <p>{desc}</p>
              <span className="module-open">Open workspace <ArrowUpRight size={13} /></span>
            </Link>
          ))}
        </div>
      </section>

      <section className="section-block">
        <div className="section-head">
          <div><div className="eyebrow">HOW IT WORKS</div><h2>From file to evidence</h2></div>
          <span>DESIGNED FOR TRACEABILITY</span>
        </div>
        <div className="process-grid">
          <article><span>01</span><Database size={18} /><b>Collect</b><p>Keep the source file, date, format and origin together.</p></article>
          <article><span>02</span><BookOpen size={18} /><b>Understand</b><p>Inspect the report or signal with its source context.</p></article>
          <article><span>03</span><Sparkles size={18} /><b>Analyze</b><p>Use documented tools and clearly labelled sample workflows.</p></article>
          <article><span>04</span><CheckCircle2 size={18} /><b>Review</b><p>Preserve limitations and require human verification.</p></article>
        </div>
      </section>

      <section className="principles-grid">
        <div className="principle-card">
          <ShieldCheck size={19} />
          <div><b>Privacy first</b><p>Do not upload real patient reports to this public demo. Private storage and authentication must be implemented before real records are handled.</p></div>
        </div>
        <div className="principle-card">
          <Activity size={19} />
          <div><b>Research, not diagnosis</b><p>NEUROWEAVE is an educational research prototype. It does not diagnose, predict seizures or recommend treatment.</p></div>
        </div>
      </section>

      <footer className="footer">
        <span>© 2026 NEUROWEAVE · RESEARCH PROTOTYPE</span>
        <span>BUILT BY SAMADHAN BHUSE & SWAYAM LAVANGE</span>
      </footer>
    </div>
  );
}
