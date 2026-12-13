import ModuleWorkspace from '@/components/module-workspace';

export default function Page() {
  return <ModuleWorkspace
    kind="mri"
    eyebrow="NEUROWEAVE / IMAGING INTELLIGENCE"
    title="MRI Research Lab"
    description="A structured imaging workspace for brain MRI studies, DICOM series and NIfTI volumes."
    accept=".dcm,.nii,.nii.gz,.zip"
    formats={['NIfTI', 'NIfTI GZ', 'DICOM', 'DICOM ZIP']}
    metrics={[
      { label: 'IMAGING FORMATS', value: 'NIfTI + DICOM', note: 'Single volume or one series ZIP' },
      { label: 'PREVIEW', value: '3-PLANE', note: 'Axial, coronal and sagittal central slices' },
      { label: 'ARCHIVE', value: 'DICOMweb', note: 'Orthanc pathway planned' },
      { label: 'CURRENT MODE', value: 'Research', note: 'Temporary file inspection' },
    ]}
  />;
}
