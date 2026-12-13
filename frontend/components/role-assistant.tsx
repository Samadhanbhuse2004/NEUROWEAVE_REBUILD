'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Bot, Send, Trash2, ShieldCheck, UserRound } from 'lucide-react';
import { API_BASE_URL, fetchWithTimeout } from '@/lib/api';
import styles from './role-assistant.module.css';

type AccountType = 'patient' | 'researcher';
type ChatMessage = {
  id: number;
  speaker: 'user' | 'assistant' | 'system';
  content: string;
  account_type: AccountType;
  model: string | null;
  model_status: string;
  created_at: string;
};
type Account = { account_type: AccountType };
type HistoryResponse = { account_type: AccountType; messages: ChatMessage[] };
type ChatResponse = {
  account_type: AccountType;
  model_status: string;
  model: string | null;
  user_message: ChatMessage;
  assistant_message: ChatMessage;
  clinical_boundary: string;
};
type ApiError = { detail?: string };

function readableNetworkError(reason: unknown): string {
  if (reason instanceof Error && reason.name === 'TimeoutError') {
    return 'The backend is waking from idle or responding slowly. Please wait a moment and retry.';
  }
  if (reason instanceof TypeError) {
    return 'NEUROWEAVE could not reach the API proxy. Refresh the page; if this continues, the deployment may still be updating.';
  }
  return reason instanceof Error ? reason.message : 'The request could not be completed.';
}

async function messageFor(response: Response, fallback: string) {
  const body = await response.json().catch(() => ({})) as ApiError;
  return body.detail || fallback;
}

