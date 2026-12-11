import ModuleWorkspace from '@/components/module-workspace';

export default function Page() {
  return <ModuleWorkspace
    kind="vault"
    eyebrow="NEUROWEAVE / RECORDS MANAGEMENT"
    title="Private Medical Vault"
    description="A planned personal repository for organizing reports, prescriptions and longitudinal test records."
    accept=".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png,.webp,.edf,.bdf,.csv,.nii,.nii.gz,.dcm,.xlsx,.mp4,.webm"
    formats={['PDF / DOCX', 'Images', 'EEG', 'DICOM / NIfTI', 'CSV / XLSX', 'Video']}
    metrics={[
      { label: 'RECORD GROUPS', value: '06', note: 'Documents, scans and tests' },
      { label: 'FILE PREVIEW', value: 'Local', note: 'Browser-only queue' },
      { label: 'PROTECTION', value: 'Planned', note: 'Auth and private storage required' },
      { label: 'CURRENT MODE', value: 'Demo', note: 'No server upload' },
    ]}
  />;
}
