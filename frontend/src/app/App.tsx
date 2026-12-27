import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { AccountDialog } from '../features/account/components/AccountDialog/AccountDialog';
import { VerifyEmailPage } from '../features/account/components/VerifyEmailPage/VerifyEmailPage';
import { WelcomePage } from '../features/account/components/WelcomePage/WelcomePage';
import { useAccount } from '../features/account/hooks/use-account';
import { WorkspacePage } from '../features/workspace/components/WorkspacePage/WorkspacePage';
import { WorkspaceSkeleton } from '../features/workspace/components/WorkspacePage/WorkspaceSkeleton';
import { paths, verifyEmailPath } from './paths';
import '../styles/base.css';

function SessionRoutes() {
  const account = useAccount();
  const { pathname } = useLocation();
  const session = account.session;

  if (pathname === verifyEmailPath) {
    return (
      <div className="shell">
        <VerifyEmailPage account={account} />
      </div>
    );
  }

  if (!session && !account.error) {
    return pathname === '/' ? (
      <main className="session-check" role="status" aria-label="Loading Staybook">
        <img src="/mark.svg" alt="" width="40" height="40" />
      </main>
    ) : (
      <WorkspaceSkeleton />
    );
  }

  return (
    <div className="shell">
      {session?.name ? (
        <Routes>
          {(Object.keys(paths) as (keyof typeof paths)[]).map((tab) => (
            <Route
              key={tab}
              path={paths[tab]}
              element={
                <WorkspacePage key={session.sessionMarker ?? session.name} account={account} tab={tab} />
              }
            />
          ))}
          <Route path="*" element={<Navigate to={paths.calendar} replace />} />
        </Routes>
      ) : (
        <Routes>
          <Route path="/" element={<WelcomePage account={account} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      )}
      <AccountDialog
        page={account.dialog}
        close={() => account.setDialog(null)}
        session={session}
        pending={account.pending}
        error={account.error}
        logout={account.logout}
      />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <SessionRoutes />
    </BrowserRouter>
  );
}
