import ModuleWorkspace from '@/components/module-workspace';

export default function Page() {
  return <ModuleWorkspace
    kind="eeg"
    eyebrow="NEUROWEAVE / SIGNAL INTELLIGENCE"
    title="EEG Signal Lab"
    description="A workspace for electroencephalography files, channel review and reproducible signal-processing experiments."
    accept=".edf,.bdf,.csv,.vhdr,.vmrk,.eeg,.set"
    formats={['EDF / EDF+', 'BDF', 'CSV', 'BrainVision', 'EEGLAB SET']}
    metrics={[
      { label: 'SUPPORTED INPUTS', value: '05+', note: 'Formats planned for ingestion' },
      { label: 'SIGNAL VIEW', value: '3 ch', note: 'Synthetic channels displayed' },
      { label: 'PROCESSING', value: 'MNE', note: 'Python pipeline integration planned' },
      { label: 'CURRENT MODE', value: 'Demo', note: 'No clinical interpretation' },
    ]}
  />;
}
