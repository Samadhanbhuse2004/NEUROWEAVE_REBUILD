import Link from 'next/link';
import styles from './public-home.module.css';

const workspaces = [
  {
    href: '/eeg', number: '01', tag: 'SIGNAL WORKSPACE', title: 'EEG Signal Lab',
    description: 'Explore a multi-channel waveform, adjust the signal view and understand the analysis workflow using clearly labelled synthetic data.',
    status: 'Interactive synthetic demo', tone: 'mint',
  },
  {
    href: '/mri', number: '02', tag: 'IMAGING WORKSPACE', title: 'MRI Research Lab',
    description: 'A structured starting point for DICOM and NIfTI studies. Full clinical image rendering is not enabled in this prototype.',
    status: 'Viewer scaffold', tone: 'blue',
  },
  {
    href: '/blood', number: '03', tag: 'LAB DATA WORKSPACE', title: 'Blood Analytics',
    description: 'Review fictional laboratory values while keeping units, source intervals and manual verification in view.',
    status: 'Synthetic sample data', tone: 'gold',
  },
  {
    href: '/vault', number: '04', tag: 'RECORD ORGANISATION', title: 'Medical Vault',
    description: 'Preview the record organisation workflow. This public build does not provide private cloud storage for medical files.',
    status: 'Local preview only', tone: 'violet',
  },
];

const publicTools = [
  {
    href: '/research-lab/index.html', tag: 'RESEARCH + ANALYTICS', title: 'Research Lab',
    description: 'A browser-based research demo with synthetic EEG features, basic statistics, evidence notes and research resources.',
    meta: 'Synthetic data · Browser demo', icon: '⌁',
  },
  {
    href: '/workspace/index.html', tag: 'DOCUMENT REVIEW', title: 'Report Workspace',
    description: 'Inspect supported report text and technical file metadata in the browser. Extraction can be incomplete and needs source checking.',
    meta: 'Local processing · No diagnosis', icon: '▤',
  },
  {
    href: '/awareness/index.html', tag: 'PUBLIC EDUCATION', title: 'Epilepsy Awareness',
    description: 'Read an educational guide to seizure first aid, awareness, preparing for a clinician visit and trusted learning resources.',
    meta: 'English · Marathi · Hindi', icon: '✳',
  },
  {
    href: '/public-demo/index.html', tag: 'INSTALLABLE DEMO', title: 'Public Research PWA',
    description: 'Try the offline-capable public demo, neural visualisation and browser-side research utilities with sample data only.',
    meta: 'Installable · Offline app shell', icon: '◉',
  },
];

