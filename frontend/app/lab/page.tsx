'use client';

import { API_BASE_URL, fetchWithTimeout } from '@/lib/api';

import Link from 'next/link';
import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity, ArrowDownToLine, Building2, ClipboardList, LoaderCircle,
  Plus, RefreshCw, ShieldCheck, UserPlus, Users, XCircle,
} from 'lucide-react';
import styles from './lab.module.css';

type Organization = {
  id: number;
  name: string;
  role: 'owner' | 'admin' | 'researcher' | 'technician' | 'reviewer';
  member_count: number;
  created_at: string;
};
type Member = {
  user_id: number;
  email: string;
  role: Organization['role'];
  joined_at: string;
};
type AuditEvent = {
  id: number;
  action: string;
  resource_type: string;
  resource_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
};
type Workspace = {
  user_id: number;
  email: string;
  account_type: 'patient' | 'researcher';
  organizations: Organization[];
};

const apiBase = API_BASE_URL;

async function responseMessage(response: Response, fallback: string) {
  try {
    const body = await response.json();
    return typeof body.detail === 'string' ? body.detail : fallback;
  } catch {
    return fallback;
  }
}

export default function LabManagementPage() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [selectedOrgId, setSelectedOrgId] = useState<number | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [organizationName, setOrganizationName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<'admin' | 'researcher' | 'technician' | 'reviewer'>('researcher');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedOrganization = useMemo(
    () => workspace?.organizations.find(item => item.id === selectedOrgId) ?? null,
    [workspace, selectedOrgId],
  );
  const canManage = selectedOrganization?.role === 'owner' || selectedOrganization?.role === 'admin';

  const loadWorkspace = useCallback(async () => {
    if (!apiBase) {
      setLoading(false);
      setError('The authentication API is not configured in this website build.');
      return;
    }
    try {
      const response = await fetchWithTimeout(`${apiBase}/workspaces/me`, { credentials: 'include' }, 15000);
      if (response.status === 401) {
        setWorkspace(null);
        setNotice('Sign in with a Researcher account to create or join a lab workspace.');
        return;
      }
      if (!response.ok) throw new Error(await responseMessage(response, 'Could not load workspace details.'));
      const data = await response.json() as Workspace;
      setWorkspace(data);
      setSelectedOrgId(current =>
        data.organizations.some(item => item.id === current)
          ? current
          : (data.organizations[0]?.id ?? null),
      );
      setNotice('');
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load workspace.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadWorkspace(); }, [loadWorkspace]);

  useEffect(() => {
    if (!apiBase || !selectedOrgId || !workspace) {
      setMembers([]);
      setEvents([]);
      return;
    }
    let active = true;
    async function loadOrganization() {
      try {
        const [memberResponse, auditResponse] = await Promise.all([
          fetchWithTimeout(`${apiBase}/organizations/${selectedOrgId}/members`, { credentials: 'include' }, 15000),
          canManage
            ? fetchWithTimeout(`${apiBase}/organizations/${selectedOrgId}/audit`, { credentials: 'include' }, 15000)
            : Promise.resolve(null),
        ]);
        if (!memberResponse.ok) throw new Error(await responseMessage(memberResponse, 'Could not load lab members.'));
        const memberData = await memberResponse.json();
        const auditData = auditResponse?.ok ? await auditResponse.json() : { events: [] };
        if (active) {
          setMembers(memberData.members ?? []);
          setEvents(auditData.events ?? []);
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : 'Could not load lab details.');
      }
    }
    void loadOrganization();
    return () => { active = false; };
  }, [selectedOrgId, workspace, canManage]);

  async function csrfHeaders() {
    if (!apiBase) throw new Error('Authentication API is not configured.');
    const response = await fetchWithTimeout(`${apiBase}/auth/csrf`, { credentials: 'include' }, 12000);
    if (!response.ok) throw new Error(await responseMessage(response, 'Please sign in again.'));
    const data = await response.json() as { csrf_token: string };
    return { 'X-CSRF-Token': data.csrf_token };
  }

  async function createOrganization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!apiBase) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const headers = await csrfHeaders();
      const response = await fetchWithTimeout(`${apiBase}/organizations`, {
        method: 'POST',
        credentials: 'include',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: organizationName }),
      }, 20000);
      if (!response.ok) throw new Error(await responseMessage(response, 'Could not create lab workspace.'));
      const created = await response.json() as { id: number };
      setOrganizationName('');
      setSelectedOrgId(created.id);
      setNotice('Lab workspace created. You are its owner.');
      await loadWorkspace();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not create lab workspace.');
    } finally { setBusy(false); }
  }

  async function addMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!apiBase || !selectedOrgId) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const headers = await csrfHeaders();
      const response = await fetchWithTimeout(`${apiBase}/organizations/${selectedOrgId}/members`, {
        method: 'POST',
        credentials: 'include',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: memberEmail, role: memberRole }),
      }, 20000);
      if (!response.ok) throw new Error(await responseMessage(response, 'Could not add lab member.'));
      setMemberEmail('');
      setNotice('Registered researcher added to this lab.');
      await loadWorkspace();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not add lab member.');
    } finally { setBusy(false); }
  }


  async function leaveOrganization() {
    if (!apiBase || !selectedOrgId) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const headers = await csrfHeaders();
      const response = await fetchWithTimeout(`${apiBase}/organizations/${selectedOrgId}/leave`, {
        method: 'POST', credentials: 'include', headers,
      }, 15000);
      if (!response.ok) throw new Error(await responseMessage(response, 'Could not leave this lab.'));
      setSelectedOrgId(null);
      setNotice('You have left the lab workspace.');
      await loadWorkspace();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not leave this lab.');
    } finally { setBusy(false); }
  }

  async function removeMember(member: Member) {
    if (!apiBase || !selectedOrgId) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const headers = await csrfHeaders();
      const response = await fetchWithTimeout(
        `${apiBase}/organizations/${selectedOrgId}/members/${member.user_id}`,
        { method: 'DELETE', credentials: 'include', headers },
        15000,
      );
      if (!response.ok) throw new Error(await responseMessage(response, 'Could not remove member.'));
      setNotice(`${member.email} removed from the lab.`);
      await loadWorkspace();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not remove member.');
    } finally { setBusy(false); }
  }

  if (loading) {
    return <main className={styles.page}><div className={styles.loading}><LoaderCircle className={styles.spin} /> Loading lab workspace…</div></main>;
  }

  if (!apiBase) {
    return (
      <main className={styles.page}>
        <PageHeading />
        <Notice tone="warning">The authentication API is not configured for this build. Lab management is unavailable.</Notice>
      </main>
    );
  }

  if (!workspace) {
    return (
      <main className={styles.page}>
        <PageHeading />
        <Notice tone="info">{notice || 'Sign in to continue.'}</Notice>
        {error && <Notice tone="warning">{error}</Notice>}
        <Link className={styles.primaryLink} href="/account">Open Account &amp; sign in</Link>
      </main>
    );
  }

  if (workspace.account_type !== 'researcher') {
    return (
      <main className={styles.page}>
        <PageHeading />
        <Notice tone="info">
          This account is registered as Patient / Individual. Lab workspaces require a Researcher account.
          Sign out and register a separate Researcher account to create or join a lab.
        </Notice>
        <Link className={styles.primaryLink} href="/account">Manage account</Link>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <PageHeading />
      <div className={styles.topRow}>
        <div>
          <span className={styles.userTag}><ShieldCheck size={14} /> SIGNED IN AS RESEARCHER</span>
          <p className={styles.subtle}>{workspace.email}</p>
        </div>
        <button className={styles.secondaryButton} type="button" onClick={() => void loadWorkspace()}>
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      {error && <Notice tone="warning">{error}</Notice>}
      {notice && <Notice tone="success">{notice}</Notice>}

      <section className={styles.createCard}>
        <div className={styles.sectionTitle}>
          <span className={styles.sectionIcon}><Plus size={18} /></span>
          <div><h2>Create a lab workspace</h2><p>Start a separate organization space for a research team.</p></div>
        </div>
        <form className={styles.inlineForm} onSubmit={createOrganization}>
          <label className={styles.srOnly} htmlFor="organization-name">Lab or research group name</label>
          <input id="organization-name" value={organizationName} onChange={event => setOrganizationName(event.target.value)} placeholder="e.g. Neuroinformatics Research Group" minLength={2} maxLength={120} required />
          <button className={styles.primaryButton} type="submit" disabled={busy}><Plus size={16} /> Create lab</button>
        </form>
      </section>

      <section className={styles.orgSection}>
        <div className={styles.sectionHeading}>
          <div><span className={styles.kicker}>YOUR RESEARCH TEAMS</span><h2>Lab workspaces</h2></div>
          <span className={styles.count}>{workspace.organizations.length} total</span>
        </div>

        {workspace.organizations.length === 0 ? (
          <div className={styles.empty}>
            <Building2 size={25} />
            <h3>No lab workspace yet</h3>
            <p>Create one above. Team members must register with a Researcher account before an owner or admin can add them.</p>
          </div>
        ) : (
          <div className={styles.labLayout}>
            <aside className={styles.orgList} aria-label="Lab workspace selector">
              {workspace.organizations.map(org => (
                <button key={org.id} type="button" className={selectedOrgId === org.id ? styles.orgActive : styles.orgButton} onClick={() => setSelectedOrgId(org.id)}>
                  <Building2 size={17} />
                  <span><b>{org.name}</b><small>{org.role} · {org.member_count} members</small></span>
                </button>
              ))}
            </aside>

            {selectedOrganization && (
              <div className={styles.detail}>
                <div className={styles.detailHeader}>
                  <div><span className={styles.kicker}>SELECTED LAB</span><h3>{selectedOrganization.name}</h3><p>{selectedOrganization.member_count} members · Your role: {selectedOrganization.role}</p></div>
                  <div className={styles.headerActions}>
                    <span className={styles.roleBadge}>{selectedOrganization.role}</span>
                    {selectedOrganization.role !== 'owner' && (
                      <button className={styles.secondaryButton} type="button" disabled={busy} onClick={() => void leaveOrganization()}>Leave lab</button>
                    )}
                  </div>
                </div>

                <div className={styles.memberHeader}><h4><Users size={16} /> Team members</h4><span>{members.length} accounts</span></div>
                <div className={styles.memberList}>
                  {members.map(member => (
                    <div className={styles.memberRow} key={member.user_id}>
                      <div className={styles.avatar}>{member.email.slice(0, 1).toUpperCase()}</div>
                      <div className={styles.memberText}><b>{member.email}</b><small>Joined {new Date(member.joined_at).toLocaleDateString()}</small></div>
                      <span className={styles.memberRole}>{member.role}</span>
                      {canManage && member.role !== 'owner' && (
                        <button className={styles.iconButton} type="button" disabled={busy} aria-label={`Remove ${member.email}`} title="Remove member" onClick={() => void removeMember(member)}><XCircle size={16} /></button>
                      )}
                    </div>
                  ))}
                  {members.length === 0 && <p className={styles.subtle}>No team members found.</p>}
                </div>

                {canManage && (
                  <form className={styles.addMember} onSubmit={addMember}>
                    <h4><UserPlus size={16} /> Add an existing researcher</h4>
                    <p>Only an already registered Researcher account can be added. This prototype does not send email invitations.</p>
                    <div className={styles.inlineForm}>
                      <label className={styles.srOnly} htmlFor="member-email">Researcher email</label>
                      <input id="member-email" type="email" value={memberEmail} onChange={event => setMemberEmail(event.target.value)} placeholder="researcher@example.com" required />
                      <label className={styles.srOnly} htmlFor="member-role">Lab role</label>
                      <select id="member-role" value={memberRole} onChange={event => setMemberRole(event.target.value as typeof memberRole)}>
                        <option value="researcher">Researcher</option>
                        <option value="technician">Technician</option>
                        <option value="reviewer">Reviewer</option>
                        {selectedOrganization.role === 'owner' && <option value="admin">Admin</option>}
                      </select>
                      <button className={styles.primaryButton} type="submit" disabled={busy}><UserPlus size={16} /> Add</button>
                    </div>
                  </form>
                )}

                {canManage && (
                  <div className={styles.audit}>
                    <h4><ClipboardList size={16} /> Recent audit events</h4>
                    {events.length === 0 ? <p className={styles.subtle}>No events recorded yet.</p> : events.map(event => (
                      <div className={styles.auditRow} key={event.id}>
                        <span>{event.action.replace(/\./g, ' ')}</span>
                        <small>{new Date(event.created_at).toLocaleString()}</small>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      <section className={styles.nextModules}>
        <div><Activity size={19} /><span><b>Research processing</b><small>Open the EEG analysis workflow using synthetic or de-identified recordings.</small></span></div>
        <div className={styles.moduleLinks}>
          <Link href="/research">EEG Research Library <ArrowDownToLine size={13} /></Link>
          <Link href="/eeg">EEG <ArrowDownToLine size={13} /></Link>
          <Link href="/research">Library <ArrowDownToLine size={13} /></Link>
        </div>
      </section>

      <div className={styles.disclaimer}>
        Lab membership and audit management are prototype foundations. Dataset records are not yet shared across members, and this deployment is not approved for identifiable patient data.
      </div>
    </main>
  );
}

function PageHeading() {
  return (
    <header className={styles.header}>
      <p className={styles.kicker}>NEUROWEAVE / ORGANIZATION MANAGEMENT</p>
      <h1>Lab &amp; Research Workspace</h1>
      <p>Create a research group, manage registered researcher accounts and review organization activity. Access is checked by the backend for every operation.</p>
    </header>
  );
}

function Notice({ children, tone }: { children: ReactNode; tone: 'info' | 'warning' | 'success' }) {
  return <div className={styles.notice} data-tone={tone}><ShieldCheck size={17} /><span>{children}</span></div>;
}
