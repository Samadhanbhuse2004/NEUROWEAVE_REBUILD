import Link from 'next/link';
import { Github, Linkedin, ShieldCheck } from 'lucide-react';

export default function ContactPage() {
  return (
    <main className="workspace-page legal-page">
      <div className="eyebrow">NEUROWEAVE / CONTACT</div>
      <h1 className="page-title">Contact the project team</h1>
      <p className="page-intro">NEUROWEAVE is a student-led research software project. Use the public project links for code issues, documentation corrections and general feedback.</p>

      <div className="demo-banner"><ShieldCheck size={17} /><span><b>Protect personal information:</b> Never attach EEG recordings, medical reports, patient names, credentials, session cookies or other private information to a public issue.</span></div>

      <section className="legal-section">
        <h2>Technical issues and feature requests</h2>
        <p>Open a GitHub issue for reproducible software bugs, accessibility feedback or documentation improvements. Include the page/feature name, browser, steps to reproduce and a sanitised error message only.</p>
        <p><a href="https://github.com/SamadhanBhuse2004/NEUROWEAVE_REBUILD/issues" target="_blank" rel="noreferrer noopener">Open NEUROWEAVE GitHub Issues <Github size={14} /></a></p>
      </section>

      <section className="legal-section">
        <h2>Project contributors</h2>
        <p><b>Samadhan Bhuse</b> — Project Lead. <a href="https://github.com/SamadhanBhuse2004" target="_blank" rel="noreferrer noopener">GitHub profile <Github size={14} /></a> · <a href="https://www.linkedin.com/in/samadhanbhuse2004" target="_blank" rel="noreferrer noopener">LinkedIn <Linkedin size={14} /></a></p>
        <p><b>Swayam Lavange</b> — Frontend &amp; UI collaborator. <a href="https://github.com/swayam-coder1" target="_blank" rel="noreferrer noopener">GitHub profile <Github size={14} /></a> · <a href="https://www.linkedin.com/in/swayam-lavange-229415381" target="_blank" rel="noreferrer noopener">LinkedIn <Linkedin size={14} /></a></p>
        <p><Link href="/team">Read the Team &amp; Mission page</Link>.</p>
      </section>

      <div className="medical-disclaimer">No public support email or clinical support service is published for this prototype. Do not send patient data or request medical interpretation through the project issue tracker.</div>
      <Link href="/" className="back-link">← Back to overview</Link>
    </main>
  );
}
