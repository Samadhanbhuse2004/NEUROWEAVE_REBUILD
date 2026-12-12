'use client';

import { useMemo, useState } from 'react';
import { Activity, Pause, Play, RotateCcw } from 'lucide-react';

type Channel = {
  id: string;
  name: string;
  color: string;
  center: number;
  phase: number;
};

const channels: Channel[] = [
  { id: 'fp1', name: 'Fp1–F7', color: '#6de0cb', center: 42, phase: 0 },
  { id: 'fp2', name: 'Fp2–F8', color: '#82a9e8', center: 120, phase: 1.4 },
  { id: 'c3', name: 'C3–P3', color: '#d2a2e9', center: 198, phase: 2.8 },
];

function createWave(
  center: number,
  amplitude: number,
  cycles: number,
  phase: number
) {
  const points = Array.from({ length: 181 }, (_, index) => {
    const x = (index / 180) * 720;
    const t = (index / 180) * cycles * Math.PI * 2;

    const signal =
      Math.sin(t + phase) * 0.48 +
      Math.sin(t * 2.7 + phase * 1.3) * 0.19 +
      Math.sin(t * 5.2 + phase * 0.7) * 0.08 +
      Math.sin(t * 0.37 + phase) * 0.15;

    const y = center - signal * 31 * amplitude;

    return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
  });

  return points.join(' ');
}

export default function EegSignalLab() {
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [amplitude, setAmplitude] = useState(1);
  const [windowSize, setWindowSize] = useState(10);
  const [selected, setSelected] = useState<string[]>(['fp1', 'fp2', 'c3']);

  const visibleChannels = useMemo(
    () => channels.filter(channel => selected.includes(channel.id)),
    [selected]
  );

  function toggleChannel(id: string) {
    setSelected(current =>
      current.includes(id)
        ? current.filter(item => item !== id)
        : [...current, id]
    );
  }

  function resetDemo() {
    setPlaying(true);
    setSpeed(1);
    setAmplitude(1);
    setWindowSize(10);
    setSelected(['fp1', 'fp2', 'c3']);
  }

  return (
    <div className="eeg-lab">
      <div className="eeg-toolbar">
        <div className="eeg-live-indicator">
          <span className={playing ? 'eeg-live-dot' : 'eeg-paused-dot'} />
          {playing ? 'SIMULATION RUNNING' : 'SIMULATION PAUSED'}
        </div>

        <div className="eeg-actions">
          <button
            type="button"
            className="eeg-action-button"
            onClick={() => setPlaying(value => !value)}
          >
            {playing ? <Pause size={14} /> : <Play size={14} />}
            {playing ? 'Pause' : 'Play'}
          </button>

          <button
            type="button"
            className="eeg-action-button"
            onClick={resetDemo}
          >
            <RotateCcw size={14} />
            Reset
          </button>
        </div>
      </div>

      <div className="eeg-chart">
        <div className="eeg-axis-labels">
          <span>AMPLITUDE · a.u.</span>
          <span>{windowSize}s VISIBLE WINDOW</span>
        </div>

        <svg
          viewBox="0 0 720 240"
          role="img"
          aria-label="Synthetic EEG waveform with three selectable channels"
        >
          {[42, 120, 198].map(y => (
            <line
              key={y}
              x1="0"
              x2="720"
              y1={y}
              y2={y}
              className="chart-grid"
            />
          ))}

          {Array.from({ length: 13 }, (_, index) => (
            <line
              key={index}
              x1={index * 60}
              x2={index * 60}
              y1="8"
              y2="232"
              className="eeg-vertical-grid"
            />
          ))}

          {visibleChannels.map(channel => (
            <path
              key={channel.id}
              d={createWave(
                channel.center,
                amplitude,
                windowSize / 4,
                channel.phase
              )}
              fill="none"
              stroke={channel.color}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}

          <line
            x1="0"
            x2="0"
            y1="5"
            y2="235"
            className={`eeg-sweep ${playing ? 'is-playing' : ''}`}
            style={{ animationDuration: `${3 / speed}s` }}
          />
        </svg>

        {!visibleChannels.length && (
          <div className="eeg-empty-overlay">
            Select at least one channel to view its waveform.
          </div>
        )}
      </div>

      <div className="eeg-channel-selector">
        <span className="eeg-control-heading">CHANNELS</span>

        {channels.map(channel => {
          const active = selected.includes(channel.id);

          return (
            <button
              type="button"
              key={channel.id}
              className={`eeg-channel-button ${active ? 'active' : ''}`}
              onClick={() => toggleChannel(channel.id)}
              aria-pressed={active}
            >
              <i style={{ background: channel.color }} />
              {channel.name}
            </button>
          );
        })}
      </div>

      <div className="eeg-controls">
        <label className="eeg-control">
          <span>Signal amplitude</span>
          <b>{amplitude.toFixed(1)}×</b>
          <input
            type="range"
            min="0.5"
            max="2"
            step="0.1"
            value={amplitude}
            onChange={event => setAmplitude(Number(event.target.value))}
          />
        </label>

        <label className="eeg-control">
          <span>Playback speed</span>
          <b>{speed.toFixed(1)}×</b>
          <input
            type="range"
            min="0.5"
            max="2"
            step="0.1"
            value={speed}
            onChange={event => setSpeed(Number(event.target.value))}
          />
        </label>

        <label className="eeg-control">
          <span>Visible time window</span>
          <b>{windowSize} seconds</b>
          <input
            type="range"
            min="5"
            max="30"
            step="1"
            value={windowSize}
            onChange={event => setWindowSize(Number(event.target.value))}
          />
        </label>
      </div>

      <div className="eeg-footnote">
        <Activity size={13} />
        Synthetic signal simulation · Arbitrary units · Not clinical EEG data
      </div>
    </div>
  );
}
