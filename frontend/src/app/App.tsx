import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { AccountDialog } from '../features/account/components/AccountDialog/AccountDialog';
import { VerifyEmailPage } from '../features/account/components/VerifyEmailPage/VerifyEmailPage';
import { WelcomePage } from '../features/account/components/WelcomePage/WelcomePage';
import { useAccount } from '../features/account/hooks/use-account';
import { WorkspaceSkeleton } from '../features/workspace/components/WorkspacePage/WorkspaceSkeleton';

const WorkspacePage = lazy(() =>
  import('../features/workspace/components/WorkspacePage/WorkspacePage').then((module) => ({
    default: module.WorkspacePage,
  })),
);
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

  // The landing page renders immediately while the session resolves in the
  // background; only workspace routes wait behind the skeleton.
  if (!session && !account.error && pathname !== '/') {
    return <WorkspaceSkeleton />;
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
                <Suspense fallback={<WorkspaceSkeleton />}>
                  <WorkspacePage key={session.sessionMarker ?? session.name} account={account} tab={tab} />
                </Suspense>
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
