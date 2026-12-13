import ModuleWorkspace from '@/components/module-workspace';

export default function Page() {
  return <ModuleWorkspace
    kind="blood"
    eyebrow="NEUROWEAVE / LAB INTELLIGENCE"
    title="Blood Report Analytics"
    description="A careful workflow for extracting laboratory values while preserving units, source reference intervals and review history."
    accept=".pdf"
    formats={['Searchable PDF text', 'Optional scanned-page OCR']}
    metrics={[
      { label: 'REPORT INPUT', value: 'PDF', note: 'Searchable text · optional scanned-page OCR' },
      { label: 'VALUE REVIEW', value: 'Manual', note: 'Human confirmation required' },
      { label: 'PROVENANCE', value: 'Source', note: 'Keep lab and unit context' },
      { label: 'CURRENT MODE', value: 'Research', note: 'Source-page review required' },
    ]}
  />;
}
