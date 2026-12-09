const modules = [
  { number: "01", title: "EEG Signal Lab", tag: "SIGNAL PROCESSING", copy: "Inspect EDF recordings, channel layouts, filters, epochs, spectral features and signal-quality checks.", icon: "〰" },
  { number: "02", title: "MRI Explorer", tag: "NEUROIMAGING", copy: "Organise NIfTI and DICOM studies, inspect metadata and explore anatomical views without diagnostic claims.", icon: "◉" },
  { number: "03", title: "NeuroEvidence Graph", tag: "TRACEABILITY", copy: "Connect each finding to its source file, processing configuration, features, model run and citation.", icon: "⌘" },
  { number: "04", title: "AI / ML Research Studio", tag: "REPRODUCIBLE ML", copy: "Compare transparent baselines with subject-wise splits, leakage checks, calibration and explainability.", icon: "✳" },
];

const datasets = [
  {
    code: "PHYSIONET · CHB-MIT",
    title: "Scalp EEG Database",
    kind: "EEG · EDF",
    facts: ["664 EDF recordings", "256 samples / second", "198 annotated seizure events"],
    note: "Large source collection (about 42.6 GB). Start with a small, documented subset on a laptop.",
    href: "https://www.physionet.org/content/chbmit/1.0.0/",
    link: "Open dataset"
  },
  {
    code: "OASIS · OPEN ACCESS",
    title: "Imaging Studies",
    kind: "MRI · LONGITUDINAL",
    facts: ["OASIS-1: 416 participants", "OASIS-3: 1,000+ participants", "Structural and multimodal imaging"],
    note: "A public neuroimaging resource for methods development; it is not an epilepsy-specific cohort.",
    href: "https://www.oasis-brains.org/",
    link: "Explore OASIS"
  },
];

function Waveform() {
  return (
    <svg className="waveSvg" viewBox="0 0 760 220" role="img" aria-label="Illustrative synthetic multi-channel EEG waveform">
      <defs><linearGradient id="waveLine" x1="0" x2="1"><stop offset="0%" stopColor="#55e6cf" /><stop offset="100%" stopColor="#8aa8ff" /></linearGradient></defs>
      {[38, 78, 118, 158, 198].map((y) => <line key={y} x1="0" x2="760" y1={y} y2={y} className="waveGrid" />)}
      <path className="wavePath waveOne" d="M0 38 L28 38 L38 29 L48 46 L58 13 L69 62 L80 38 L112 38 L126 32 L139 43 L150 20 L163 56 L174 38 L212 38 L230 30 L243 43 L255 8 L269 66 L280 38 L320 38 L335 32 L350 44 L363 18 L375 57 L390 38 L430 38 L446 30 L458 44 L470 12 L483 61 L497 38 L535 38 L551 33 L565 43 L579 21 L590 55 L605 38 L640 38 L657 31 L670 45 L684 15 L696 59 L710 38 L760 38" />
      <path className="wavePath waveTwo" d="M0 78 L38 78 L51 69 L63 86 L76 61 L89 95 L103 78 L145 78 L159 71 L172 86 L185 64 L198 93 L211 78 L255 78 L270 70 L283 86 L297 60 L310 97 L323 78 L365 78 L379 69 L393 86 L406 64 L419 94 L433 78 L475 78 L489 70 L503 85 L516 62 L529 95 L542 78 L585 78 L600 70 L614 86 L627 64 L641 94 L654 78 L700 78 L714 70 L727 86 L740 64 L752 91 L760 78" />
      <path className="wavePath waveThree" d="M0 118 L32 118 L45 112 L57 125 L70 101 L83 136 L96 118 L135 118 L149 112 L162 126 L175 104 L188 135 L201 118 L240 118 L254 110 L267 126 L280 99 L294 138 L307 118 L348 118 L362 111 L375 126 L388 103 L402 136 L415 118 L454 118 L468 110 L481 126 L494 101 L508 137 L521 118 L560 118 L574 110 L587 126 L600 104 L614 134 L627 118 L666 118 L680 111 L693 125 L706 102 L720 136 L733 118 L760 118" />
      <path className="wavePath waveFour" d="M0 158 L35 158 L49 151 L62 166 L75 141 L88 176 L101 158 L143 158 L157 151 L170 166 L183 143 L196 175 L209 158 L250 158 L264 150 L277 166 L290 140 L304 177 L317 158 L358 158 L372 150 L385 166 L398 143 L412 175 L425 158 L466 158 L480 150 L493 166 L506 142 L520 176 L533 158 L574 158 L588 150 L601 166 L614 143 L628 175 L641 158 L682 158 L696 151 L709 165 L722 143 L736 175 L749 158 L760 158" />
      <text x="8" y="17" className="waveLabel">SYNTHETIC · Fp1–F7</text>
      <text x="8" y="212" className="waveLabel">ILLUSTRATIVE TRACE · NOT A PATIENT RECORDING</text>
    </svg>
  );
}

