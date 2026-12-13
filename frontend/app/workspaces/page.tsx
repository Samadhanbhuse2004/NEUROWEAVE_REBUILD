import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  BrainCircuit,
  Building2,
  ClipboardCheck,
  FileText,
  Fingerprint,
  FlaskConical,
  FolderLock,
  Network,
  ShieldCheck,
  Users,
} from 'lucide-react';
import styles from './workspaces.module.css';

const patientFeatures = [
  { icon: FolderLock, title: 'Personal record space', detail: 'Keep reports, scans and test records grouped by person and date.' },
  { icon: Network, title: 'Connected health timeline', detail: 'Bring EEG, MRI and laboratory evidence into one reviewable timeline.' },
  { icon: FileText, title: 'Plain-language summaries', detail: 'Explain what a source report says, what is missing and what needs clinician review.' },
  { icon: ClipboardCheck, title: 'Shareable review pack', detail: 'Prepare source-linked notes and a doctor-facing summary for discussion.' },
];

const researchFeatures = [
  { icon: FlaskConical, title: 'Dataset workbench', detail: 'Organise de-identified EEG, MRI and laboratory datasets for research.' },
  { icon: Activity, title: 'Batch signal and image workflows', detail: 'Run modality-specific quality checks and reproducible processing pipelines.' },
  { icon: Users, title: 'Team-based review', detail: 'Plan lab roles, reviewer checks, annotations and cohort-level workflows.' },
  { icon: Network, title: 'Experiments and evidence', detail: 'Track model versions, evaluation metrics, source provenance and exports.' },
];

const sharedPrinciples = [
  ['Evidence stays attached', 'Every derived observation should point back to its source file, page, image series or signal segment.'],
  ['Quality before AI', 'Missing, malformed or low-quality inputs are flagged before a model is asked to summarise them.'],
  ['Human review is visible', 'Keep extracted values, model-generated text and reviewer-confirmed information clearly separate.'],
  ['Uncertainty is allowed', 'When evidence is incomplete or conflicting, the platform should say so instead of inventing an answer.'],
];

export default function WorkspacesPage() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.eyebrow}><span /> NEUROWEAVE / WORKSPACE HUB</div>
        <p className={styles.kicker}>ONE PLATFORM · TWO USER JOURNEYS</p>
        <h1>Choose the workspace that matches your work.</h1>
        <p className={styles.intro}>
          NEUROWEAVE is being developed for both people organising their own health records
          and teams working with de-identified medical research data. They share the same
          evidence and processing foundation, but need different permissions and workflows.
        </p>
      </header>

      <div className={styles.notice} role="note">
        <ShieldCheck size={19} />
        <div>
          <strong>Public prototype safety notice</strong>
          <p>Use synthetic or properly de-identified test data only. Patient and Researcher account types are stored by the backend. Use synthetic or properly de-identified test data; production-grade private storage is not enabled in this public demo. Do not upload identifiable medical records.</p>
        </div>
      </div>

      <section className={styles.grid} aria-label="Available workspaces">
        <article className={styles.card}>
          <div className={styles.cardTop}>
            <span className={styles.iconPatient}><BrainCircuit size={23} /></span>
            <span className={styles.status}>PATIENT EXPERIENCE · IN DEVELOPMENT</span>
          </div>
          <p className={styles.cardEyebrow}>01 / PERSONAL HEALTH</p>
          <h2>Patient &amp; Individual</h2>
          <p className={styles.cardIntro}>
            A private, understandable place to organise personal reports and prepare for
            better conversations with a qualified clinician.
          </p>
          <div className={styles.features}>
            {patientFeatures.map(({ icon: Icon, title, detail }) => (
              <div className={styles.feature} key={title}>
                <Icon size={17} />
                <div><strong>{title}</strong><span>{detail}</span></div>
              </div>
            ))}
          </div>
          <div className={styles.cardFooter}>
            <span>Prototype entry: Vault and modality demos</span>
            <Link href="/patient">Open patient workspace <ArrowRight size={16} /></Link>
          </div>
        </article>

        <article className={styles.card}>
          <div className={styles.cardTop}>
            <span className={styles.iconResearch}><Building2 size={23} /></span>
            <span className={styles.statusResearch}>RESEARCH TOOLS · PARTLY AVAILABLE</span>
          </div>
          <p className={styles.cardEyebrow}>02 / LAB &amp; DATA SCIENCE</p>
          <h2>Lab &amp; Researcher</h2>
          <p className={styles.cardIntro}>
            A structured environment for researchers and lab teams to inspect datasets,
            run repeatable analyses and document evidence.
          </p>
          <div className={styles.features}>
            {researchFeatures.map(({ icon: Icon, title, detail }) => (
              <div className={styles.feature} key={title}>
                <Icon size={17} />
                <div><strong>{title}</strong><span>{detail}</span></div>
              </div>
            ))}
          </div>
          <div className={styles.cardFooter}>
            <span>Prototype entry: research analyzers</span>
            <Link href="/lab">Manage lab workspace <ArrowRight size={16} /></Link>
          </div>
        </article>
      </section>

      <section className={styles.shared}>
        <div className={styles.sectionHeading}>
          <p className={styles.kicker}>SHARED INTELLIGENCE FOUNDATION</p>
          <h2>Different workflows. One evidence standard.</h2>
          <p>Both workspaces use the same modality-specific processing engines, but each result must remain traceable and reviewable.</p>
        </div>
        <div className={styles.principles}>
          {sharedPrinciples.map(([title, detail], index) => (
            <article className={styles.principle} key={title}>
              <span>0{index + 1}</span>
              <div><h3>{title}</h3><p>{detail}</p></div>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.statusPanel}>
        <div className={styles.statusIcon}><Fingerprint size={21} /></div>
        <div>
          <p className={styles.kicker}>IMPLEMENTATION STATUS · HONEST ROADMAP</p>
          <h2>What is real today—and what comes next?</h2>
          <p>
            The repository already contains authenticated accounts, owner-scoped Vault APIs,
            EEG processing, MRI inspection and blood-PDF extraction. The account model distinguishes Patient and Researcher users, and backend checks protect researcher-only lab operations.
            Hosted private uploads are disabled in the free public deployment.
          </p>
          <div className={styles.statusLinks}>
            <Link href="/account">Account foundation <ArrowRight size={15} /></Link>
            <Link href="/eeg">EEG analyzer <ArrowRight size={15} /></Link>
            <Link href="/mri">MRI analyzer <ArrowRight size={15} /></Link>
            <Link href="/blood">Blood report analyzer <ArrowRight size={15} /></Link>
          </div>
          <a className={styles.docLink} href="https://github.com/Samadhanbhuse2004/NEUROWEAVE_REBUILD/blob/main/docs/DUAL_WORKSPACE_ARCHITECTURE.md" target="_blank" rel="noreferrer">
            Read the dual-workspace engineering blueprint <ArrowRight size={15} />
          </a>
        </div>
      </section>

      <footer className={styles.footer}>
        <span>NEUROWEAVE · STUDENT-LED RESEARCH PROTOTYPE</span>
        <span>Educational and research software—not a medical device.</span>
      </footer>
    </div>
  );
}
