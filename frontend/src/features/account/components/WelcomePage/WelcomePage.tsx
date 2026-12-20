import type { useAccount } from '../../hooks/use-account';

export function WelcomePage({ account }: { account: ReturnType<typeof useAccount> }) {
  return (
    <main className="welcome">
      <span className="eyebrow">A SIMPLER WAY TO HOST</span>
      <h1>Staybook</h1>
      <p>Your apartments, bookings, and AI assistant in one private workspace.</p>
      {account.session?.preview && (
        <button className="primary" onClick={account.signIn}>
          Start local session
        </button>
      )}
      {account.session?.firebase && (
        <div className="signin-actions">
          <button className="primary" disabled={account.pending} onClick={account.google}>
            Sign in with Google
          </button>
          <button disabled={account.pending} onClick={account.googleRedirect}>
            Sign in with Google in this tab
          </button>
        </div>
      )}
      {account.session && !account.session.preview && !account.session.firebase && (
        <p>Configure Firebase in backend/.env to enable Google sign-in.</p>
      )}
      {!account.session && <p>Connecting…</p>}
      {account.error && <p role="alert">{account.error}</p>}
    </main>
  );
}
