import ModuleWorkspace from '@/components/module-workspace';

export default function Page() {
  return <ModuleWorkspace
    kind="blood"
    eyebrow="NEUROWEAVE / LAB INTELLIGENCE"
    title="Blood Report Analytics"
    description="A careful workflow for extracting laboratory values while preserving units, source reference intervals and review history."
    accept=".pdf,.csv,.xlsx,.jpg,.jpeg,.png"
    formats={['PDF', 'CSV', 'XLSX', 'JPG / PNG']}
    metrics={[
      { label: 'REPORT TYPES', value: '04', note: 'Document and table inputs' },
      { label: 'VALUE REVIEW', value: 'Manual', note: 'Human confirmation required' },
      { label: 'PROVENANCE', value: 'Source', note: 'Keep lab and unit context' },
      { label: 'CURRENT MODE', value: 'Demo', note: 'Fictional sample values' },
    ]}
  />;
}
