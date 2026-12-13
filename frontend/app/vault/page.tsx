import ModuleWorkspace from '@/components/module-workspace';

export default function Page() {
  return <ModuleWorkspace
    kind="vault"
    eyebrow="NEUROWEAVE / RECORDS MANAGEMENT"
    title="Private Medical Vault"
    description="An authenticated private repository for uploading, listing, downloading and deleting research files."
    accept=".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png,.webp,.edf,.bdf,.csv,.nii,.nii.gz,.dcm,.xlsx,.mp4,.webm"
    formats={['PDF / DOCX', 'Images', 'EEG', 'DICOM / NIfTI', 'CSV / XLSX', 'Video']}
    metrics={[
      { label: 'RECORD GROUPS', value: '06', note: 'Documents, scans and tests' },
      { label: 'FILE STORAGE', value: 'Private', note: 'Owner-scoped backend files' },
      { label: 'ACCESS CONTROL', value: 'Owner only', note: 'List / download / delete checks' },
      { label: 'CURRENT MODE', value: 'Research', note: 'Backend upload must be enabled' },
    ]}
  />;
}
