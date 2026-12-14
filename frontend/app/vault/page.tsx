import ModuleWorkspace from '@/components/module-workspace';

export default function Page() {
  return <ModuleWorkspace
    kind="vault"
    eyebrow="NEUROWEAVE / RECORDS MANAGEMENT"
    title="Private Medical Vault"
    description="A clearly labelled demo view of record organisation. Private uploads stay disabled until durable storage and security controls are configured."
    accept=".pdf,.png,.jpg,.jpeg,.csv,.edf,.nii,.nii.gz,.dcm,.zip"
    formats={['PDF', 'PNG / JPEG', 'CSV', 'EDF', 'NIfTI', 'DICOM', 'ZIP']}
    metrics={[
      { label: 'RECORD GROUPS', value: '06', note: 'Documents, scans and tests' },
      { label: 'FILE STORAGE', value: 'Demo only', note: 'No durable upload storage enabled' },
      { label: 'ACCESS CONTROL', value: 'Owner only', note: 'List / download / delete checks' },
      { label: 'CURRENT MODE', value: 'Upload off', note: 'Illustrative files only' },
    ]}
  />;
}
