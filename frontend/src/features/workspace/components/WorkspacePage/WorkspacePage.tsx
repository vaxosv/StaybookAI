import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { HelpPage } from './HelpPage';
import { SettingsPage } from './SettingsPage';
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
  settings: SettingsPage,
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
  const [desktopAssistantOpen, setDesktopAssistantOpen] = useState(false);
  const [assistantSeen, setAssistantSeen] = useState(() => {
    try { return sessionStorage.getItem('staybook-assistant-seen') === '1'; } catch { return false; }
  });
  function toggleDesktopAssistant() {
    if (!desktopAssistantOpen && !assistantSeen) {
      setAssistantSeen(true);
      try { sessionStorage.setItem('staybook-assistant-seen', '1'); } catch { /* Keep the state for this page. */ }
    }
    setDesktopAssistantOpen(!desktopAssistantOpen);
  }
  const { loading, error } = workspace;
  const { setBookingForm } = workspace;
  useEffect(() => {
    if (tab !== 'assistant') return;
    // Visiting the full assistant page also counts as opening it in this tab.
    // oxlint-disable-next-line react/set-state-in-effect
    setAssistantSeen(true);
    try { sessionStorage.setItem('staybook-assistant-seen', '1'); } catch { /* Keep the state for this page. */ }
  }, [tab]);
  useEffect(() => {
    if (tab !== 'bookings') setBookingForm(null);
  }, [tab, setBookingForm]);
  const View = tab === 'assistant' ? null : views[tab];
  return (
    <>
      <WorkspaceHeader account={account} assistantSeen={assistantSeen} />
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
          <div className={`${styles.layout} ${tab === 'assistant' ? styles.assistantLayout : ''}`}>
            {View && <section className={styles.content}>
              <View workspace={workspace} />
            </section>}
            <div className={`${styles.workspaceSide} ${tab === 'assistant' ? styles.workspaceSideOpen : ''} ${desktopAssistantOpen ? styles.desktopAssistantOpen : ''}`}>
              <AssistantPanel workspace={workspace} closeMobile={() => workspace.setTab('calendar')} closeDesktop={() => setDesktopAssistantOpen(false)} isOpen={tab === 'assistant' || desktopAssistantOpen} />
            </div>
          </div>
          {tab !== 'assistant' && !desktopAssistantOpen && <button className={`primary ${styles.desktopAssistantButton} ${!assistantSeen ? styles.assistantAttention : ''}`} aria-label="Open AI Assistant" aria-expanded={false} aria-controls="assistant" onClick={toggleDesktopAssistant}><Sparkles size={20} /> AI Assistant</button>}
        </main>
      )}
    </>
  );
}
