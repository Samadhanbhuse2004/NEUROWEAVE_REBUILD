import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { Sidebar } from '@/components/sidebar';
import { AuthGate } from '@/components/auth-gate';
import SiteFooter from '@/components/site-footer';

export const metadata: Metadata = {
  title: 'NEUROWEAVE — Patient & Research Workspace',
  description: 'An EEG-focused neuroscience research prototype for waveform visualisation, signal processing and source-aware research summaries. Not for clinical diagnosis.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthGate>
          <div className="shell">
            <Sidebar />
            <main className="main">{children}<SiteFooter /></main>
          </div>
        </AuthGate>
      </body>
    </html>
  );
}