function NeuralVisual() {
  return (
    <div
      className={styles.demoVisual}
      role="img"
      aria-label="Animated neural brain illustration with orbiting rings, evidence cards and an EEG signal"
    >
      <div className={styles.demoOrb} aria-hidden="true" />
      <div className={styles.demoBrainWrap} aria-hidden="true">
        <div className={styles.demoOrbit} />
        <svg viewBox="0 0 420 420" aria-hidden="true" focusable="false">
          <defs>
            <radialGradient id="nwDemoBrainGradient">
              <stop stopColor="#73f2de" stopOpacity=".33" />
              <stop offset=".78" stopColor="#3274a8" stopOpacity=".12" />
              <stop offset="1" stopColor="#173e56" stopOpacity=".03" />
            </radialGradient>
            <linearGradient id="nwDemoStrokeGradient" x1="0" x2="1" y1="0" y2="1">
              <stop stopColor="#79f2db" />
              <stop offset="1" stopColor="#8098ff" />
            </linearGradient>
            <filter id="nwDemoGlow">
              <feGaussianBlur stdDeviation="4" result="blurred" />
              <feMerge>
                <feMergeNode in="blurred" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <path
            d="M207 83c-28-38-91-35-118-2-36 3-58 36-54 71-25 25-24 70-1 94-12 39 10 79 49 90 13 35 51 52 84 40 22 22 60 21 77-5 34 11 73-9 80-45 35-18 49-60 28-94 19-34 7-78-28-95-7-38-44-60-80-48-10-9-23-12-37-6Z"
            fill="url(#nwDemoBrainGradient)"
            stroke="url(#nwDemoStrokeGradient)"
            strokeWidth="2.1"
            filter="url(#nwDemoGlow)"
          />
          <path
            d="M207 84c-15 29-12 51 2 69-14 19-10 45 2 57-14 22-7 49 5 63-15 20-10 44 8 61"
            fill="none"
            stroke="#91fff0"
            strokeOpacity=".75"
            strokeWidth="2"
          />
          <g fill="none" stroke="#76d9e0" strokeOpacity=".55" strokeWidth="1.4">
            <path d="M86 151c43-5 53 29 68 48s34 16 52 11M75 236c48-26 75-12 92 14s27 34 51 39M111 89c27 17 28 44 25 62M285 91c-17 23-16 48-7 66s22 27 42 28M326 221c-35-9-58 10-70 32s-17 40-42 47M302 326c-8-30-29-43-53-45M130 337c18-26 40-37 67-32" />
          </g>
          <g fill="#83f6e2" filter="url(#nwDemoGlow)">
            <circle cx="86" cy="151" r="3" />
            <circle cx="151" cy="199" r="3" />
            <circle cx="75" cy="236" r="3" />
            <circle cx="167" cy="250" r="3" />
            <circle cx="285" cy="91" r="3" />
            <circle cx="320" cy="185" r="3" />
            <circle cx="326" cy="221" r="3" />
            <circle cx="210" cy="286" r="3" />
            <circle cx="130" cy="337" r="3" />
          </g>
          <g fill="none" stroke="#ad9cff" strokeOpacity=".4">
            <circle cx="210" cy="210" r="154" strokeDasharray="2 9" />
            <circle cx="210" cy="210" r="177" strokeDasharray="1 12" />
          </g>
        </svg>
      </div>
      <div className={`${styles.demoFloatCard} ${styles.demoCardOne}`} aria-hidden="true">
        <b>EEG / SIGNAL</b>
        <span className={styles.demoSignalLine}>
          <svg viewBox="0 0 150 30" aria-hidden="true">
            <path d="M0 15h17l5-3 4 7 6-17 7 24 6-11h18l4-2 4 4 7-13 7 18 6-7h18l7-4 4 7 6-12 5 15 5-5h14" />
          </svg>
        </span>
      </div>
      <div className={`${styles.demoFloatCard} ${styles.demoCardTwo}`} aria-hidden="true">
        <b>EVIDENCE GRAPH</b>
        <span>Source → finding → review</span>
      </div>
      <div className={`${styles.demoFloatCard} ${styles.demoCardThree}`} aria-hidden="true">
        <b>RESEARCH MODE</b>
        <span>Human review stays in control</span>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <div className={styles.page}>
      <header className={styles.topbar}>
        <div><span className={styles.kicker}>NEUROSCIENCE · DATA · RESEARCH</span><span className={styles.buildTag}><i/> PUBLIC PROTOTYPE</span></div>
        <nav aria-label="Public site navigation">
          <a href="#workspaces">Workspaces</a><a href="#public-tools">Explore</a><a href="#principles">Principles</a>
        </nav>
      </header>

      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}><i/> PATIENT-CENTRED · EVIDENCE-LINKED · EXPLAINABLE</span>
          <h1>One connected view of <em>neurological evidence.</em></h1>
          <p className={styles.lead}>NEUROWEAVE is a student-built neuroscience research prototype exploring how EEG, MRI, laboratory reports and health documents can be organised into a clearer, source-aware workspace.</p>
          <div className={styles.actions}>
            <Link className={styles.primaryButton} href="/eeg">Explore EEG Lab <span>↗</span></Link>
            <a className={styles.secondaryButton} href="/public-demo/index.html">Open Public Demo <span>↗</span></a>
          </div>
          <div className={styles.heroFoot}><span>BUILT AS A RESEARCH PROTOTYPE</span><span>NOT A MEDICAL DEVICE</span></div>
        </div>
        <NeuralVisual />
      </section>

      <section id="workspaces" className={styles.section}>
        <div className={styles.sectionHeading}><div><span className={styles.sectionKicker}>01 / CORE MODULES</span><h2>Explore the workspaces</h2></div><p>Each module states what is interactive today and what remains a research scaffold.</p></div>
        <div className={styles.workspaceGrid}>
          {workspaces.map((item) => (
            <Link href={item.href} className={`${styles.workspaceCard} ${styles[item.tone]}`} key={item.href}>
              <div className={styles.cardTop}><span className={styles.cardNumber}>{item.number}</span><span className={styles.cardStatus}>{item.status}</span></div>
              <span className={styles.cardTag}>{item.tag}</span><h3>{item.title}</h3><p>{item.description}</p><span className={styles.cardLink}>Open workspace <b>↗</b></span>
            </Link>
          ))}
        </div>
      </section>

      <section id="public-tools" className={styles.section}>
        <div className={styles.sectionHeading}><div><span className={styles.sectionKicker}>02 / PUBLIC LEARNING TOOLS</span><h2>Learn, inspect and explore</h2></div><p>Public tools use sample content or browser-local processing. Do not use real patient records here.</p></div>
        <div className={styles.toolsGrid}>
          {publicTools.map((item) => (
            <a href={item.href} className={styles.toolCard} key={item.href}>
              <span className={styles.toolIcon}>{item.icon}</span><span className={styles.cardTag}>{item.tag}</span><h3>{item.title}</h3><p>{item.description}</p><span className={styles.toolMeta}>{item.meta}</span><span className={styles.cardLink}>Explore <b>↗</b></span>
            </a>
          ))}
        </div>
      </section>

      <section className={styles.workflow}>
        <div><span className={styles.sectionKicker}>03 / THE NEUROWEAVE APPROACH</span><h2>From source files to <em>reviewable evidence.</em></h2><p>Keep visualisation, extracted source content and educational explanation separate. Every derived result should remain traceable to its origin and limitations.</p></div>
        <div className={styles.steps}>
          <article><b>01</b><span>COLLECT</span><p>Keep the source, modality, date and origin together.</p></article>
          <article><b>02</b><span>EXTRACT</span><p>Use format-specific parsing and preserve source context.</p></article>
          <article><b>03</b><span>CONNECT</span><p>Relate available evidence without inventing causation.</p></article>
          <article><b>04</b><span>REVIEW</span><p>Show uncertainty and leave medical decisions to clinicians.</p></article>
        </div>
      </section>

      <section id="principles" className={styles.safety}>
        <div className={styles.safetyMark}>⌑</div><div><span className={styles.sectionKicker}>PRIVACY + SCIENTIFIC BOUNDARIES</span><h2>Evidence first. No unsupported diagnosis.</h2><p>This public site is an educational research demo. Do not upload identifiable medical records, EEG recordings, MRI scans or prescriptions. Current visualisations are illustrative or technical previews; they do not diagnose, predict seizures, assess future complications or recommend treatment. A qualified clinician must interpret health information.</p></div>
      </section>

      <footer className={styles.footer}><div><b>NEURO<span>WEAVE</span></b><small>STUDENT-LED NEUROSCIENCE RESEARCH PROTOTYPE</small></div><div className={styles.footerNames}>Samadhan Bhuse · Swayam Lavange</div><div className={styles.footerNote}>© 2026 · PUBLIC DEMONSTRATION</div></footer>
    </div>
  );
}
