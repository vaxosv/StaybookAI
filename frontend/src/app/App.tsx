import { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { WelcomePage } from '../features/account/components/WelcomePage/WelcomePage';
import { hasSignedInHint, useAccount } from '../features/account/hooks/use-account';
import { WorkspaceSkeleton } from '../features/workspace/components/WorkspacePage/WorkspaceSkeleton';

const WorkspacePage = lazy(() =>
  import('../features/workspace/components/WorkspacePage/WorkspacePage').then((module) => ({
    default: module.WorkspacePage,
  })),
);
const AccountDialog = lazy(() =>
  import('../features/account/components/AccountDialog/AccountDialog').then((module) => ({
    default: module.AccountDialog,
  })),
);
const VerifyEmailPage = lazy(() =>
  import('../features/account/components/VerifyEmailPage/VerifyEmailPage').then((module) => ({
    default: module.VerifyEmailPage,
  })),
);
import { paths, verifyEmailPath } from './paths';
import '../styles/base.css';

function SessionRoutes() {
  const account = useAccount();
  const { pathname } = useLocation();
  const session = account.session;
  const [returningSession] = useState(hasSignedInHint);

  // Returning signed-in users skip the landing flash: start the workspace
  // data and chunks now, in parallel with the session check.
  useEffect(() => {
    if (!returningSession) return;
    void import('../features/workspace/hooks/use-workspace-data').then((module) =>
      module.prefetchWorkspaceData(),
    );
    void import('../features/workspace/components/WorkspacePage/WorkspacePage');
    void import('../features/workspace/components/CalendarView/CalendarView');
  }, [returningSession]);

  if (pathname === verifyEmailPath) {
    return (
      <div className="shell">
        <Suspense
          fallback={
            <main className="session-check" role="status" aria-label="Loading Staybook">
              <img src="/mark.svg" alt="" width="40" height="40" />
            </main>
          }
        >
          <VerifyEmailPage account={account} />
        </Suspense>
      </div>
    );
  }

  // First-time visitors get the landing page immediately while the session
  // resolves in the background. Returning signed-in users (hint set) wait
  // behind the skeleton instead of flashing the public landing page.
  if (!session && !account.error && (pathname !== '/' || returningSession)) {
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
      {account.dialog && (
        <Suspense fallback={null}>
          <AccountDialog
            page={account.dialog}
            close={() => account.setDialog(null)}
            session={session}
            pending={account.pending}
            error={account.error}
            logout={account.logout}
          />
        </Suspense>
      )}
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
