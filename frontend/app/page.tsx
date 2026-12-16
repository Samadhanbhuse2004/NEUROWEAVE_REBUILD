'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import styles from './public-home.module.css';

const workspaces = [
  {
    href: '/eeg', number: '01', tag: 'SIGNAL WORKSPACE', title: 'EEG Signal Lab',
    description: 'Run the synthetic sample without signing in, or use the authenticated EEG analyzer with synthetic or de-identified research recordings.',
    status: 'DEMO AVAILABLE', tone: 'mint',
  },
  {
    href: '/vault', number: '02', tag: 'RECORD ORGANISATION', title: 'Medical Vault',
    description: 'Preview the owner-scoped file workflow. Persistent hosted Vault uploads are disabled until storage, retention and recovery safeguards are ready.',
    status: 'COMING SOON', tone: 'violet',
  },
];

const publicTools = [
  {
    href: '/research', tag: 'EEG RESEARCH + ANALYTICS', title: 'Research Library',
    description: 'Explore public EEG references and datasets. Private-source Copilot actions require a signed-in account; optional AI answers depend on backend configuration.',
    meta: 'PARTLY AVAILABLE · RESOURCES LIVE', icon: '⌁',
  },
  {
    href: '/awareness/index.html', tag: 'PUBLIC EDUCATION', title: 'Epilepsy Awareness',
    description: 'Read a public education guide to seizure first aid, awareness, preparing for a clinician visit and trusted learning resources.',
    meta: 'AVAILABLE · ENGLISH / MARATHI / HINDI', icon: '✳',
  },
];

function NeuralVisual() {
  return (
    <div className={styles.visual} aria-label="Animated abstract neural network and EEG waveform" role="img">
      <div className={styles.visualGlow} />
      <svg className={styles.neuralSvg} viewBox="0 0 620 480" fill="none" aria-hidden="true">
        <defs>
          <radialGradient id="nwCore"><stop stopColor="#72f4db" stopOpacity=".34"/><stop offset="1" stopColor="#72f4db" stopOpacity="0"/></radialGradient>
          <linearGradient id="nwWave" x1="40" y1="0" x2="580" y2="0" gradientUnits="userSpaceOnUse"><stop stopColor="#6ee7d0" stopOpacity="0"/><stop offset=".4" stopColor="#6ee7d0"/><stop offset="1" stopColor="#83b9ff" stopOpacity=".1"/></linearGradient>
          <filter id="nwBlur"><feGaussianBlur stdDeviation="8"/></filter>
        </defs>
        <circle cx="315" cy="208" r="184" className={styles.orbitOne}/>
        <circle cx="315" cy="208" r="145" className={styles.orbitTwo}/>
        <circle cx="315" cy="208" r="102" fill="url(#nwCore)"/>
        <g className={styles.brainLines}>
          <path d="M315 95c-24-31-70-30-91-5-32-4-54 20-51 49-29 20-29 59-3 79-13 31 7 65 39 68 12 32 51 39 75 18 11-9 22-21 31-35 9 14 20 26 31 35 24 21 63 14 75-18 32-3 52-37 39-68 26-20 26-59-3-79 3-29-19-53-51-49-21-25-67-26-91 5Z"/>
          <path d="M315 95v170M315 130c-32-23-67-9-71 18-26 1-38 30-20 48-16 22-3 49 24 50M315 130c32-23 67-9 71 18 26 1 38 30 20 48 16 22 3 49-24 50M244 148c19 17 21 37 8 55M386 148c-19 17-21 37-8 55M245 205c20-8 35 1 43 18M385 205c-20-8-35 1-43 18M278 267c4-20 17-35 37-42M352 267c-4-20-17-35-37-42"/>
        </g>
        <g className={styles.network}>
          <path d="M112 160 192 124 244 148 315 130 386 148 438 124 518 160M112 160 170 238 232 253 315 265 398 253 460 238 518 160M170 238 192 124M460 238 438 124M232 253 244 148M398 253 386 148M315 130 315 265M170 238 244 148M460 238 386 148"/>
          <path d="M112 160 170 238 232 253 278 267M518 160 460 238 398 253 352 267" className={styles.networkDash}/>
        </g>
        <g className={styles.nodes}>
          <circle cx="112" cy="160" r="5"/><circle cx="192" cy="124" r="5"/><circle cx="244" cy="148" r="5"/><circle cx="315" cy="130" r="6"/><circle cx="386" cy="148" r="5"/><circle cx="438" cy="124" r="5"/><circle cx="518" cy="160" r="5"/>
          <circle cx="170" cy="238" r="5"/><circle cx="232" cy="253" r="5"/><circle cx="315" cy="265" r="6"/><circle cx="398" cy="253" r="5"/><circle cx="460" cy="238" r="5"/>
        </g>
        <circle cx="315" cy="207" r="82" className={styles.corePulse}/>
        <path d="M40 372h64l12-17 15 36 19-68 20 91 20-53 14 11h70l16-19 16 27 18-55 20 83 17-45 15 9h72l14-14 17 25 17-52 17 41 12-20h64" className={styles.waveform}/>
        <path d="M40 372h540" className={styles.waveGuide}/>
      </svg>
      <div className={styles.signalFloat} aria-hidden="true"><b>EEG / SIGNAL</b><span className={styles.miniWave}><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></span><small>SYNTHETIC STREAM</small></div>
      <div className={styles.evidenceFloat} aria-hidden="true"><b>EVIDENCE GRAPH</b><span>Source → finding → review</span></div>
      <div className={styles.researchFloat} aria-hidden="true"><b>RESEARCH MODE</b><span>Human review stays in control</span></div>
      <div className={styles.visualTag}><span className={styles.pulseDot}/><span>NEURAL SIGNAL / SYNTHETIC VISUAL</span></div>
      <div className={styles.visualMeta}><span>EEG SIGNAL</span></div>
    </div>
  );
}

