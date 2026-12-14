import Link from 'next/link';
import {
  Activity, ArrowRight, BookOpen, Building2, FileText, FolderLock,
  HeartPulse, Scan, ShieldCheck, Users,
} from 'lucide-react';
import styles from './guide.module.css';

const sections = [
  { id: 'account', n: '01', title: 'Account and sign-in', icon: ShieldCheck, detail: 'Create an account or sign in with email and password; open the public synthetic demo without creating a session.' },
  { id: 'patient', n: '02', title: 'Patient workspace', icon: HeartPulse, detail: 'Review your own Vault metadata, saved-file categories, storage status and links to the technical tools.' },
  { id: 'eeg', n: '03', title: 'EEG Signal Lab', icon: Activity, detail: 'Upload supported EEG files, choose sampling rate and filters, then review channel statistics, PSD bands and quality flags.' },
  { id: 'mri', n: '04', title: 'MRI Research Lab', icon: Scan, detail: 'Inspect NIfTI or DICOM MRI metadata and review axial, coronal and sagittal central-slice previews.' },
  { id: 'blood', n: '05', title: 'Blood Analytics', icon: FileText, detail: 'Extract supported numerical laboratory rows from searchable PDFs while retaining units, reference intervals and source page numbers.' },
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
          <li>Open the Overview and select <b>Sign in</b> or <b>Create account</b>. To explore sample panels without an account, use <b>Open Demo Workspace · No sign-in</b>.</li>
          <li>Enter your email and password. A new password must contain at least 8 characters.</li>
          <li>After registration, the server creates the account and secure session together. New accounts are sent to first-time workspace selection.</li>
          <li>Choose <b>Patient / Individual</b> or <b>Lab / Researcher</b>. The selected role is saved against the account and checked again by backend APIs.</li>
          <li>Next time, sign in using the same account. You should be routed to the workspace saved on your account.</li>
        </ol>
        <div className={styles.example}><b>Example</b><p>A first-time demo user registers as <code>student.demo@example.com</code>, chooses Lab / Researcher, then opens Lab Management. A Patient account cannot directly call Researcher-only EEG, MRI, Blood or lab endpoints by typing their URLs.</p></div>
        <div className={styles.example}><b>Public demo boundary</b><p>The no-sign-in route opens synthetic learning tools only. It does not create a user, issue a session cookie or provide access to private patient or researcher workspaces. Google/GitHub/LinkedIn buttons have been removed from this account page because provider sign-in was not configured for the demo.</p></div>
        <div className={styles.socialGuide}>
          <h3>Provider sign-in is not part of this demo entry</h3>
          <p>The current account screen uses email and password only. OAuth provider support may be added later after its backend credentials, callback URLs and tests are configured.</p>
        </div>
      </section>

      <section className={styles.guideSection} id="patient">
        <div className={styles.sectionHead}><span className={styles.eyebrow}>02 / PERSONAL WORKSPACE</span><h2>Patient &amp; Individual dashboard</h2></div>
        <ol className={styles.steps}>
          <li>Sign in with a Patient account and open <b>Patient Workspace</b>.</li>
          <li>The dashboard requests only the signed-in user's own Vault file metadata.</li>
          <li>Review saved-file count, total stored size, latest Vault upload date, recent files and file-type categories.</li>
          <li>Use the shortcuts to open the Vault, EEG analyzer, MRI inspector or Blood report extractor.</li>
        </ol>
        <div className={styles.example}><b>Example</b><p>If the Vault already contains <code>sample-eeg.csv</code> and <code>sample-lab.pdf</code>, the dashboard categorises these as EEG/Data and Report/Document. It does not read their medical meaning and its date is the upload date, not the medical-event date.</p></div>
      </section>

      <section className={styles.guideSection} id="eeg">
        <div className={styles.sectionHead}><span className={styles.eyebrow}>03 / SIGNAL PROCESSING</span><h2>EEG Signal Lab</h2></div>
        <p className={styles.sectionIntro}>Accepts CSV, EDF/EDF+, BrainVision ZIP, BDF, FIF/FIF.GZ, embedded-data EEGLAB SET and MATLAB MAT recordings. The analyzer processes one selected input temporarily; it does not save the source to the Vault.</p>
        <ol className={styles.steps}>
          <li>Open <b>EEG Signal Lab</b>. Select <b>Load Sample EEG</b> in Quick EEG Demo for a local generated waveform, a transparent heuristic score and CSV exports. The existing full analyzer remains a separate backend workflow and requires a signed-in Researcher.</li>
          <li>Select one supported file. The hosted UI currently applies a 20 MB upload limit. A BrainVision ZIP should contain one recording bundle.</li>
          <li>For CSV, enter its sampling rate in Hz (2–4096). A 256 Hz recording means 256 samples per second. Other supported formats normally carry their sampling information in their headers.</li>
          <li>Optional high-pass, low-pass and notch filters can be configured. Use 0 to disable each one; high-pass must be lower than low-pass when both are active.</li>
          <li>Select <b>Analyze</b>, then review signal preview, channel statistics, spectral-band summaries, quality flags and processing notes.</li>
          <li>Use the result export control when you need a CSV copy of the calculated research summary.</li>
        </ol>
        <div className={styles.example}><b>CSV example (synthetic only)</b><pre>{'time_s,Fp1,Fp2\n0.0000,0.12,0.08\n0.0039,0.15,0.11\n0.0078,0.10,0.09'}</pre><p>Set sampling rate to 256 Hz. The results show per-channel mean, standard deviation, peak-to-peak amplitude, signal quality heuristics and Welch PSD summaries for delta (0.5–4 Hz), theta (4–8 Hz), alpha (8–13 Hz), beta (13–30 Hz) and gamma (30–45 Hz), when resolvable.</p></div>
        <div className={styles.caution}>The Overview waveform is synthetic. Analyzer outputs are technical summaries, not epilepsy diagnosis, seizure prediction, a normal/abnormal clinical conclusion or confirmation of electrode quality.</div>
      </section>

      <section className={styles.guideSection} id="mri">
        <div className={styles.sectionHead}><span className={styles.eyebrow}>04 / IMAGING METADATA</span><h2>MRI Research Lab</h2></div>
        <ol className={styles.steps}>
          <li>Sign in as Lab / Researcher and open <b>MRI Research Lab</b>.</li>
          <li>Choose one 3D NIfTI file (<code>.nii</code> or <code>.nii.gz</code>), one DICOM file (<code>.dcm</code>), or one ZIP containing exactly one MR DICOM series.</li>
          <li>Keep the upload under 20 MB. Multiple DICOM series in one ZIP are rejected to avoid mixing studies.</li>
          <li>Use <b>Load Sample MRI</b> for the no-upload demonstration. Its three labelled slices are illustrations with generated toy SNR, not actual MRI volume processing. The separate file inspector still accepts supported files when the backend is available.</li>
          <li>Check format, modality, voxel dimensions, spacing, voxel count, slice count and the axial, coronal and sagittal central-slice previews.</li>
        </ol>
        <div className={styles.example}><b>Example</b><p>A volume with dimensions 192 × 224 × 160 should show those voxel dimensions plus spacing from the image header. The three views are technical central-slice previews only; they are not lesion detection, segmentation or radiology interpretation. The file is temporarily processed and not saved in the Vault.</p></div>
      </section>

      <section className={styles.guideSection} id="blood">
        <div className={styles.sectionHead}><span className={styles.eyebrow}>05 / LAB REPORT EXTRACTION</span><h2>Blood Report Analytics</h2></div>
        <ol className={styles.steps}>
          <li>Sign in as Lab / Researcher and open <b>Blood Analytics</b>.</li>
          <li>Select a searchable laboratory PDF (up to 20 MB; the parser also limits page count).</li>
          <li>Use <b>Load Sample Blood Report</b> to display an invented CBC table and illustrative haemoglobin trend without uploading a PDF. The separate extractor still attempts real searchable-PDF text extraction when the backend is available.</li>
          <li>For each returned result, check reported name, value, original unit, reference interval, explicit HIGH/LOW flag if present, and 1-based source page.</li>
          <li>Compare every row against the corresponding original PDF page and manually confirm it before using it in a research note.</li>
        </ol>
        <div className={styles.example}><b>Example (illustrative line)</b><p><code>Hemoglobin 13.2 g/dL 12.0-16.0</code> may be extracted with its reported unit, interval and source page. If the PDF does not give a unit or interval, the extractor leaves that field empty; it does not infer one.</p></div>
        <div className={styles.caution}>The sample report is synthetic and its trend is not a clinical improvement measure. Scanned-page OCR is currently disabled on the hosted server. When enabled by an operator, it applies only to eligible pages without selectable text. OCR confidence does not guarantee accuracy. No diagnosis or treatment recommendation is generated.</div>
      </section>

      <section className={styles.guideSection} id="vault">
        <div className={styles.sectionHead}><span className={styles.eyebrow}>06 / PRIVATE RECORDS</span><h2>Medical Vault</h2></div>
        <ol className={styles.steps}>
          <li>Sign in and open <b>Medical Vault</b>.</li>
          <li>The page checks whether backend uploads are enabled and lists only metadata owned by your account.</li>
          <li>When durable private storage is enabled, select file(s), upload, and refresh the list.</li>
          <li>Download your own file or delete it using the controls. State-changing requests require a CSRF token and backend ownership checks.</li>
        </ol>
        <div className={styles.caution}>The hosted free-tier configuration currently keeps <code>ENABLE_UPLOADS=false</code>. The Upload control must remain disabled. Temporary EEG/MRI/Blood inputs are not Vault uploads. Do not enable uploads for real medical records until persistent encrypted storage, backups, retention controls, malware scanning and access auditing exist.</div>
      </section>

      <section className={styles.guideSection} id="lab">
        <div className={styles.sectionHead}><span className={styles.eyebrow}>07 / TEAM WORKFLOWS</span><h2>Lab Management</h2></div>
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
        <div className={styles.sectionHead}><span className={styles.eyebrow}>08 / LEARNING RESOURCES</span><h2>Research Library</h2></div>
        <p className={styles.sectionIntro}>The library links to external projects and datasets: MNE-Python for electrophysiology, OHIF for web-based imaging, Orthanc for DICOM archive workflows and PhysioNet for physiological datasets. A link does not mean the external tool is installed or integrated. Check documentation and dataset licensing before use.</p>
        <Link href="/research" className={styles.inlineLink}>Open Research Library <ArrowRight size={15}/></Link>
      </section>

      <section className={styles.guideSection} id="team">
        <div className={styles.sectionHead}><span className={styles.eyebrow}>09 / PROJECT PEOPLE</span><h2>Team &amp; Mission</h2></div>
        <p className={styles.sectionIntro}><b>Samadhan Bhuse</b> is Project Lead. <b>Swayam Lavange</b> is Project Collaborator. Samadhan's displayed role is AI & Backend; Swayam's displayed role is Frontend & UI. The Team page links to their public profiles.</p>
        <Link href="/team" className={styles.inlineLink}>Open Team &amp; Mission <ArrowRight size={15}/></Link>
      </section>

      <section className={styles.demoPlan}>
        <span className={styles.eyebrow}>COLLEGE PRESENTATION / DEMO RUN</span>
        <h2>Recommended 10-minute walkthrough</h2>
        <ol>
          <li>Overview, then open the public demo without signing in or register a separate demo account for private role-based workspace testing.</li>
          <li>Show role permissions by signing in as Patient then Researcher.</li>
          <li>Load Sample EEG and show the demo waveform, heuristic score and CSV exports; then explain the separate backend analyzer.</li>
          <li>Load Sample MRI and explain that the three views and toy SNR are illustrative only.</li>
          <li>Load Sample Blood Report and explain the synthetic table and trend; optionally show searchable PDF extraction separately.</li>
          <li>Show Vault's storage-disabled notice honestly, then create a lab, add an existing Researcher and review audit events.</li>
          <li>Finish at the fictional Aarav multimodal case study, Research Library and Team &amp; Mission.</li>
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
