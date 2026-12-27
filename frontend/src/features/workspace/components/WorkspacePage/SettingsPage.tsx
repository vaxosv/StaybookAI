import { useState, type FormEvent } from 'react';
import { api } from '../../../../shared/services/client';
import type { Workspace } from '../../hooks/use-workspace';
import styles from './WorkspacePage.module.css';

export function SettingsPage({ workspace }: { workspace: Workspace }) {
  const { account } = workspace;
  const session = account.session;
  const savedEmail = session?.email ?? '';
  const available = session?.emailVerificationAvailable ?? false;
  const [value, setValue] = useState(savedEmail);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const normalized = value.trim().toLowerCase();
  const changed = normalized !== savedEmail;
  const canSave = available && !busy && changed && normalized.length > 0;

  async function refreshAccount() {
    try {
      await account.refresh();
    } catch {
      /* The change is stored on the server; the next session refresh will catch up. */
    }
  }

  async function saveEmail(event: FormEvent) {
    event.preventDefault();
    if (!canSave) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await api.saveEmail(value.trim());
      setValue(result.email ?? value.trim());
      await refreshAccount();
      setNotice(
        result.linkSent ? 'Check your inbox to verify this address.' : 'This email address is already verified.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your email.');
    } finally {
      setBusy(false);
    }
  }

  async function resendEmail() {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.resendEmail();
      await refreshAccount();
      setNotice('Verification email sent.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the verification email.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.settingsPage}>
      <div className={styles.settingsHeading}>
        <h2>Settings</h2>
      </div>
      <section className={`card ${styles.settingsSection}`} aria-labelledby="settings-account">
        <h3 id="settings-account">Account</h3>
        <div className={styles.accountIdentity}>
          <strong>{session?.name}</strong>
          <span>{session?.preview ? 'Local preview' : 'Signed in with Google'}</span>
        </div>
        <form className={styles.emailForm} onSubmit={saveEmail}>
          <label htmlFor="account-email">Email address</label>
          <div className={styles.emailControls}>
            <input
              id="account-email"
              type="email"
              autoComplete="email"
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                setNotice('');
                setError('');
              }}
              disabled={!available || busy}
              required
            />
            <button className="primary" type="submit" disabled={!canSave}>
              {busy ? 'Saving…' : 'Save email'}
            </button>
          </div>
          {savedEmail && (
            <div className={styles.emailStatus}>
              {session?.emailVerified ? (
                <span className={styles.verified}>Verified</span>
              ) : (
                <>
                  <span className={styles.unverified}>Not verified</span>
                  <button
                    type="button"
                    className={styles.resendButton}
                    disabled={!available || busy}
                    onClick={resendEmail}
                  >
                    Resend link
                  </button>
                </>
              )}
            </div>
          )}
          {notice && <p className={styles.emailNotice} role="status">{notice}</p>}
          {error && <p className={styles.emailError} role="alert">{error}</p>}
          {!available && <p className={styles.emailUnavailable}>Email verification is unavailable right now.</p>}
        </form>
      </section>
      <section className={`card ${styles.settingsSection}`} aria-labelledby="settings-privacy">
        <h3 id="settings-privacy">Privacy</h3>
        <p>Your records are stored on the server.</p>
        <p>When you use the assistant, it sends your message and property records to the AI provider.</p>
      </section>
    </section>
  );
}