export default function RoleAssistant() {
  const [accountType, setAccountType] = useState<AccountType | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadConversation() {
    setLoading(true);
    setError('');
    try {
      const [accountResponse, historyResponse] = await Promise.all([
        fetchWithTimeout(API_BASE_URL + '/auth/me', { credentials: 'include', cache: 'no-store' }),
        fetchWithTimeout(API_BASE_URL + '/assistant/history?limit=60', { credentials: 'include', cache: 'no-store' }),
      ]);
      if (accountResponse.status === 401 || historyResponse.status === 401) {
        throw new Error('Sign in to use your private assistant conversation.');
      }
      if (!accountResponse.ok) throw new Error(await messageFor(accountResponse, 'Could not load your account.'));
      if (!historyResponse.ok) throw new Error(await messageFor(historyResponse, 'Could not load chat history.'));
      const account = await accountResponse.json() as Account;
      const history = await historyResponse.json() as HistoryResponse;
      setAccountType(account.account_type);
      setMessages(history.messages || []);
    } catch (reason) {
      setError(readableNetworkError(reason));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadConversation(); }, []);

  async function csrfHeader() {
    const response = await fetchWithTimeout(API_BASE_URL + '/auth/csrf', {
      credentials: 'include',
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(await messageFor(response, 'Your session expired. Sign in again.'));
    const data = await response.json() as { csrf_token?: string };
    if (!data.csrf_token) throw new Error('Your security token is unavailable. Sign in again.');
    return { 'X-CSRF-Token': data.csrf_token };
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    if (message.length < 2 || sending) return;
    setSending(true);
    setError('');
    setNotice('');
    try {
      const headers = await csrfHeader();
      const response = await fetchWithTimeout(API_BASE_URL + '/assistant/chat', {
        method: 'POST',
        credentials: 'include',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
      });
      if (!response.ok) throw new Error(await messageFor(response, 'The assistant request failed.'));
      const result = await response.json() as ChatResponse;
      setAccountType(result.account_type);
      setMessages(current => [...current, result.user_message, result.assistant_message]);
      setDraft('');
      if (result.model_status === 'not_configured') {
        setNotice('Your message and reply status are saved. To generate AI answers, the administrator must configure an OpenAI-compatible provider or a private Ollama model on the backend.');
      } else if (result.model_status === 'unavailable') {
        setNotice('Your message was saved, but the configured AI service is currently unavailable.');
      }
    } catch (reason) {
      setError(readableNetworkError(reason));
    } finally {
      setSending(false);
    }
  }

  async function clearHistory() {
    if (sending) return;
    setSending(true);
    setError('');
    try {
      const headers = await csrfHeader();
      const response = await fetchWithTimeout(API_BASE_URL + '/assistant/history', {
        method: 'DELETE',
        credentials: 'include',
        headers,
      });
      if (!response.ok) throw new Error(await messageFor(response, 'Could not clear chat history.'));
      setMessages([]);
      setNotice('Your saved assistant conversation has been cleared.');
    } catch (reason) {
      setError(readableNetworkError(reason));
    } finally {
      setSending(false);
    }
  }

  const isPatient = accountType === 'patient';
  const title = isPatient ? 'Patient Learning Assistant' : 'Research Assistant';
  const intro = isPatient
    ? 'Ask general questions about neurological terminology, how to organise records, and how to prepare for a clinician visit.'
    : 'Ask about EEG/MRI workflows, signal processing, research methodology, statistics, reproducibility and software engineering.';
  const quickPrompts = isPatient
    ? ['What should I write down before a neurology appointment?', 'Explain EEG and MRI in simple language.', 'What information is useful in a symptom diary?']
    : ['How should I validate a subject-wise EEG train/test split?', 'Explain Welch power spectral density and its limits.', 'How can I document provenance for an MRI dataset?'];

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <span className={styles.eyebrow}><Bot size={15} /> NEUROWEAVE / ROLE-AWARE AI</span>
        <h1>{title}</h1>
        <p>{intro}</p>
        <span className={styles.roleTag}>{accountType ? (isPatient ? 'PATIENT ACCOUNT' : 'RESEARCHER ACCOUNT') : 'VERIFYING ACCOUNT'}</span>
      </header>

      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <div><h2>Private conversation</h2><p>Messages are saved to your signed-in account in the application database.</p></div>
          <button type="button" className={styles.clearButton} onClick={clearHistory} disabled={sending || loading || messages.length === 0}>
            <Trash2 size={14} /> Clear history
          </button>
        </div>

        <div className={styles.safetyNote}>
          <ShieldCheck size={16} />
          <span>
            {isPatient
              ? 'Educational information only. The assistant cannot diagnose, predict seizures, or recommend medicines or treatment. Do not enter names, addresses, ID numbers or other identifying details.'
              : 'Use synthetic or de-identified research data. The assistant cannot provide patient-specific diagnosis or treatment decisions.'}
          </span>
        </div>

        {!loading && messages.length === 0 && (
          <div className={styles.quickPrompts}>
            <span>Suggested prompts</span>
            <div>{quickPrompts.map(prompt => (
              <button type="button" key={prompt} onClick={() => setDraft(prompt)} disabled={sending}>{prompt}</button>
            ))}</div>
          </div>
        )}

        <div className={styles.messages} aria-live="polite">
          {loading ? <p className={styles.empty}>Loading your saved conversation…</p> : null}
          {!loading && messages.length === 0 ? (
            <div className={styles.empty}>
              <Bot size={24} />
              <b>Start a conversation</b>
              <span>{isPatient ? 'Example: What information should I write down before my neurology appointment?' : 'Example: How can I validate a subject-wise split for an EEG classification experiment?'}</span>
            </div>
          ) : null}
          {messages.map(item => (
            <article className={item.speaker === 'user' ? styles.userMessage : item.speaker === 'system' ? styles.systemMessage : styles.assistantMessage} key={item.id}>
              <span className={styles.messageRole}>
                {item.speaker === 'user' ? <><UserRound size={13} /> You</> : item.speaker === 'system' ? 'SYSTEM' : <><Bot size={13} /> NEUROWEAVE AI</>}
              </span>
              <p>{item.content}</p>
              <small>{new Date(item.created_at).toLocaleString()} {item.model ? '· ' + item.model : item.model_status !== 'available' ? '· ' + item.model_status.replaceAll('_', ' ') : ''}</small>
            </article>
          ))}
        </div>

        <form className={styles.composer} onSubmit={sendMessage}>
          <label htmlFor="assistant-message">Your message</label>
          <textarea
            id="assistant-message"
            value={draft}
            onChange={event => setDraft(event.target.value)}
            maxLength={2000}
            rows={3}
            placeholder={isPatient ? 'Ask a general health-education question…' : 'Ask a research or technical question…'}
            disabled={loading || sending || !accountType}
          />
          <div className={styles.composerFooter}>
            <small>{draft.length}/2000 · Your conversation is saved to your account.</small>
            <button type="submit" disabled={loading || sending || draft.trim().length < 2 || !accountType}>
              <Send size={14} /> {sending ? 'Sending…' : 'Send message'}
            </button>
          </div>
        </form>

        {notice && <p className={styles.notice} role="status">{notice}</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
      </section>
      <p className={styles.footer}>NEUROWEAVE is an educational research prototype, not a clinical system. Qualified clinicians remain responsible for medical interpretation and decisions.</p>
    </main>
  );
}
