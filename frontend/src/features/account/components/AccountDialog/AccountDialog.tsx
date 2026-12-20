import { useEffect, useRef } from 'react';
import type { Provider, Session } from '../../../../shared/types/models';
import type { DialogPage } from '../../hooks/use-account';
export function AccountDialog({
  page,
  close,
  session,
  pending,
  error,
  connect,
  disconnect,
  logout,
  setPage,
}: {
  page: DialogPage;
  close: () => void;
  session: Session | null;
  pending: boolean;
  error: string;
  connect: (p: Provider) => void;
  disconnect: () => void;
  logout: () => void;
  setPage: (p: DialogPage) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (page && !dialog.open) dialog.showModal();
    if (!page && dialog.open) dialog.close();
  }, [page]);
  const connection = session?.connection;
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClose={() => {
        if (!ref.current?.open) close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      aria-labelledby="modal-title"
    >
      <div className="panel">
        <button className="quiet exit" aria-label="Close" onClick={close}>
          ×
        </button>
        {page === 'accounts' && (
          <>
            <h2 id="modal-title">AI connection</h2>
            {connection && connection.provider !== 'local' ? (
              <>
                <p>
                  Connected to {connection.provider} with {connection.model}. Your message and property
                  records are sent to this provider for each assistant request.
                </p>
                <p>
                  Disconnecting removes access in this app. Manage your key or plan directly with the
                  provider.
                </p>
                {connection.manage && (
                  <a href={connection.manage} target="_blank" rel="noreferrer">
                    Manage access
                  </a>
                )}
                <button className="option" disabled={pending} onClick={disconnect}>
                  Disconnect
                </button>
              </>
            ) : (
              <>
                <p>
                  Use your own account for the assistant. Your message and property records go to the
                  selected service.
                </p>
                {session?.preview && (
                  <button
                    className="option"
                    disabled={pending}
                    onClick={() => (connection ? close() : connect('local'))}
                  >
                    <span>
                      Local demo<small>Manual management only · No AI or charges</small>
                    </span>
                  </button>
                )}
                <button className="option" disabled={pending} onClick={() => connect('openrouter')}>
                  <span>
                    Connect OpenRouter<small>{session?.openRouterModel} · Your credits</small>
                  </span>
                </button>
                {session?.chatgpt && (
                  <button className="option" disabled={pending} onClick={() => connect('chatgpt')}>
                    <span>
                      Continue with ChatGPT<small>Local preview · Eligible plan or credits</small>
                    </span>
                  </button>
                )}
                <p className="small">
                  Connections last for this session. For OpenRouter, set a spending limit and expiry when
                  authorizing.
                </p>
              </>
            )}
          </>
        )}
        {page === 'profile' && (
          <>
            <h2 id="modal-title">{session?.name}</h2>
            {session?.subscription && (
              <p className="subscription">
                <strong>{session.subscription.plan} plan</strong>{' '}
                <span>{session.subscription.status.replace('_', ' ')}</span>
              </p>
            )}
            <p>
              {session?.preview
                ? 'You’re running the app locally without Google sign-in.'
                : 'Signed in with Google.'}{' '}
              Sign out to clear your session and disconnect your AI account.
            </p>
            <button className="option" onClick={() => setPage('accounts')}>
              AI connection
            </button>
            <button className="option" disabled={pending} onClick={logout}>
              Sign out
            </button>
          </>
        )}
        {page === 'privacy' && (
          <>
            <h2 id="modal-title">Privacy</h2>
            <p>
              Your records are stored on the server. Assistant requests send your message and property
              records to your connected AI provider.
            </p>
          </>
        )}
        {error && page !== 'privacy' && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
    </dialog>
  );
}
