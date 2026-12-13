import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { Sidebar } from '@/components/sidebar';
import { AuthGate } from '@/components/auth-gate';

export const metadata: Metadata = {
  title: 'NEUROWEAVE — Patient & Research Workspace',
  description: 'A dual-workspace neuroscience research prototype for personal health-record organisation and lab-based EEG, MRI and laboratory-data research. Not for clinical diagnosis.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthGate>
          <div className="shell">
            <Sidebar />
            <main className="main">{children}</main>
          </div>
        </AuthGate>
      </body>
    </html>
  );
}
