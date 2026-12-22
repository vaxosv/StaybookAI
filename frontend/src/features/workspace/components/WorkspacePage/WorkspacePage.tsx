import { NavLink } from 'react-router';
import { paths } from '../../../../app/paths';
import { WorkspaceSkeleton } from './WorkspaceSkeleton';
import { useWorkspace, type Workspace } from '../../hooks/use-workspace';
import { dollars } from '../../services/client';
import { CalendarView } from '../CalendarView/CalendarView';
import { ApartmentsView } from '../ApartmentsView/ApartmentsView';
import { BookingsView } from '../BookingsView/BookingsView';
import { ReportsView } from '../ReportsView/ReportsView';
import { ExpensesView } from '../ExpensesView/ExpensesView';
import { AssistantPanel } from '../AssistantPanel/AssistantPanel';
import { WorkspaceHeader } from '../WorkspaceHeader/WorkspaceHeader';

const views = {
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
  const { records, active, loading, error } = workspace;
  const View = views[tab];
  return (
    <>
      <WorkspaceHeader account={account} />
      {loading ? (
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
          <section className="intro">
            <div>
              <p className="eyebrow">WELCOME BACK</p>
              <h2>Your stays, in one place.</h2>
              <p>Manage your apartments and reservations, or ask your assistant for help.</p>
            </div>
            <div className="stats">
              <div>
                <strong>{records.properties.length}</strong>
                <span>Apartments</span>
              </div>
              <div>
                <strong>{active.length}</strong>
                <span>Bookings</span>
              </div>
              <div>
                <strong>{dollars(active.reduce((sum, b) => sum + b.priceCents, 0))}</strong>
                <span>Booking value</span>
              </div>
              <div>
                <strong>{dollars(records.payments.reduce((sum, p) => sum + p.amountCents, 0))}</strong>
                <span>Received</span>
              </div>
            </div>
          </section>

          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}
          <div className="layout">
            <section className="content">
              <nav aria-label="Workspace">
                {Object.entries(paths).map(([t, path]) => (
                  <NavLink key={t} to={path}>
                    {t}
                  </NavLink>
                ))}
              </nav>
              <View workspace={workspace} />
            </section>
            <AssistantPanel workspace={workspace} />
          </div>
        </main>
      )}
    </>
  );
}
