import Link from 'next/link';

const statusGroups = [
  {
    title: 'Working now',
    status: 'WORKING',
    items: [
      'Public homepage and email/password account access.',
      'Role-aware Patient / Individual and Lab / Researcher route flows.',
      'Guest synthetic EEG sample with local waveform and band-power analysis.',
      'EEG backend analysis for supported formats when a Researcher session and API are available.',
      'Channel-wise results, methodology notes and PDF / CSV / JSON exports.',
      'Public Epilepsy Awareness resources in English, Marathi and Hindi.',
    ],
  },
  {
    title: 'Demo or restricted',
    status: 'DEMO / RESTRICTED',
    items: [
      'Medical Vault listing and UI are present, but hosted persistent uploads are disabled.',
      'EEG recording uploads are temporary, authenticated and require a synthetic/de-identified data-use acknowledgement.',
      'Research Copilot source access requires an account; optional model answers depend on server configuration.',
      'Patient dashboard is an account-scoped prototype, not a clinical patient-record system.',
    ],
  },
  {
    title: 'Not implemented yet',
    status: 'COMING SOON',
    items: [
      'Email ownership verification and self-service password reset.',
      'Self-service account deletion and a complete account data-export request workflow.',
      'A durable consent register, user-level access/export audit trail and published retention schedule.',
      'Distributed edge rate limiting and independent security / privacy review.',
      'Vault persistence, encrypted object storage, restore-tested retention and malware scanning.',
      'External email invitations for lab membership and clinician/researcher sign-off workflows.',
      'Automated comparison of two independent EEG recordings and annotated waveform-image export.',
    ],
  },
];

export default function RoadmapPage() {
  return (
    <main className="workspace-page legal-page">
      <div className="eyebrow">NEUROWEAVE / STATUS</div>
      <h1 className="page-title">What works today—and what does not</h1>
      <p className="page-intro">A transparent project status for college demonstrations and research discussions. There are no delivery-date promises in this roadmap.</p>
      {statusGroups.map(group => (
        <section className="legal-section roadmap-section" key={group.status}>
          <div className="roadmap-heading"><h2>{group.title}</h2><span className="cardStatus">{group.status}</span></div>
          <ul>{group.items.map(item => <li key={item}>{item}</li>)}</ul>
        </section>
      ))}
      <div className="medical-disclaimer">The hosted public deployment is an educational prototype, not a medical device or production patient-data service. Feature labels describe the current project scope and do not certify clinical or regulatory readiness.</div>
      <Link href="/" className="back-link">← Back to overview</Link>
    </main>
  );
}
