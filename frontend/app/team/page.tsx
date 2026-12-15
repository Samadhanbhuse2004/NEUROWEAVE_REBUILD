import Link from 'next/link';
import { Github, Linkedin, Code2, FileCheck2, ShieldCheck, Users } from 'lucide-react';

const team = [
  {
    initials: 'SB',
    name: 'Samadhan Bhuse',
    role: 'PROJECT LEAD · AI & BACKEND',
    description: 'Project direction, AI/ML research prototyping, FastAPI backend engineering and integration across the EEG signal-processing and research workflows.',
    github: 'https://github.com/Samadhanbhuse2004',
    linkedin: 'https://www.linkedin.com/in/samadhanbhuse2004',
  },
  {
    initials: 'SL',
    name: 'Swayam Lavange',
    role: 'FRONTEND & UI · USER EXPERIENCE',
    description: 'Frontend implementation, interface design, responsive layouts, usability testing and visual consistency across the NEUROWEAVE research prototype.',
    github: 'https://github.com/swayam-coder1',
    linkedin: 'https://www.linkedin.com/in/swayam-lavange-229415381',
  },
];

export default function Page() {
  return (
    <div className="workspace-page">
      <div className="eyebrow">NEUROWEAVE / PROJECT STUDIO</div>
      <h1 className="page-title">Team &amp; Mission</h1>
      <p className="page-intro">A student-led project exploring how neurological records and research workflows can be made more organised, transparent and understandable.</p>
      <div className="team-grid team-profiles">
        {team.map(member => (
          <article className="team-card team-profile" key={member.name}>
            <div className="team-avatar">{member.initials}</div>
            <small>{member.role}</small>
            <h2>{member.name}</h2>
            <p>{member.description}</p>
            <div className="team-social">
              <a href={member.github} target="_blank" rel="noreferrer noopener" aria-label={`${member.name} GitHub profile`}><Github size={15} /> GitHub</a>
              <a href={member.linkedin} target="_blank" rel="noreferrer noopener" aria-label={`${member.name} LinkedIn profile`}><Linkedin size={15} /> LinkedIn</a>
            </div>
          </article>
        ))}
      </div>
      <div className="section-head"><div><div className="eyebrow">PROJECT PRINCIPLES</div><h2>What guides the build</h2></div></div>
      <div className="principles-grid">
        <div className="principle-card"><ShieldCheck size={19} /><div><b>Patient privacy</b><p>Build private-by-design workflows and use synthetic data in public previews.</p></div></div>
        <div className="principle-card"><FileCheck2 size={19} /><div><b>Evidence and provenance</b><p>Keep source, units, processing steps and limitations attached to each result.</p></div></div>
        <div className="principle-card"><Code2 size={19} /><div><b>Reproducible engineering</b><p>Prefer documented pipelines, test cases and transparent model versions.</p></div></div>
        <div className="principle-card"><Users size={19} /><div><b>Human-centered support</b><p>Explain complex information without replacing qualified clinicians.</p></div></div>
      </div>
      <Link className="back-link" href="/">← Back to overview</Link>
    </div>
  );
}
