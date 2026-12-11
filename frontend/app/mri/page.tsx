import ModuleWorkspace from '@/components/module-workspace';

export default function Page() {
  return <ModuleWorkspace
    kind="mri"
    eyebrow="NEUROWEAVE / IMAGING INTELLIGENCE"
    title="MRI Research Lab"
    description="A structured imaging workspace for brain MRI studies, DICOM series and NIfTI volumes."
    accept=".dcm,.dicom,.nii,.nii.gz,.jpg,.jpeg,.png"
    formats={['DICOM', 'NIfTI', 'NIfTI GZ', 'JPG / PNG']}
    metrics={[
      { label: 'IMAGING FORMATS', value: '04', note: 'DICOM and NIfTI focus' },
      { label: 'VIEWER', value: 'OHIF', note: 'Integration planned' },
      { label: 'ARCHIVE', value: 'DICOMweb', note: 'Orthanc pathway planned' },
      { label: 'CURRENT MODE', value: 'Demo', note: 'Illustrative slice navigator' },
    ]}
  />;
}
