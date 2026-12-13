import ModuleWorkspace from '@/components/module-workspace';

export default function Page() {
  return <ModuleWorkspace
    kind="vault"
    eyebrow="NEUROWEAVE / RECORDS MANAGEMENT"
    title="Private Medical Vault"
    description="An authenticated private repository for uploading, listing, downloading and deleting research files."
    accept=".pdf,.png,.jpg,.jpeg,.csv,.edf,.nii,.nii.gz,.dcm,.zip"
    formats={['PDF', 'PNG / JPEG', 'CSV', 'EDF', 'NIfTI', 'DICOM', 'ZIP']}
    metrics={[
      { label: 'RECORD GROUPS', value: '06', note: 'Documents, scans and tests' },
      { label: 'FILE STORAGE', value: 'Private', note: 'Owner-scoped backend files' },
      { label: 'ACCESS CONTROL', value: 'Owner only', note: 'List / download / delete checks' },
      { label: 'CURRENT MODE', value: 'Research', note: 'Durable private storage required' },
    ]}
  />;
}