function MriIllustration() {
  return (
    <svg className="mriSvg" viewBox="0 0 320 270" role="img" aria-label="Illustrative synthetic axial brain MRI-style slice">
      <defs>
        <radialGradient id="scanBg"><stop offset="0%" stopColor="#d8e0e5"/><stop offset="52%" stopColor="#8f9ba5"/><stop offset="100%" stopColor="#263340"/></radialGradient>
        <clipPath id="scanClip"><ellipse cx="160" cy="132" rx="112" ry="105"/></clipPath>
        <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 .75 0 0 0 0 .8 0 0 0 0 .84 0 0 0 .12 0"/></filter>
      </defs>
      <ellipse cx="160" cy="132" rx="119" ry="112" fill="#121e2a" stroke="#647485" strokeWidth="2"/>
      <g clipPath="url(#scanClip)">
        <rect x="44" y="20" width="232" height="224" fill="url(#scanBg)"/>
        <path d="M160 29 C104 29 66 70 67 127 C68 189 103 231 160 236 C217 231 252 189 253 127 C254 70 216 29 160 29Z" fill="#b7c1ca" opacity=".48"/>
        <path d="M160 44 C119 39 87 76 86 123 C84 164 110 207 157 218 C129 189 129 160 139 140 C147 123 146 105 134 90 C149 83 155 68 160 44Z" fill="#edf0f2" opacity=".58"/>
        <path d="M160 44 C201 39 233 76 234 123 C236 164 210 207 163 218 C191 189 191 160 181 140 C173 123 174 105 186 90 C171 83 165 68 160 44Z" fill="#edf0f2" opacity=".58"/>
        <path d="M143 103 C152 93 160 100 160 111 C160 100 168 93 177 103 C184 113 174 124 160 135 C146 124 136 113 143 103Z" fill="#293746" opacity=".95"/>
        <path d="M80 124 C103 112 116 115 130 128 M78 149 C103 139 117 144 132 158 M240 124 C217 112 204 115 190 128 M242 149 C217 139 203 144 188 158" stroke="#f5f7f8" strokeWidth="3" fill="none" opacity=".45"/>
        <rect x="44" y="20" width="232" height="224" filter="url(#grain)" opacity=".18"/>
        <ellipse cx="160" cy="132" rx="101" ry="95" fill="none" stroke="#f1f5f8" opacity=".2"/>
      </g>
      <path d="M160 18 V30 M160 234 V246 M35 132 H47 M273 132 H285" stroke="#9db0c3" strokeWidth="1.5"/>
      <text x="12" y="260" fill="#8fa2b7" fontSize="9" letterSpacing="2">AXIAL VIEW · SYNTHETIC SCHEMATIC</text>
    </svg>
  );
}

