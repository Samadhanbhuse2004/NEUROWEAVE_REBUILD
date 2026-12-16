import Link from 'next/link';
import {
  Activity, ArrowRight, BookOpen, Building2, FolderLock,
  HeartPulse, ShieldCheck, Users,
} from 'lucide-react';
import styles from './guide.module.css';

const sections = [
  { id: 'account', n: '01', title: 'Account and sign-in', icon: ShieldCheck, detail: 'Create an account or sign in with email and password, then choose the correct workspace.' },
  { id: 'patient', n: '02', title: 'Patient workspace', icon: HeartPulse, detail: 'Review your own Vault metadata, saved-file categories, storage status and links to the technical tools.' },
  { id: 'eeg', n: '03', title: 'EEG Signal Lab', icon: Activity, detail: 'Upload supported EEG files, choose sampling rate and filters, then review channel statistics, PSD bands and quality flags.' },
  { id: 'vault', n: '06', title: 'Medical Vault', icon: FolderLock, detail: 'Understand owner-only file listing, upload, download and deletion—and the current hosted storage restriction.' },
  { id: 'lab', n: '07', title: 'Lab Management', icon: Building2, detail: 'Create research groups, add registered Researchers, assign roles and review audit events.' },
  { id: 'library', n: '08', title: 'Research Library', icon: BookOpen, detail: 'Find the official documentation for MNE-Python, OHIF, Orthanc and PhysioNet.' },
  { id: 'team', n: '09', title: 'Team & Mission', icon: Users, detail: 'Meet the project contributors and open their public profiles.' },
];