function AnimatedSignalPreview() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [paused, setPaused] = useState(false);
  const [frequency, setFrequency] = useState(10);
  const [noise, setNoise] = useState(18);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const context = canvas.getContext('2d');
    if (!context) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const channelLabels = [
      'Fp1–F7', 'F7–T7', 'T7–P7', 'P7–O1',
      'Fp2–F8', 'F8–T8', 'T8–P8', 'P8–O2',
    ];
    const frontalChannels = new Set([0, 1, 4, 5]);
    let elapsedSeconds = 0;
    let animationFrame = 0;

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const width = rect.width;
      const height = rect.height;
      if (!width || !height) {
        animationFrame = window.requestAnimationFrame(draw);
        return;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetWidth = Math.round(width * dpr);
      const targetHeight = Math.round(height * dpr);
      if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
        canvas.width = targetWidth;
        canvas.height = targetHeight;
      }

      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.fillStyle = '#061722';
      context.fillRect(0, 0, width, height);

      const labelWidth = 72;
      const plotLeft = labelWidth + 12;
      const plotRight = width - 10;
      const plotWidth = Math.max(1, plotRight - plotLeft);
      const rowHeight = height / channelLabels.length;

      // Fine and major paper-grid lines, with a darker channel separator.
      for (let x = plotLeft, step = 0; x <= plotRight; x += 6, step += 1) {
        context.beginPath();
        context.moveTo(x, 0);
        context.lineTo(x, height);
        context.strokeStyle = step % 5 === 0
          ? 'rgba(179, 111, 118, .25)'
          : 'rgba(179, 111, 118, .09)';
        context.lineWidth = step % 5 === 0 ? 1 : 0.6;
        context.stroke();
      }

      for (let y = 0, step = 0; y <= height; y += 6, step += 1) {
        context.beginPath();
        context.moveTo(plotLeft, y);
        context.lineTo(plotRight, y);
        context.strokeStyle = step % 5 === 0
          ? 'rgba(179, 111, 118, .23)'
          : 'rgba(179, 111, 118, .08)';
        context.lineWidth = step % 5 === 0 ? 1 : 0.6;
        context.stroke();
      }

      channelLabels.forEach((label, channel) => {
        const top = channel * rowHeight;
        const baseline = top + rowHeight * 0.52;

        context.fillStyle = channel < 4 ? '#a5c9d2' : '#a9c4e7';
        context.font = '10px ui-monospace, SFMono-Regular, monospace';
        context.textBaseline = 'middle';
        context.fillText(label, 9, baseline);

        context.beginPath();
        context.moveTo(plotLeft, baseline);
        context.lineTo(plotRight, baseline);
        context.strokeStyle = 'rgba(125, 166, 177, .22)';
        context.lineWidth = 0.7;
        context.stroke();

        context.beginPath();
        for (let x = 0; x <= plotWidth; x += 1.5) {
          const time = (x / plotWidth) * 10 + elapsedSeconds;
          const channelOffset = channel * 0.61;
          const dominant = Math.sin(2 * Math.PI * (frequency + (channel % 3) * 0.17) * time + channelOffset);
          const theta = Math.sin(2 * Math.PI * (5.2 + channel * 0.08) * time + channelOffset * 1.4);
          const slow = Math.sin(2 * Math.PI * (1.05 + (channel % 2) * 0.12) * time + channelOffset * 0.7);
          const beta = Math.sin(2 * Math.PI * (18 + channel * 0.4) * time + channelOffset * 2);
          const muscle = Math.sin(2 * Math.PI * (34 + channel) * time + channelOffset * 2.3);
          const blinkPhase = ((time + 1.1) % 4.6);
          const blink = frontalChannels.has(channel)
            ? Math.exp(-Math.pow((blinkPhase - 0.75) / 0.16, 2))
            : 0;
          const artifact = (noise / 100) * (
            0.22 * muscle +
            0.11 * Math.sin(2 * Math.PI * 47 * time + channelOffset)
          );

          const signal =
            0.30 * dominant +
            0.15 * theta +
            0.20 * slow +
            0.075 * beta +
            0.58 * blink +
            artifact;
          const pointY = baseline - signal * rowHeight * 0.43;

          if (x === 0) context.moveTo(plotLeft + x, pointY);
          else context.lineTo(plotLeft + x, pointY);
        }

        context.strokeStyle = channel < 4 ? '#74e5d0' : '#91bbf1';
        context.lineWidth = 1.25;
        context.lineJoin = 'round';
        context.stroke();
      });

      // A subtle sweep marker makes the scrolling display easier to read.
      const sweepX = plotLeft + ((elapsedSeconds * 30) % plotWidth);
      context.beginPath();
      context.moveTo(sweepX, 0);
      context.lineTo(sweepX, height);
      context.strokeStyle = 'rgba(151, 218, 207, .18)';
      context.lineWidth = 1;
      context.stroke();

      if (!paused && !reduceMotion) {
        elapsedSeconds += 0.018;
        animationFrame = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => window.cancelAnimationFrame(animationFrame);
  }, [paused, frequency, noise]);

  return (
    <div className={styles.signalPanel}>
      <div className={styles.signalPanelTop}>
        <span><i /> SYNTHETIC TRACE · 8 CHANNEL</span>
        <span className={styles.signalPanelReadout}>10 s WINDOW · BIPOLAR MONTAGE</span>
        <button type="button" onClick={() => setPaused(value => !value)}>
          {paused ? 'Resume trace' : 'Pause trace'}
        </button>
      </div>
      <canvas
        ref={canvasRef}
        className={styles.signalCanvas}
        role="img"
        aria-label="Eight-channel simulated EEG waveform in a longitudinal bipolar montage. The traces are synthetic teaching data, not a patient recording."
      />
      <div className={styles.signalControls}>
        <label>
          Dominant rhythm <span>{frequency} Hz</span>
          <input type="range" min="4" max="24" value={frequency} onChange={event => setFrequency(Number(event.target.value))} />
        </label>
        <label>
          Artifact / noise <span>{noise}%</span>
          <input type="range" min="0" max="60" value={noise} onChange={event => setNoise(Number(event.target.value))} />
        </label>
      </div>
      <p className={styles.signalDisclaimer}>Simulated teaching trace · normalized amplitude · not a patient recording or diagnostic result.</p>
    </div>
  );
}

