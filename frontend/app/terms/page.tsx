import Link from 'next/link';

export default function TermsPage() {
  return (
    <main className="workspace-page legal-page">
      <div className="eyebrow">NEUROWEAVE / TERMS</div>
      <h1 className="page-title">Terms of Use</h1>
      <p className="page-intro">Plain-language use conditions for the NEUROWEAVE student research prototype. Last updated: 16 December 2026.</p>

      <section className="legal-section">
        <h2>1. Educational and research use only</h2>
        <p>NEUROWEAVE is a student-built software prototype intended for learning, software demonstration and controlled research experimentation with synthetic or properly de-identified EEG data. It is not a medical device, diagnostic service, hospital system or clinical decision-support tool.</p>
      </section>
      <section className="legal-section">
        <h2>2. No medical advice</h2>
        <p>Waveforms, filters, Welch PSD values, band-power summaries, signal-quality flags and any generated report are technical or educational outputs only. They do not diagnose a condition, predict seizures, determine whether an EEG is normal or abnormal, recommend treatment or replace a qualified clinician.</p>
      </section>
      <section className="legal-section">
        <h2>3. Data you may use</h2>
        <p>Use the bundled synthetic sample or research recordings that are de-identified and that you are authorised to process. Do not upload names, dates of birth, patient identifiers, hospital records, identifiable EEG recordings or any other real patient information. The data-use acknowledgement does not replace ethics approval, consent from participants or an institution's research governance process.</p>
      </section>
      <section className="legal-section">
        <h2>4. Accounts and access</h2>
        <p>You are responsible for keeping your password and account access private. Do not share session cookies or credentials. Backend role checks and session expiry help protect selected routes, but this student prototype has not undergone a formal penetration test or independent security certification.</p>
      </section>
      <section className="legal-section">
        <h2>5. Availability and storage</h2>
        <p>Features may be incomplete, unavailable or changed without notice. Persistent hosted Medical Vault uploads are disabled. Temporary EEG analysis requires the backend and a signed-in Patient or Researcher account with completed onboarding; the synthetic guest demo runs separately in the browser. Patient and Researcher uploads must be synthetic or properly de-identified, and source files are not saved to the Vault. Do not rely on this site as your only copy of any research data.</p>
      </section>
      <section className="legal-section">
        <h2>6. Acceptable use</h2>
        <p>Do not attempt to access another user's files, bypass role controls, disrupt the service, upload malicious files or use the application to make medical decisions. Use lawful, authorised, de-identified data only.</p>
      </section>
      <section className="legal-section">
        <h2>7. Third-party services and changes</h2>
        <p>The frontend, API and database depend on third-party hosting. Their availability and terms are outside this project’s control. These terms and the <Link href="/privacy">Privacy &amp; Data Use Notice</Link> may be updated as the project changes.</p>
      </section>
      <div className="medical-disclaimer">This is a student prototype terms notice, not a lawyer-reviewed contract or regulatory certification. Do not use NEUROWEAVE for production patient care.</div>
      <Link href="/" className="back-link">← Back to overview</Link>
    </main>
  );
}