export default function UserGuidePage() {
  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <span className={styles.eyebrow}>NEUROWEAVE / DOCUMENTATION</span>
        <h1 className={styles.title}>Product guide &amp; practical walkthrough</h1>
        <p className={styles.intro}>
          A step-by-step explanation of the features that are currently in the application,
          what each one expects, what it returns, and what is still restricted in this hosted prototype.
        </p>
        <div className={styles.heroActions}>
          <Link href="/account" className={styles.primary}>Open Account <ArrowRight size={15}/></Link>
          <Link href="/workspaces" className={styles.secondary}>View Workspaces <ArrowRight size={15}/></Link>
        </div>
        <div className={styles.notice}><ShieldCheck size={18}/><span><b>Use synthetic or de-identified data only.</b> This is an educational research prototype, not a clinical system. Technical extraction does not equal clinical validation.</span></div>
      </header>

      <section className={styles.contents}>
        <div className={styles.sectionHead}>
          <span className={styles.eyebrow}>QUICK NAVIGATION</span>
          <h2>Choose a feature</h2>
        </div>
        <div className={styles.contentsGrid}>
          {sections.map(({id,n,title,icon:Icon,detail}) => (
            <a href={'#'+id} key={id} className={styles.contentsItem}>
              <span className={styles.contentsIcon}><Icon size={17}/></span>
              <span className={styles.contentsCopy}><small>{n} / FEATURE</small><b>{title}</b><span>{detail}</span></span>
              <ArrowRight size={15}/>
            </a>
          ))}
        </div>
      </section>

      <section className={styles.guideSection} id="account">
        <div className={styles.sectionHead}><span className={styles.eyebrow}>01 / GET STARTED</span><h2>Account, sign-in and workspace selection</h2></div>
        <ol className={styles.steps}>
          <li>Open the Overview and select <b>Sign in</b> or <b>Create account</b>.</li>
          <li>Enter your email and password. A new password must contain at least 8 characters.</li>
          <li>After registration, the server creates the account and secure session together. New accounts are sent to first-time workspace selection.</li>
          <li>Choose <b>Patient / Individual</b> or <b>Lab / Researcher</b>. The selected role is saved against the account and checked again by backend APIs.</li>
          <li>Next time, sign in using the same account. You should be routed to the workspace saved on your account.</li>
        </ol>
        <div className={styles.example}><b>Access example</b><p>A new user can select Patient / Individual or Lab / Researcher during account creation. The chosen role is stored on the account, and backend APIs enforce the matching workspace permissions.</p></div>
      </section>

      <section className={styles.guideSection} id="patient">
        <div className={styles.sectionHead}><span className={styles.eyebrow}>02 / PERSONAL WORKSPACE</span><h2>Patient &amp; Individual dashboard</h2></div>
        <ol className={styles.steps}>
          <li>Sign in with a Patient account and open <b>Patient Workspace</b>.</li>
          <li>The dashboard requests only the signed-in user's own Vault file metadata.</li>
          <li>Review saved-file count, total stored size, latest Vault upload date, recent files and file-type categories.</li>
          <li>Use the shortcuts to open the Vault or EEG analyzer.</li>
        </ol>
        <div className={styles.example}><b>Example</b><p>If the Vault contains <code>sample-eeg.csv</code>, the dashboard lists the recording metadata and upload date. It does not interpret the signal or identify a medical event.</p></div>
      </section>

      <section className={styles.guideSection} id="eeg">
        <div className={styles.sectionHead}><span className={styles.eyebrow}>03 / SIGNAL PROCESSING</span><h2>EEG Signal Lab</h2></div>
        <p className={styles.sectionIntro}>Accepts CSV, EDF/EDF+, BrainVision ZIP, BDF, FIF/FIF.GZ, embedded-data EEGLAB SET and MATLAB MAT recordings. The analyzer processes one selected input temporarily; it does not save the source to the Vault.</p>
        <ol className={styles.steps}>
          <li>Open <b>EEG Signal Lab</b>. Select <b>Load Sample EEG</b> in EEG Sample Preview for a local generated waveform, a transparent heuristic score and CSV exports. The existing full analyzer remains a separate backend workflow and requires a signed-in Researcher.</li>
          <li>Manual file selection is enabled only after the API confirms a completed Researcher session. Confirm the data-use acknowledgement: use synthetic or de-identified research data only, and upload only files you are authorised to process. The API checks the acknowledgement too. The hosted UI applies a 20 MB upload limit. A BrainVision ZIP should contain one recording bundle.</li>
          <li>For CSV, enter its sampling rate in Hz (2–4096). A 256 Hz recording means 256 samples per second. Other supported formats normally carry their sampling information in their headers.</li>
          <li>Optional high-pass, low-pass and notch filters can be configured. Use 0 to disable each one; high-pass must be lower than low-pass when both are active.</li>
          <li>Select <b>Analyze</b>, then review signal preview, channel statistics, channel-wise band-power comparison, English/Hindi/Marathi band notes, methodology/limitations, quality flags and processing notes.</li>
          <li>Use Download CSV, Download JSON or Download PDF report. Exports include the analysis summary, source filename, generation timestamp, methodology and non-diagnostic limitations.</li>
        </ol>
        <div className={styles.example}><b>CSV example (synthetic only)</b><pre>{'time_s,Fp1,Fp2\n0.0000,0.12,0.08\n0.0039,0.15,0.11\n0.0078,0.10,0.09'}</pre><p>Set sampling rate to 256 Hz. The results show per-channel mean, standard deviation, peak-to-peak amplitude, signal quality heuristics and Welch PSD summaries for delta (0.5–4 Hz), theta (4–8 Hz), alpha (8–13 Hz), beta (13–30 Hz) and gamma (30–45 Hz), when resolvable.</p></div>
        <div className={styles.caution}>Never upload identifiable patient data. Email ownership verification and password reset are not available. Read the Privacy &amp; Data Use Notice before account creation or manual EEG processing. <Link href="/privacy" className={styles.inlineLink}>Open Privacy Notice</Link>.</div>
        <div className={styles.caution}>The Overview waveform is synthetic. Analyzer outputs are technical summaries, not epilepsy diagnosis, seizure prediction, a normal/abnormal clinical conclusion or confirmation of electrode quality.</div>
      </section>

      <section className={styles.guideSection} id="vault">
        <div className={styles.sectionHead}><span className={styles.eyebrow}>04 / PRIVATE RECORDS</span><h2>Medical Vault</h2></div>
        <ol className={styles.steps}>
          <li>Sign in and open <b>Medical Vault</b>.</li>
          <li>The page checks whether backend uploads are enabled and lists only metadata owned by your account.</li>
          <li>When durable private storage is enabled, select file(s), upload, and refresh the list.</li>
          <li>Download your own file or delete it using the controls. State-changing requests require a CSRF token and backend ownership checks.</li>
        </ol>
        <div className={styles.caution}>The hosted free-tier configuration currently keeps <code>ENABLE_UPLOADS=false</code>. The Upload control must remain disabled. Temporary EEG inputs are not Vault uploads. Do not enable uploads for real medical records until persistent encrypted storage, backups, retention controls, malware scanning and access auditing exist.</div>
      </section>

      <section className={styles.guideSection} id="lab">
        <div className={styles.sectionHead}><span className={styles.eyebrow}>05 / TEAM WORKFLOWS</span><h2>Lab Management</h2></div>
        <ol className={styles.steps}>
          <li>Sign in with a Researcher account and open <b>Lab Management</b>.</li>
          <li>Create a group, for example <code>Neuroinformatics Study Group</code>. The creator becomes its owner.</li>
          <li>Every team member must already have a NEUROWEAVE account and must have selected Researcher.</li>
          <li>Add that existing account by its registered email and select Researcher, Technician, Reviewer or (owner only) Admin.</li>
          <li>Owners/admins can view the member list and recent audit events. A non-owner can leave a group; an owner must transfer ownership before leaving.</li>
        </ol>
        <div className={styles.example}><b>Example</b><p>A lab lead creates <code>EEG Signal Research Group</code>. A second student first registers, chooses Researcher, then the lead adds their registered email as a Researcher. The prototype adds existing accounts directly; it does not send email invitations.</p></div>
      </section>

      <section className={styles.guideSection} id="library">
        <div className={styles.sectionHead}><span className={styles.eyebrow}>06 / LEARNING RESOURCES</span><h2>Research Library</h2></div>
        <p className={styles.sectionIntro}>The library links to EEG-focused tools and datasets, including MNE-Python for electrophysiology and PhysioNet for physiological signals. A link does not mean the external tool is installed or integrated. Check documentation and dataset licensing before use.</p>
        <Link href="/research" className={styles.inlineLink}>Open Research Library <ArrowRight size={15}/></Link>
      </section>

      <section className={styles.guideSection} id="team">
        <div className={styles.sectionHead}><span className={styles.eyebrow}>07 / PROJECT PEOPLE</span><h2>Team &amp; Mission</h2></div>
        <p className={styles.sectionIntro}><b>Samadhan Bhuse</b> is Project Lead. <b>Swayam Lavange</b> is Project Collaborator. Samadhan's displayed role is AI & Backend; Swayam's displayed role is Frontend & UI. The Team page links to their public profiles.</p>
        <Link href="/team" className={styles.inlineLink}>Open Team &amp; Mission <ArrowRight size={15}/></Link>
      </section>

      <section className={styles.demoPlan}>
        <span className={styles.eyebrow}>COLLEGE PRESENTATION / PROJECT WALKTHROUGH</span>
        <h2>Recommended 10-minute walkthrough</h2>
        <ol>
          <li>Open the Overview and sign in with a Patient / Individual or Lab / Researcher account.</li>
          <li>Show role permissions by signing in as Patient then Researcher.</li>
          <li>Load Sample EEG and show the generated sample waveform, heuristic score and CSV exports; then explain the separate backend analyzer.</li>
          <li>Show Vault's storage-disabled notice honestly, then create a lab, add an existing Researcher and review audit events.</li>
          <li>Finish at the EEG Research Library and Team &amp; Mission.</li>
        </ol>
      </section>

      <footer className={styles.footer}>
        <span>NEUROWEAVE · EDUCATIONAL RESEARCH PROTOTYPE</span>
        <span>Not for diagnosis, seizure prediction or treatment decisions.</span>
        <Link href="/">Back to Overview <ArrowRight size={14}/></Link>
      </footer>
    </main>
  );
}
