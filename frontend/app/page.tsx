'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import styles from './public-home.module.css';
import { HomeAuthPanel } from '@/components/home-auth-panel';

const workspaces = [
  {
    href: '/eeg', number: '01', tag: 'SIGNAL WORKSPACE', title: 'EEG Signal Lab',
    description: 'Upload real EEG recordings, inspect recorded waveforms, review signal-quality heuristics and export reproducible analysis summaries.',
    status: 'EEG analysis workspace', tone: 'mint',
  },
  {
    href: '/vault', number: '02', tag: 'RECORD ORGANISATION', title: 'Medical Vault',
    description: 'Review the record organisation workflow. Private cloud storage availability depends on the connected backend configuration.',
    status: 'Account-scoped records', tone: 'violet',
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
      <div className={styles.visualMeta}><span>EEG</span><span>·</span><span>EEG ONLY</span></div>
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
    let phase = 0;
    let animationFrame = 0;

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = rect.width;
      const height = rect.height;
      const targetWidth = Math.round(width * dpr);
      const targetHeight = Math.round(height * dpr);

      if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
        canvas.width = targetWidth;
        canvas.height = targetHeight;
      }

      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, width, height);
      context.lineWidth = 1;

      context.strokeStyle = 'rgba(110,190,200,.11)';
      for (let x = 0; x < width; x += width / 24) {
        context.beginPath();
        context.moveTo(x, 0);
        context.lineTo(x, height);
        context.stroke();
      }
      for (let y = 0; y < height; y += height / 6) {
        context.beginPath();
        context.moveTo(0, y);
        context.lineTo(width, y);
        context.stroke();
      }

      const labels = ['Fp1-F7', 'F7-T3', 'T3-T5', 'Fp2-F8'];
      labels.forEach((label, channel) => {
        const y = (channel + 0.5) * height / 4;
        context.fillStyle = 'rgba(173,205,210,.65)';
        context.font = '9px ui-monospace, monospace';
        context.fillText(label, 8, y - 12);
        context.beginPath();

        for (let x = 0; x < width; x += 2) {
          const t = x / width * 10;
          const signal =
            Math.sin(t * frequency * .058 + phase + channel * .6) * .39 +
            Math.sin(t * (frequency * .023 + 1.3) + channel) * .15 +
            Math.sin(t * 10.2 + channel * 2) * .06 +
            Math.sin(t * 35 + phase * 2 + channel) * (noise / 100) * .10;
          const pointY = y + signal * height * .36;
          if (x === 0) context.moveTo(x, pointY);
          else context.lineTo(x, pointY);
        }

        context.strokeStyle = channel % 2 ? '#78bff0' : '#65e5cf';
        context.lineWidth = 1.65;
        context.stroke();
      });

      if (!paused && !reduceMotion) {
        phase += .038;
        animationFrame = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => window.cancelAnimationFrame(animationFrame);
  }, [paused, frequency, noise]);

  return (
    <div className={styles.signalPanel}>
      <div className={styles.signalPanelTop}>
        <span><i /> LIVE SYNTHETIC TRACE</span>
        <button type="button" onClick={() => setPaused(value => !value)}>{paused ? 'Resume animation' : 'Pause animation'}</button>
      </div>
      <canvas ref={canvasRef} className={styles.signalCanvas} aria-label="Animated synthetic EEG teaching waveform" />
      <div className={styles.signalControls}>
        <label>
          Frequency <span>{frequency} Hz</span>
          <input type="range" min="4" max="24" value={frequency} onChange={event => setFrequency(Number(event.target.value))} />
        </label>
        <label>
          Noise <span>{noise}%</span>
          <input type="range" min="0" max="60" value={noise} onChange={event => setNoise(Number(event.target.value))} />
        </label>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <div className={styles.page}>
      <header className={styles.topbar}>
        <div><span className={styles.kicker}>EEG · SIGNALS · RESEARCH</span><span className={styles.buildTag}><i/> PUBLIC PROTOTYPE</span></div>
        <nav aria-label="Public site navigation">
          <a href="#workspaces">Workspaces</a><a href="#public-tools">Explore</a><a href="#principles">Principles</a>
          <a href="#account-access" className={styles.navAction}>Sign in</a>
          <a href="#account-access" className={styles.navAction} onClick={() => window.dispatchEvent(new CustomEvent('nw-auth-mode', { detail: 'register' }))}>Create account</a>
        </nav>
      </header>

      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <span className={styles.eyebrow}><i/> PATIENT-CENTRED · EVIDENCE-LINKED · EXPLAINABLE</span>
          <h1>Explore the language of <em>brain signals.</em></h1>
          <p className={styles.lead}>NEUROWEAVE is a student-built neuroscience research prototype exploring how EEG recordings and research documents can be organised into a clearer, source-aware workspace.</p>
          <div className={styles.actions}>
            <a className={styles.primaryButton} href="#account-access">Sign in <span>↗</span></a>
            <a className={styles.secondaryButton} href="#account-access" onClick={() => window.dispatchEvent(new CustomEvent('nw-auth-mode', { detail: 'register' }))}>Create account <span>↗</span></a>
          </div>
          <div className={styles.heroFoot}><span>BUILT AS A RESEARCH PROTOTYPE</span><span>NOT A MEDICAL DEVICE</span></div>
        </div>
        <NeuralVisual />
      </section>

      <HomeAuthPanel />

      <section className={styles.statusStrip} aria-label="Prototype capabilities">
        <article><strong>7</strong><span>EEG file formats</span><small>CSV · EDF · BDF · FIF · BV · SET · MAT</small></article>
        <article><strong>5</strong><span>EEG frequency bands</span><small>Delta · Theta · Alpha · Beta · Gamma</small></article>
        <article><strong>32</strong><span>Channel capacity</span><small>Maximum channels supported by analyzer</small></article>
        <article><strong>01</strong><span>Research workflow</span><small><Link href="/research">Source-linked EEG review ↗</Link></small></article>
      </section>

      <section className={styles.signalSection} aria-labelledby="synthetic-signal-title">
        <div className={styles.signalCopy}>
          <span className={styles.sectionKicker}>04 / SYNTHETIC SIGNAL PREVIEW</span>
          <h2 id="synthetic-signal-title">Watch the signal come alive.</h2>
          <p>A browser-only teaching waveform with adjustable frequency and noise. It is not a patient recording or diagnostic result.</p>
        </div>
        <AnimatedSignalPreview />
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
        <div className={styles.safetyMark}>⌑</div><div><span className={styles.sectionKicker}>PRIVACY + SCIENTIFIC BOUNDARIES</span><h2>Evidence first. No unsupported diagnosis.</h2><p>This public site is an educational research demo. Do not upload identifiable medical records or recordings without appropriate consent and safeguards. EEG outputs are technical research summaries, not diagnoses or seizure predictions. A qualified clinician must interpret health information.</p></div>
      </section>

      <footer className={styles.footer}><div><b>NEURO<span>WEAVE</span></b><small>STUDENT-LED NEUROSCIENCE RESEARCH PROTOTYPE</small></div><div className={styles.footerNames}>Project team · Samadhan Bhuse (Lead) · Swayam Lavange (Collaborator)</div><div className={styles.footerNote}>© 2026 · PUBLIC DEMONSTRATION</div></footer>
    </div>
  );
}