export default function Home() {
  return (
    <main className="siteShell">
      <nav className="topNav">
        <a href="#top" className="brandLockup" aria-label="NEUROWEAVE home"><span className="brandMark">N<span>W</span></span><span className="brandName">NEUROWEAVE<small>RESEARCH WORKSPACE</small></span></a>
        <div className="navLinks"><a href="#platform">Platform</a><a href="#datasets">Data sources</a><a href="#team">Team</a></div>
        <a className="navCta" href="https://github.com/Samadhanbhuse2004/NEUROWEAVE_Complete_Kit-1" target="_blank" rel="noreferrer">View repository <span>↗</span></a>
      </nav>

      <section id="top" className="heroSection">
        <div className="heroCopy">
          <div className="eyebrow"><span className="liveDot" /> MULTIMODAL NEUROSCIENCE · EVIDENCE INTELLIGENCE</div>
          <h1>Make brain data<br/><em>make sense.</em></h1>
          <p className="heroLead">A research workspace concept bringing EEG signals, MRI studies, laboratory evidence and reproducible machine-learning experiments into one traceable environment.</p>
          <div className="heroButtons"><a className="primaryButton" href="#platform">Explore the platform <span>↓</span></a><a className="textButton" href="#datasets">Browse public datasets <span>↗</span></a></div>
          <div className="heroMeta"><span>BUILT FOR RESEARCH REPRODUCIBILITY</span><span>MAC · APPLE SILICON FRIENDLY ROADMAP</span></div>
        </div>

        <div className="visualStack">
          <div className="visualTopline"><span>LIVE SIGNAL PREVIEW</span><span className="previewBadge">SYNTHETIC DEMO</span></div>
          <div className="signalPanel"><div className="panelHeading"><span>EEG / MULTI-CHANNEL</span><span>10–20 MONTAGE</span></div><Waveform/><div className="signalFooter"><span><i className="legendMint"/> CHANNEL A</span><span><i className="legendBlue"/> CHANNEL B</span><span>VISUAL ONLY</span></div></div>
          <div className="scanPanel"><div className="scanCopy"><span className="scanKicker">NEUROIMAGING</span><strong>MRI study<br/>preview</strong><small>Axial slice · synthetic illustration</small></div><MriIllustration/></div>
          <div className="orbit orbitA"/><div className="orbit orbitB"/>
        </div>
      </section>

      <section className="principles">
        <div><strong>01</strong><span>Multi-source<br/>evidence</span></div><div><strong>02</strong><span>Transparent<br/>processing</span></div><div><strong>03</strong><span>Reproducible<br/>experiments</span></div><div><strong>04</strong><span>Privacy-first<br/>by design</span></div>
      </section>

      <section id="platform" className="sectionBlock">
        <div className="sectionIntro"><div><p className="eyebrow">THE RESEARCH WORKSPACE</p><h2>One platform.<br/><em>Connected evidence.</em></h2></div><p className="sectionLead">The current repository is an engineering foundation. These are the planned research modules, to be implemented and validated in phases—not features being presented as already finished.</p></div>
        <div className="moduleGrid">{modules.map((item) => <article className="moduleCard" key={item.number}><div className="moduleCardTop"><span className="moduleNumber">{item.number}</span><span className="moduleIcon">{item.icon}</span></div><p className="moduleTag">{item.tag}</p><h3>{item.title}</h3><p className="moduleCopy">{item.copy}</p><div className="moduleBottom"><span>ROADMAP MODULE</span><span>↗</span></div></article>)}</div>
      </section>

      <section className="evidenceSection">
        <div className="evidenceVisual"><div className="graphHeader"><span>NEUROEVIDENCE GRAPH</span><span className="graphStatus">TRACEABILITY MODEL</span></div><div className="graphFlow"><div className="graphNode"><b>01</b><strong>Source</strong><small>EDF · NIfTI · PDF</small></div><span className="flowLine">→</span><div className="graphNode"><b>02</b><strong>Process</strong><small>QC · filters · masks</small></div><span className="flowLine">→</span><div className="graphNode"><b>03</b><strong>Features</strong><small>PSD · metadata</small></div><span className="flowLine">→</span><div className="graphNode"><b>04</b><strong>Evidence</strong><small>model · citation</small></div></div><div className="graphFoot"><span><i className="legendMint"/> EVERY RESULT SHOULD BE TRACEABLE</span><span>CONCEPT DIAGRAM</span></div></div>
        <div className="evidenceCopy"><p className="eyebrow">THE CORE IDEA</p><h2>Not just a result.<br/><em>The path behind it.</em></h2><p>NEUROWEAVE is centred on provenance: preserve where data came from, what transformations were applied, which configuration was used, and how each result was evaluated.</p><a className="inlineLink" href="https://physionet.org/content/chbmit/1.0.0/" target="_blank" rel="noreferrer">See a real-world source dataset ↗</a></div>
      </section>

      <section id="datasets" className="sectionBlock datasetSection">
        <div className="sectionIntro"><div><p className="eyebrow">OPEN RESEARCH DATA</p><h2>Start with<br/><em>documented sources.</em></h2></div><p className="sectionLead">Dataset links are curated from their host projects. The illustrations above are synthetic; no private medical records or patient scans are published in this repository.</p></div>
        <div className="datasetGrid">{datasets.map((set) => <article className="datasetCard" key={set.code}><div className="datasetTop"><span>{set.code}</span><span className="datasetKind">{set.kind}</span></div><h3>{set.title}</h3><ul>{set.facts.map((fact) => <li key={fact}><span>+</span>{fact}</li>)}</ul><p>{set.note}</p><a href={set.href} target="_blank" rel="noreferrer">{set.link} <span>↗</span></a></article>)}</div>
        <p className="sourceNote">Source notes: CHB-MIT dataset description and access page; OASIS Open Access Series of Imaging Studies. Check each host's terms and citation requirements before using data.</p>
      </section>

      <section id="team" className="teamSection">
        <div className="teamIntro"><p className="eyebrow">PEOPLE BEHIND THE PROJECT</p><h2>Built with curiosity.<br/><em>Grounded in evidence.</em></h2><p>Project and contributor profiles. Public email addresses are shown only after the owners provide and approve them.</p></div>
        <div className="teamGrid">
          <article className="personCard"><div className="avatar">SB</div><div className="personRole">PROJECT CREATOR</div><h3>Samadhan Bhuse</h3><p>B.Sc. Computer Science · Research & platform development</p><div className="personLinks"><a href="https://github.com/Samadhanbhuse2004" target="_blank" rel="noreferrer">GitHub ↗</a><a href="https://in.linkedin.com/in/samadhanbhuse2004" target="_blank" rel="noreferrer">LinkedIn ↗</a></div><small>Email: not published</small></article>
          <article className="personCard"><div className="avatar avatarAlt">SL</div><div className="personRole">TEAM COLLABORATOR</div><h3>Swayam Lavange</h3><p>Collaborator profile · B.Sc. Computer Science</p><div className="personLinks"><a href="https://in.linkedin.com/in/swayam-lavange-229415381" target="_blank" rel="noreferrer">LinkedIn ↗</a><span>GitHub: pending</span></div><small>Email: not published</small></article>
        </div>
      </section>

      <section className="privacyBand"><div className="privacyIcon">⌑</div><div><p className="eyebrow">PRIVACY & RESEARCH INTEGRITY</p><h2>Private records stay private.</h2><p>Personal EEG, MRI, laboratory reports and identifiers must never be committed to this public repository. Public demos use synthetic visuals or properly attributed open datasets. NEUROWEAVE is an educational research platform—not a medical device or diagnostic service.</p></div><a href="https://github.com/Samadhanbhuse2004/NEUROWEAVE_Complete_Kit-1" target="_blank" rel="noreferrer">Review project files ↗</a></section>

      <footer className="siteFooter"><div className="footerBrand"><span className="brandMark">N<span>W</span></span><span>NEUROWEAVE<small>CONNECTING SIGNALS TO EVIDENCE</small></span></div><div className="footerLinks"><a href="#platform">Platform</a><a href="#datasets">Data sources</a><a href="#team">Team</a><a href="https://github.com/Samadhanbhuse2004/NEUROWEAVE_Complete_Kit-1" target="_blank" rel="noreferrer">GitHub ↗</a></div><p>© 2026 NEUROWEAVE · Research concept and evolving software scaffold.</p></footer>
    </main>
  );
}
