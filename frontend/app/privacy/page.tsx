import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';

export default function PrivacyPage() {
  return (
    <main className="workspace-page legal-page">
      <div className="eyebrow">NEUROWEAVE / PRIVACY</div>
      <h1 className="page-title">Privacy &amp; Data Use Notice</h1>
      <p className="page-intro">Plain-language information for this student research prototype. Last updated: 16 December 2026.</p>

      <div className="demo-banner"><ShieldCheck size={17} /><span><b>Important:</b> Do not submit identifiable patient records, names, dates of birth, addresses, hospital IDs, contact details or other personal health information. This prototype is not approved for clinical or production patient-data use.</span></div>

      <section className="legal-section">
        <h2>1. What this prototype collects</h2>
        <p>When an account is created, the backend stores an email address, a password hash, account/workspace type and account/session metadata needed to provide sign-in and role-based access. The application does not need your real medical history to demonstrate its features.</p>
        <p>Sign-in uses a server-side session cookie. The cookie is configured as HTTP-only and its secure setting depends on the deployment configuration. The backend session lifetime is configurable; the code default is 60 minutes.</p>
      </section>

      <section className="legal-section">
        <h2>2. Synthetic demo versus uploaded EEG files</h2>
        <p>The built-in <b>Try sample EEG demo</b> loads a synthetic CSV from the website and calculates its teaching summary in the browser. That sample path does not require an account and does not send the sample to the EEG API.</p>
        <p>Manual EEG analysis is different: a signed-in Patient or Researcher with completed onboarding sends the selected recording to the configured FastAPI service for temporary processing. The API requires a data-use acknowledgement that the file is synthetic or properly de-identified EEG data and that the user is authorised to process it. The analysis endpoint returns a result and does not save the uploaded source file to the Medical Vault.</p>
        <p>The acknowledgement is an application safeguard, not a legally reviewed consent-management system or proof of research ethics approval. Never upload an identifiable patient recording.</p>
      </section>

      <section className="legal-section">
        <h2>3. Medical Vault status</h2>
        <p>Persistent hosted Vault uploads are currently disabled. The Vault page may show illustrative sample labels, but those labels are not stored patient files. Do not treat the Vault as a clinical record system.</p>
      </section>

      <section className="legal-section">
        <h2>4. Storage, retention and deletion</h2>
        <p>There is no published fixed retention guarantee for account metadata, database operational records or hosting logs in this student prototype. Expired sessions are invalidated by the configured session lifetime; expired session records are cleaned as part of session creation. This is not a complete retention/deletion programme.</p>
        <p>Self-service account deletion and a complete account-data export workflow are not currently available. Vault file deletion is implemented for owner-scoped stored files when Vault storage is enabled, but hosted persistent uploads are presently disabled. Do not create an account or submit a file containing personal health information.</p>
      </section>

      <section className="legal-section">
        <h2>5. Authentication and security boundaries</h2>
        <p>The backend uses password hashing, server-side sessions, CSRF checks, role-based API dependencies and a process-local failed-login limiter. The current limiter is not a distributed rate-limiting service; a production deployment would need additional edge/WAF controls and an independent security review.</p>
        <p>Email verification and self-service password reset are not currently implemented in the account UI/API. Do not assume that registering an email proves ownership of that address.</p>
      </section>

      <section className="legal-section">
        <h2>6. Hosting and third parties</h2>
        <p>The public frontend and API/database are hosted using third-party infrastructure. Network requests, security logs and operational metadata may be processed by those providers under their own terms and privacy documentation. The project does not promise that third-party infrastructure logs are covered by the application's temporary EEG processing behaviour.</p>
      </section>

      <section className="legal-section">
        <h2>7. Contact and requests</h2>
        <p>For non-sensitive questions or technical issues, use the project's <Link href="/contact">Contact page</Link>. Never post medical records, personal identifiers, passwords, session cookies or private health information in a public issue.</p>
      </section>

      <div className="medical-disclaimer">This notice is a prototype transparency document, not legal advice, a privacy certification, a data-processing agreement or a statement of HIPAA/GDPR/other regulatory compliance.</div>
      <Link href="/" className="back-link">← Back to overview</Link>
    </main>
  );
}
