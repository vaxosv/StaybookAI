import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { paths } from '../../../../app/paths';
import { WorkspaceSkeleton } from './WorkspaceSkeleton';
import { useWorkspace, type Workspace } from '../../hooks/use-workspace';
import { AssistantPanel } from '../AssistantPanel/AssistantPanel';

const HelpPage = lazy(() => import('./HelpPage').then((module) => ({ default: module.HelpPage })));
const SettingsPage = lazy(() =>
  import('./SettingsPage').then((module) => ({ default: module.SettingsPage })),
);
const SubscriptionPage = lazy(() =>
  import('../SubscriptionPage/SubscriptionPage').then((module) => ({ default: module.SubscriptionPage })),
);
const CalendarView = lazy(() =>
  import('../CalendarView/CalendarView').then((module) => ({ default: module.CalendarView })),
);
const ApartmentsView = lazy(() =>
  import('../ApartmentsView/ApartmentsView').then((module) => ({ default: module.ApartmentsView })),
);
const BookingsView = lazy(() =>
  import('../BookingsView/BookingsView').then((module) => ({ default: module.BookingsView })),
);
const ReportsView = lazy(() =>
  import('../ReportsView/ReportsView').then((module) => ({ default: module.ReportsView })),
);
const ExpensesView = lazy(() =>
  import('../ExpensesView/ExpensesView').then((module) => ({ default: module.ExpensesView })),
);
import { WorkspaceHeader } from '../WorkspaceHeader/WorkspaceHeader';
import launcherStyles from '../AssistantLauncher.module.css';
import styles from './WorkspacePage.module.css';

const views = {
  help: HelpPage,
  subscription: SubscriptionPage,
  settings: SettingsPage,
  calendar: CalendarView,
  apartments: ApartmentsView,
  bookings: BookingsView,
  reports: ReportsView,
  expenses: ExpensesView,
};
const assistantSeenKey = 'staybook-assistant-seen';
const assistantAttentionInterval = 20 * 60 * 1000;

function readAssistantSeen() {
  try {
    const seenAt = Number(sessionStorage.getItem(assistantSeenKey));
    if (!Number.isFinite(seenAt) || seenAt <= 0) return { at: null, active: false };
    return { at: seenAt, active: seenAt + assistantAttentionInterval > Date.now() };
  } catch {
    return { at: null, active: false };
  }
}
export function WorkspacePage({
  account,
  tab,
}: {
  account: Workspace['account'];
  tab: keyof typeof paths;
}) {
  const workspace = useWorkspace(account);
  const [desktopAssistantOpen, setDesktopAssistantOpen] = useState(false);
  const [assistantSeen, setAssistantSeen] = useState(readAssistantSeen);
  const markAssistantSeen = useCallback(() => {
    const now = Date.now();
    try { sessionStorage.setItem(assistantSeenKey, String(now)); } catch { /* Keep the state for this page. */ }
    setAssistantSeen({ at: now, active: true });
  }, []);
  useEffect(() => {
    if (!assistantSeen.active || assistantSeen.at === null) return;
    const timeout = setTimeout(() => {
      try { sessionStorage.removeItem(assistantSeenKey); } catch { /* Keep the state for this page. */ }
      setAssistantSeen({ at: null, active: false });
    }, Math.max(0, assistantSeen.at + assistantAttentionInterval - Date.now()));
    return () => clearTimeout(timeout);
  }, [assistantSeen]);
  function openDesktopAssistant() {
    markAssistantSeen();
    setDesktopAssistantOpen(true);
  }
  const { loading, error } = workspace;
  const { setBookingForm } = workspace;
  useEffect(() => {
    if (tab !== 'assistant') return;
    // Visiting the full assistant page also counts as opening it in this tab.
    // oxlint-disable-next-line react/set-state-in-effect
    markAssistantSeen();
  }, [tab, markAssistantSeen]);
  useEffect(() => {
    if (tab !== 'bookings') setBookingForm(null);
  }, [tab, setBookingForm]);
  const View = tab === 'assistant' ? null : views[tab];
  const assistantAttention = !assistantSeen.active && tab !== 'assistant';
  return (
    <>
      <WorkspaceHeader account={account} assistantAttention={assistantAttention} />
      {tab === 'help' ? (
        <main>
          <Suspense fallback={<WorkspaceSkeleton contentOnly />}>
            <HelpPage />
          </Suspense>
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
          <div className={`${styles.layout} ${tab === 'assistant' ? styles.assistantLayout : ''}`}>
            {View && <section className={styles.content}>
              <Suspense fallback={<WorkspaceSkeleton contentOnly />}>
                <View workspace={workspace} />
              </Suspense>
            </section>}
            <div className={`${styles.workspaceSide} ${tab === 'assistant' ? styles.workspaceSideOpen : ''} ${desktopAssistantOpen ? styles.desktopAssistantOpen : ''}`}>
              <AssistantPanel workspace={workspace} closeMobile={() => workspace.setTab('calendar')} closeDesktop={() => setDesktopAssistantOpen(false)} isOpen={tab === 'assistant' || desktopAssistantOpen} />
            </div>
          </div>
          {tab !== 'assistant' && !desktopAssistantOpen && (
            <button
              className={`${styles.desktopAssistantButton} ${launcherStyles.surface} ${assistantAttention ? launcherStyles.attention : ''}`}
              aria-label="Open AI Assistant"
              aria-expanded={false}
              aria-controls="assistant"
              onClick={openDesktopAssistant}
            >
              <Sparkles size={20} aria-hidden="true" /> AI Assistant
            </button>
          )}
        </main>
      )}
    </>
  );
}
