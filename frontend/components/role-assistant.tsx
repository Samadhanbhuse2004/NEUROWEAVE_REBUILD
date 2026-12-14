'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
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
type AIProviderStatus = { status: string; provider: string | null; model: string | null; message: string; history_context_messages: number };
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


function MessageText({ content }: { content: string }) {
  const blocks = content.trim().split(/\\n{2,}/).filter(Boolean);
  return (
    <div className={styles.messageContent}>
      {blocks.map((block, index) => {
        const lines = block.split('\\n');
        const bulletLines = lines.filter(line => /^\\s*[-*]\\s+/.test(line));
        const numberedLines = lines.filter(line => /^\\s*\\d+[.)]\\s+/.test(line));
        if (bulletLines.length === lines.length) {
          return <ul key={index}>{bulletLines.map((line, itemIndex) => <li key={itemIndex}>{inlineMessage(line.replace(/^\\s*[-*]\\s+/, ''))}</li>)}</ul>;
        }
        if (numberedLines.length === lines.length) {
          return <ol key={index}>{numberedLines.map((line, itemIndex) => <li key={itemIndex}>{inlineMessage(line.replace(/^\\s*\\d+[.)]\\s+/, ''))}</li>)}</ol>;
        }
        if (lines.length === 1 && /^#{1,3}\\s/.test(lines[0])) {
          return <h4 key={index}>{inlineMessage(lines[0].replace(/^#{1,3}\\s+/, ''))}</h4>;
        }
        return <p key={index}>{lines.map((line, lineIndex) => <span key={lineIndex}>{lineIndex > 0 ? <br /> : null}{inlineMessage(line)}</span>)}</p>;
      })}
    </div>
  );
}

function inlineMessage(value: string) {
  const parts = value.split(/(\\*\\*[^*]+\\*\\*|`[^`]+`)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>;
    return part;
  });
}

export default function RoleAssistant() {
  const [accountType, setAccountType] = useState<AccountType | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [aiStatus, setAiStatus] = useState<AIProviderStatus | null>(null);
  const [allowAIProcessing, setAllowAIProcessing] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  async function loadConversation() {
    setLoading(true);
    setError('');
    try {
      const [accountResponse, historyResponse, statusResponse] = await Promise.all([
        fetchWithTimeout(API_BASE_URL + '/auth/me', { credentials: 'include', cache: 'no-store' }),
        fetchWithTimeout(API_BASE_URL + '/assistant/history?limit=60', { credentials: 'include', cache: 'no-store' }),
        fetchWithTimeout(API_BASE_URL + '/assistant/status', { credentials: 'include', cache: 'no-store' }).catch(() => null),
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
      if (statusResponse?.ok) {
        setAiStatus(await statusResponse.json() as AIProviderStatus);
      } else {
        setAiStatus({
          status: 'unknown',
          provider: null,
          model: null,
          message: 'AI provider configuration could not be checked. Chat history remains available.',
          history_context_messages: 12,
        });
      }
    } catch (reason) {
      setError(readableNetworkError(reason));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadConversation(); }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending]);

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
    const consentForThisMessage = allowAIProcessing;
    setSending(true);
    setError('');
    setNotice('');
    try {
      const headers = await csrfHeader();
      const response = await fetchWithTimeout(API_BASE_URL + '/assistant/chat', {
        method: 'POST',
        credentials: 'include',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, allow_ai_processing: consentForThisMessage }),
      });
      if (!response.ok) throw new Error(await messageFor(response, 'The assistant request failed.'));
      const result = await response.json() as ChatResponse;
      setAccountType(result.account_type);
      setMessages(current => [...current, result.user_message, result.assistant_message]);
      setDraft('');
      if (result.model_status === 'consent_required') {
        setNotice('Your message was saved. No AI request was made because consent was not selected. Select the optional AI consent control before your next message to receive an AI reply.');
      } else if (result.model_status === 'not_configured') {
        setNotice('Your message was saved, but no AI provider is configured. The administrator must set AI_API_BASE_URL and AI_API_KEY on the backend, or configure a private Ollama endpoint.');
      } else if (result.model_status === 'configuration_incomplete') {
        setNotice('Your message was saved, but AI setup is incomplete. Both AI_API_BASE_URL and AI_API_KEY are required when using the OpenAI-compatible provider.');
      } else if (result.model_status === 'configuration_error') {
        setNotice('Your message was saved, but the configured AI endpoint URL is invalid. Ask the administrator to check the backend environment.');
      } else if (result.model_status === 'unavailable') {
        setNotice('Your message was saved, but the configured AI service did not respond successfully. Check the provider settings or try again.');
      } else {
        setNotice('');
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

        <div className={styles.aiStatus} role="status" aria-live="polite">
          <div>
            <b>AI provider: {aiStatus?.status === 'configured' ? 'Configured' : aiStatus?.status === 'configuration_incomplete' ? 'Setup incomplete' : aiStatus?.status === 'not_configured' ? 'Not configured' : 'Checking / unavailable'}</b>
            {aiStatus?.provider && <span>{aiStatus.provider.replaceAll('_', ' ')}{aiStatus.model ? ' · ' + aiStatus.model : ''}</span>}
          </div>
          <p>{aiStatus?.message || 'Checking whether the backend has an AI provider configured…'}</p>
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
              <MessageText content={item.content} />
              <small>{new Date(item.created_at).toLocaleString()} {item.model ? '· ' + item.model : item.model_status !== 'available' ? '· ' + item.model_status.replaceAll('_', ' ') : ''}</small>
            </article>
          ))}
          {sending && allowAIProcessing && (
            <div className={styles.thinking} role="status" aria-live="polite">
              <span /><span /><span /> NEUROWEAVE is thinking…
            </div>
          )}
          <div ref={bottomRef} />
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
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <label className={styles.aiConsent}>
            <input
              type="checkbox"
              checked={allowAIProcessing}
              onChange={event => setAllowAIProcessing(event.target.checked)}
              disabled={loading || sending || !accountType || aiStatus?.status !== 'configured'}
            />
            <span>
              <b>{allowAIProcessing ? 'AI replies enabled for this conversation' : 'Enable AI replies for this conversation'}</b>
              <small>
                {aiStatus?.status === 'configured'
                  ? 'Choose once for this chat; it stays enabled until you turn it off or leave this page. When enabled, your new message and up to 12 earlier messages may be sent to the configured AI provider. Your chat is also saved to your account. Do not include names, addresses, IDs or other identifying details. You can turn this off at any time.'
                  : 'The AI provider is not configured on the server yet. You can still use this page to view and save chat notes, but live AI replies require the administrator to configure a provider.'}
              </small>
            </span>
          </label>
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
