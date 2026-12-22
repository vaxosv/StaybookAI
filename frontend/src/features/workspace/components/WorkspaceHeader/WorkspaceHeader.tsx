import { NavLink } from 'react-router';
import {
  CalendarDays,
  BookOpen,
  House,
  ReceiptText,
  ChartColumn,
  Sparkles,
  CircleHelp,
  CircleUserRound,
} from 'lucide-react';
import { paths } from '../../../../app/paths';
import type { useAccount } from '../../../account/hooks/use-account';
import styles from './WorkspaceHeader.module.css';

const tabs = {
  calendar: CalendarDays,
  bookings: BookOpen,
  apartments: House,
  expenses: ReceiptText,
  reports: ChartColumn,
};

export function WorkspaceHeader({
  account,
  showAssistant,
}: {
  account: ReturnType<typeof useAccount>;
  showAssistant: boolean;
}) {
  return (
    <header className={styles.workspaceBar}>
      <NavLink className={styles.workspaceBrand} to={paths.calendar}>
        <img src="/mark.svg" alt="" width="30" height="30" />
        Staybook
      </NavLink>
      <nav aria-label="Workspace">
        {Object.entries(tabs).map(([tab, Icon]) => (
          <NavLink key={tab} to={paths[tab as keyof typeof tabs]}>
            <Icon size={17} />
            {tab}
          </NavLink>
        ))}
      </nav>
      <div className={styles.headActions}>
        {showAssistant && (
          <button
            className={styles.assistantShortcut}
            aria-label="Open assistant"
            onClick={() => {
              const panel = document.getElementById('assistant');
              panel?.scrollIntoView({ block: 'start' });
              panel
                ?.querySelector<HTMLElement>('textarea, button:not(:disabled)')
                ?.focus({ preventScroll: true });
            }}
          >
            <Sparkles size={19} />
          </button>
        )}
        <NavLink aria-label="Help" title="Help" to={paths.help}>
          <CircleHelp size={20} />
        </NavLink>
        <button
          aria-label={account.session?.name ?? 'Profile'}
          onClick={() => account.setDialog('profile')}
        >
          <CircleUserRound size={20} />
          <span>{account.session?.name}</span>
        </button>
      </div>
    </header>
  );
}
