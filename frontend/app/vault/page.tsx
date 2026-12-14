import ModuleWorkspace from '@/components/module-workspace';

export default function Page() {
  return <ModuleWorkspace
    kind="vault"
    eyebrow="NEUROWEAVE / RECORDS MANAGEMENT"
    title="Private Medical Vault"
    description="A clearly labelled demo view of record organisation. Private uploads stay disabled until durable storage and security controls are configured."
    accept=".csv,.edf,.bdf,.fif,.fif.gz,.set,.mat,.vhdr,.eeg,.vmrk,.zip"
    formats={['CSV', 'EDF', 'BDF', 'FIF', 'SET', 'MAT', 'BrainVision ZIP']}
    metrics={[
      { label: 'EEG FORMATS', value: '07', note: 'Supported recording formats' },
      { label: 'FILE STORAGE', value: 'Demo only', note: 'No durable upload storage enabled' },
      { label: 'ACCESS CONTROL', value: 'Owner only', note: 'List / download / delete checks' },
      { label: 'CURRENT MODE', value: 'Upload off', note: 'Illustrative files only' },
    ]}
  />;
}
