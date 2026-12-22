import { useEffect } from 'react';
import { HelpPage } from './HelpPage';
import { paths } from '../../../../app/paths';
import { WorkspaceSkeleton } from './WorkspaceSkeleton';
import { useWorkspace, type Workspace } from '../../hooks/use-workspace';
import { CalendarView } from '../CalendarView/CalendarView';
import { ApartmentsView } from '../ApartmentsView/ApartmentsView';
import { BookingsView } from '../BookingsView/BookingsView';
import { ReportsView } from '../ReportsView/ReportsView';
import { ExpensesView } from '../ExpensesView/ExpensesView';
import { AssistantPanel } from '../AssistantPanel/AssistantPanel';
import { WorkspaceHeader } from '../WorkspaceHeader/WorkspaceHeader';
import styles from './WorkspacePage.module.css';

const views = {
  help: HelpPage,
  calendar: CalendarView,
  apartments: ApartmentsView,
  bookings: BookingsView,
  reports: ReportsView,
  expenses: ExpensesView,
};
export function WorkspacePage({
  account,
  tab,
}: {
  account: Workspace['account'];
  tab: keyof typeof paths;
}) {
  const workspace = useWorkspace(account);
  const { loading, error } = workspace;
  const { setBookingForm } = workspace;
  useEffect(() => {
    if (tab !== 'bookings') setBookingForm(null);
  }, [tab, setBookingForm]);
  const View = views[tab];
  return (
    <>
      <WorkspaceHeader account={account} showAssistant={!loading && tab !== 'help'} />
      {tab === 'help' ? (
        <main>
          <HelpPage />
        </main>
      ) : loading ? (
        error ? (
          <main>
            <p className="alert" role="alert">
              {error}
            </p>
            <button onClick={() => window.location.reload()}>Try again</button>
          </main>
        ) : (
          <WorkspaceSkeleton contentOnly />
        )
      ) : (
        <main>
          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}
          <div className={styles.layout}>
            <section className={styles.content}>
              <View workspace={workspace} />
            </section>
            <div className={styles.workspaceSide}>
              <AssistantPanel workspace={workspace} />
            </div>
          </div>
        </main>
      )}
    </>
  );
}
