'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { API_BASE_URL } from '@/lib/api';
import {
  Activity, BrainCircuit, Scan, Droplets, FolderLock,
  FlaskConical, BookOpen, Users, LayoutDashboard, UserRound, LayoutGrid, Building2, HeartPulse, Bot
} from 'lucide-react';

const links = [
  { href: '/', label: 'Overview', icon: LayoutDashboard },
  { href: '/workspaces', label: 'Choose Workspace', icon: LayoutGrid },
  { href: '/patient', label: 'Patient Workspace', icon: HeartPulse },
  { href: '/lab', label: 'Lab Management', icon: Building2 },
  { href: '/eeg', label: 'EEG Signal Lab', icon: Activity },
  { href: '/mri', label: 'MRI Research Lab', icon: Scan },
  { href: '/blood', label: 'Blood Analytics', icon: Droplets },
  { href: '/vault', label: 'Medical Vault', icon: FolderLock },
  { href: '/research', label: 'Research Library', icon: BookOpen },
  { href: '/assistant', label: 'AI Assistant', icon: Bot },
  { href: '/models', label: 'Research Copilot', icon: FlaskConical },
  { href: '/team', label: 'Team & Mission', icon: Users },
  { href: '/account', label: 'Account', icon: UserRound },
];

export function Sidebar() {
  const pathname = usePathname();
  const [accountType, setAccountType] = useState<'patient' | 'researcher' | null>(null);

  useEffect(() => {
    let active = true;
    fetch(API_BASE_URL + '/auth/me', { credentials: 'include', cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(account => { if (active && (account?.account_type === 'patient' || account?.account_type === 'researcher')) setAccountType(account.account_type); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [pathname]);

  const visibleLinks = links.filter(item => {
    if (accountType === 'patient' && (item.href === '/lab' || item.href === '/models')) return false;
    if (accountType === 'researcher' && item.href === '/patient') return false;
    return true;
  });

  return (
    <aside className="sidebar">
      <Link href="/" className="brand" aria-label="NEUROWEAVE home">
        <span className="brandmark"><BrainCircuit size={22} /></span>
        <span>NEURO<span className="mint">WEAVE</span><small>RESEARCH INTELLIGENCE</small></span>
      </Link>

      <div className="workspace"><span className="live-dot" /> WORKSPACE HUB</div>

      <nav aria-label="Main navigation">
        {visibleLinks.map(({ href, label, icon: Icon }) => {
          const active = href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              className={`navlink${active ? ' active' : ''}`}
              href={href}
              key={href}
              aria-current={active ? 'page' : undefined}
            >
              <Icon size={17} />
              <span>{label}</span>
              {label === 'Medical Vault' && <span className="lock-tag">PRIVATE</span>}
            </Link>
          );
        })}
      </nav>

      <div className="sidebar-bottom">
        <div className="avatar" aria-hidden="true">NW</div>
        <div><b>Research workspace</b><small>Private prototype</small></div>
        <span className="online" title="Local prototype" />
      </div>
    </aside>
  );
}
