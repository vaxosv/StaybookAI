import { useEffect, useState } from 'react';
import { Check, Copy, Plug } from 'lucide-react';
import type { Workspace } from '../workspace/hooks/use-workspace';
import styles from './McpSetupPage.module.css';

type Status = { connected: boolean; createdAt: string | null };
type CopyTarget = 'config' | 'token' | 'prompt' | null;

const setupPrompt =
  'You are connected to my Staybook account through MCP. Before any action that changes data — adding, editing, or canceling bookings, recording payments or expenses, or adding or editing apartments — describe the change and ask me to confirm first.';

function when(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function McpSetupPage({ workspace }: { workspace: Workspace }) {
  const sessionMarker = workspace.account.session?.sessionMarker ?? undefined;
  const [status, setStatus] = useState<Status | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<CopyTarget>(null);
  const serverUrl = `${window.location.origin}/api/mcp`;

  useEffect(() => {
    let active = true;
    fetch('/api/booking/mcp-token')
      .then(async response => {
        if (!response.ok) throw new Error('Could not load the connection status.');
        return response.json() as Promise<Status>;
      })
      .then(value => { if (active) setStatus(value); })
      .catch(() => { if (active) setError('Could not load the connection status.'); });
    return () => { active = false; };
  }, []);

  async function generate(regenerate: boolean) {
    if (regenerate && !confirming) {
      setConfirming(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/booking/mcp-token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Staybook': '1',
          ...(sessionMarker ? { 'X-Staybook-Session': sessionMarker } : {}),
        },
        body: '{}',
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(typeof body?.message === 'string' ? body.message : 'Could not create the connection.');
      }
      const body = (await response.json()) as { token: string };
      setToken(body.token);
      setConfirming(false);
      setCopied(null);
      setStatus(await fetch('/api/booking/mcp-token').then(r => (r.ok ? r.json() as Promise<Status> : { connected: true, createdAt: null })));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the connection.');
    } finally {
      setBusy(false);
    }
  }

  async function copy(value: string, target: Exclude<CopyTarget, null>) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(target);
    } catch {
      setError('Could not copy. Select the text and copy it manually.');
    }
  }

  const config = token
    ? JSON.stringify({ mcpServers: { staybook: { url: serverUrl, headers: { Authorization: `Bearer ${token}` } } } }, null, 2)
    : '';

  return (
    <section className={styles.page}>
      <div className={styles.heading}>
        <h2>MCP setup</h2>
        <p>Connect a compatible AI agent to your Staybook account.</p>
      </div>

      <div className="card">
        <h2>How to connect</h2>
        <ol className={styles.steps}>
          <li><strong>Get your connection code.</strong> Use the button below and copy the code or config. It is shown only once.</li>
          <li><strong>Open your chat app&apos;s MCP or connector settings.</strong> Add the server in the app&apos;s own settings — pasting the config into a chat message does not connect anything.</li>
          <li><strong>Add a remote MCP server.</strong> Use the URL <code>{serverUrl}</code> and the header <code>Authorization: Bearer &lt;your connection code&gt;</code>, or paste the generated JSON if the app accepts it.</li>
          <li><strong>Save, enable it, and start a new chat.</strong> Ask &ldquo;List my Staybook apartments&rdquo; to check the tools appear. The agent should ask you to confirm before changing any data.</li>
        </ol>
        <p className={styles.note}>Your chat app must support a custom <code>Authorization</code> header. Hosting on AWS Amplify does not connect this server to chats automatically.</p>
      </div>

      <div className="card">
        <h2>What connecting does</h2>
        <p>
          A connected agent can read your apartments, bookings, payments, expenses, and reports, and can make changes such as
          creating or canceling a booking. The agent is told to ask you before it changes anything, but actions run without
          another approval from Staybook. Treat the connection code like a password: anyone who has it can act on your account
          until you regenerate it.
        </p>
      </div>

      <div className="card">
        <div className={styles.statusRow}>
          <span className={`${styles.status} ${status?.connected ? styles.connected : ''}`}><Plug size={16} />{status === null ? 'Checking…' : status.connected ? 'Connected' : 'Not connected'}</span>
          {status?.connected && status.createdAt && <small>Created {when(status.createdAt)}</small>}
        </div>
        {error && <p className="alert" role="alert">{error}</p>}
        {!confirming ? (
          <button className="primary" disabled={busy || status === null} onClick={() => void generate(Boolean(status?.connected))}>
            {busy ? 'Working…' : status?.connected ? 'Regenerate connection' : 'Generate connection'}
          </button>
        ) : (
          <div className={styles.confirm} role="alertdialog" aria-label="Regenerate connection">
            <p><strong>Regenerate the connection?</strong> Any agent using the old code will stop working immediately.</p>
            <div className={styles.actions}>
              <button className="primary" disabled={busy} onClick={() => void generate(true)}>{busy ? 'Working…' : 'Yes, regenerate'}</button>
              <button disabled={busy} onClick={() => setConfirming(false)}>Cancel</button>
            </div>
          </div>
        )}
        {token && (
          <div className={styles.once}>
            <strong>Copy this now — it is only shown once.</strong>
            <label htmlFor="mcp-config">Agent connection config</label>
            <textarea id="mcp-config" readOnly rows={8} value={config} />
            <div className={styles.actions}>
              <button onClick={() => void copy(config, 'config')}>{copied === 'config' ? <Check size={16} /> : <Copy size={16} />}{copied === 'config' ? 'Copied' : 'Copy config'}</button>
              <button onClick={() => void copy(token, 'token')}>{copied === 'token' ? <Check size={16} /> : <Copy size={16} />}{copied === 'token' ? 'Copied' : 'Copy code'}</button>
            </div>
            <small>If your agent asks for a URL and header instead: <code>{serverUrl}</code> with header <code>Authorization: Bearer {token}</code></small>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Tell your agent</h2>
        <p>Paste this note after connecting so the agent confirms changes with you first.</p>
        <textarea className={styles.prompt} readOnly rows={5} value={setupPrompt} aria-label="Setup prompt" />
        <div className={styles.actions}>
          <button onClick={() => void copy(`${setupPrompt}\n\nStaybook MCP server: ${serverUrl}\nHeader: Authorization: Bearer <your connection code>`, 'prompt')}>
            {copied === 'prompt' ? <Check size={16} /> : <Copy size={16} />}{copied === 'prompt' ? 'Copied' : 'Copy setup note'}
          </button>
        </div>
      </div>
    </section>
  );
}
