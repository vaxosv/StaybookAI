import { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { AccountDialog } from '../features/account/components/AccountDialog/AccountDialog';
import { VerifyEmailPage } from '../features/account/components/VerifyEmailPage/VerifyEmailPage';
import { WelcomePage } from '../features/account/components/WelcomePage/WelcomePage';
import { hasSignedInHint, useAccount } from '../features/account/hooks/use-account';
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
        <VerifyEmailPage account={account} />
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