export default function Home() {
  return (
    <div className={styles.page}>
      <header className={styles.topbar}>
        <div><span className={styles.kicker}>EEG · SIGNALS · RESEARCH</span><span className={styles.buildTag}><i/> PUBLIC PROTOTYPE</span></div>
        <nav aria-label="Public site navigation">
          <a href="#workspaces">Workspaces</a><a href="#public-tools">Explore</a><a href="#principles">Principles</a><Link href="/account" className={styles.navAction}>Sign in</Link>
        </nav>
      </header>

      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}><i/> PATIENT-CENTRED · EVIDENCE-LINKED · EXPLAINABLE</span>
          <h1>Explore the language of <em>brain signals.</em></h1>
          <p className={styles.lead}>NEUROWEAVE is a student-built neuroscience research prototype exploring EEG recordings through explainable signal processing, source-aware research and accessible learning.</p>
          <div className={styles.actions}>
            <Link href="/eeg?demo=1" className={styles.primaryButton}>Try sample EEG demo <span aria-hidden="true">↗</span></Link>
            <Link href="/account" className={styles.secondaryButton}>Sign in</Link>
          </div>
          <div className={styles.heroFoot}><span>BUILT AS A RESEARCH PROTOTYPE</span><span>NOT A MEDICAL DEVICE</span></div>
        </div>
        <NeuralVisual />
      </section>

      <section className={styles.signalSection} aria-labelledby="synthetic-signal-title">
        <div className={styles.signalCopy}>
          <span className={styles.sectionKicker}>04 / SYNTHETIC SIGNAL PREVIEW</span>
          <h2 id="synthetic-signal-title">Watch the signal come alive.</h2>
          <p>A browser-only teaching waveform with adjustable frequency and noise. It is not a patient recording or diagnostic result.</p>
        </div>
        <AnimatedSignalPreview />
      </section>

      <section className={styles.statusStrip} aria-label="Prototype capabilities">
        <article><strong>7</strong><span>EEG file formats</span><small>CSV · EDF · BDF · FIF · BV · SET · MAT</small></article>
        <article><strong>5</strong><span>EEG frequency bands</span><small>Delta · Theta · Alpha · Beta · Gamma</small></article>
        <article><strong>32</strong><span>Channel capacity</span><small>Maximum channels supported by analyzer</small></article>
        <article><strong>EEG</strong><span>Focused scope</span><small><Link href="/research">One signal pipeline · five bands ↗</Link></small></article>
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
              <span className={styles.toolIcon}>{item.icon}</span><span className={styles.cardStatus}>{item.meta.split(' · ')[0]}</span><span className={styles.cardTag}>{item.tag}</span><h3>{item.title}</h3><p>{item.description}</p><span className={styles.toolMeta}>{item.meta}</span><span className={styles.cardLink}>Explore <b>↗</b></span>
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
        <div className={styles.safetyMark}>⌑</div><div><span className={styles.sectionKicker}>PRIVACY + SCIENTIFIC BOUNDARIES</span><h2>Evidence first. No unsupported diagnosis.</h2><p>This public site is an educational research prototype. Do not upload identifiable medical records or recordings without appropriate consent and safeguards. EEG outputs are technical research summaries, not diagnoses or seizure predictions. A qualified clinician must interpret health information.</p></div>
      </section>

      <footer className={styles.footer}><div><b>NEURO<span>WEAVE</span></b><small>STUDENT-LED NEUROSCIENCE RESEARCH PROTOTYPE</small></div><div className={styles.footerNames}>Project team · Samadhan Bhuse (Lead) · Swayam Lavange (Collaborator)</div><div className={styles.footerNote}>© 2026 · PUBLIC RESEARCH PROTOTYPE</div></footer>
    </div>
  );
}
