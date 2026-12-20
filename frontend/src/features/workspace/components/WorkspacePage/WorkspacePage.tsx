import type { Workspace } from '../../hooks/use-workspace';
import { dollars } from '../../services/client';
import { CalendarView } from '../CalendarView/CalendarView';
import { ApartmentsView } from '../ApartmentsView/ApartmentsView';
import { BookingsView } from '../BookingsView/BookingsView';
import { ReportsView } from '../ReportsView/ReportsView';
import { ExpensesView } from '../ExpensesView/ExpensesView';
import { AssistantPanel } from '../AssistantPanel/AssistantPanel';
import { WorkspaceHeader } from '../WorkspaceHeader/WorkspaceHeader';

export function WorkspacePage({ workspace }: { workspace: Workspace }) {
  const { account, records, active, tab, setTab, error } = workspace;
  return (
    <>
      <WorkspaceHeader account={account} />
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
              {(['calendar', 'bookings', 'apartments', 'expenses', 'reports'] as const).map((t) => (
                <button className={tab === t ? 'selected' : ''} onClick={() => setTab(t)} key={t}>
                  {t}
                </button>
              ))}
            </nav>
            {tab === 'calendar' && <CalendarView workspace={workspace} />}
            {tab === 'apartments' && <ApartmentsView workspace={workspace} />}
            {tab === 'bookings' && <BookingsView workspace={workspace} />}
            {tab === 'reports' && <ReportsView workspace={workspace} />}
            {tab === 'expenses' && <ExpensesView workspace={workspace} />}
          </section>
          <AssistantPanel workspace={workspace} />
        </div>
      </main>
    </>
  );
}
