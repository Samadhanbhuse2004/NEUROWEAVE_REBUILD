import './globals.css';
import type { Metadata } from 'next';
import { Sidebar } from '@/components/sidebar';
export const metadata: Metadata = { title: 'NEUROWEAVE | Neuroscience Research Intelligence', description: 'A multimodal neuroscience research and evidence-intelligence workspace.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><div className="shell"><Sidebar/><main className="main">{children}</main></div></body></html>;
}
