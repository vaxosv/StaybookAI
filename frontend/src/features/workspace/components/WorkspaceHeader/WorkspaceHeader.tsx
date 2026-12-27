import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import {
  CalendarDays,
  BookOpen,
  House,
  LayoutDashboard,
  ReceiptText,
  ChartColumn,
  Sparkles,
  CircleHelp,
  CircleUserRound,
  Crown,
  Menu,
  Settings,
  X,
} from 'lucide-react';
import { paths } from '../../../../app/paths';
import type { useAccount } from '../../../account/hooks/use-account';
import launcherStyles from '../AssistantLauncher.module.css';
import styles from './WorkspaceHeader.module.css';

const tabs = {
  calendar: CalendarDays,
  bookings: BookOpen,
  assistant: Sparkles,
  expenses: ReceiptText,
  reports: ChartColumn,
};
const menuItems = {
  calendar: CalendarDays,
  bookings: BookOpen,
  apartments: House,
  reports: ChartColumn,
  expenses: ReceiptText,
};

export function WorkspaceHeader({ account, assistantAttention }: {
  account: ReturnType<typeof useAccount>;
  assistantAttention: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarPinned, setSidebarPinned] = useState(() => {
    try { return localStorage.getItem('staybook-sidebar-open') === '1'; } catch { return false; }
  });
  const { pathname } = useLocation();
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    document.documentElement.classList.toggle('staybook-sidebar-pinned', sidebarPinned);
    try { localStorage.setItem('staybook-sidebar-open', sidebarPinned ? '1' : '0'); } catch { /* Keep the preference for this page. */ }
    return () => document.documentElement.classList.remove('staybook-sidebar-pinned');
  }, [sidebarPinned]);
  function openMenu() {
    if (window.matchMedia('(min-width: 861px)').matches) setSidebarPinned(true);
    else setMenuOpen(true);
  }
  function closeMenu() {
    if (window.matchMedia('(min-width: 861px)').matches) setSidebarPinned(false);
    setMenuOpen(false);
    menuButton.current?.focus();
  }
  useEffect(() => {
    if (!menuOpen) return;
    closeButton.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        menuButton.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);
  return (
    <header className={styles.workspaceBar}>
      <button ref={menuButton} className={styles.menuButton} aria-label="Open menu" aria-expanded={menuOpen || sidebarPinned} aria-controls="workspace-menu" onClick={openMenu}>
        <Menu size={21} />
      </button>
      <NavLink className={styles.workspaceBrand} to={paths.calendar}>
        <img src="/mark.svg" alt="" width="30" height="30" />
        Staybook
      </NavLink>
      <nav aria-label="Workspace" className={pathname === paths.assistant ? styles.hideMobileNav : undefined}>
        {Object.entries(tabs).map(([tab, Icon]) => {
          const isAssistant = tab === 'assistant';
          const iconClass = isAssistant
            ? `${styles.navIcon} ${launcherStyles.surface} ${assistantAttention ? launcherStyles.attention : ''}`
            : styles.navIcon;
          return (
            <NavLink key={tab} to={paths[tab as keyof typeof tabs]} className={isAssistant ? styles.centerTab : undefined}>
              <span className={iconClass} aria-hidden="true"><Icon size={19} /></span>
              <span className={styles.navLabel}>{isAssistant ? 'AI Assistant' : tab}</span>
            </NavLink>
          );
        })}
      </nav>
      <div className={styles.headActions}>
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
      {(menuOpen || sidebarPinned) && (
        <div className={`${styles.menuOverlay} ${sidebarPinned ? styles.menuOverlayPinned : ''} ${!menuOpen ? styles.menuClosedOnMobile : ''}`} onClick={closeMenu}>
          <aside id="workspace-menu" className={styles.menuDrawer} aria-label="All workspace sections" onClick={(event) => event.stopPropagation()}>
            <div className={styles.menuHeading}>
              <strong>Menu</strong>
              <button ref={closeButton} aria-label="Close menu" onClick={closeMenu}><X size={20} /></button>
            </div>
            <div role="navigation" aria-label="All workspace sections" className={styles.menuLinks}>
              {Object.entries(menuItems).map(([tab, Icon]) => (
                <NavLink key={tab} to={paths[tab as keyof typeof menuItems]} onClick={() => setMenuOpen(false)}>
                  {tab === 'calendar' ? <LayoutDashboard size={19} /> : <Icon size={19} />}{tab === 'calendar' ? 'Overview' : tab}
                </NavLink>
              ))}
            </div>
            <div className={`${styles.menuLinks} ${styles.menuFooter}`}>
              <NavLink to={paths.subscription} onClick={() => setMenuOpen(false)}><Crown size={19} /> Subscription</NavLink>
              <NavLink to={paths.settings} onClick={() => setMenuOpen(false)}><Settings size={19} /> Settings</NavLink>
              <NavLink to={paths.help} onClick={() => setMenuOpen(false)}><CircleHelp size={19} /> Help</NavLink>
              <button onClick={() => {
                if (menuOpen) menuButton.current?.focus();
                setMenuOpen(false);
                account.setDialog('profile');
              }}><CircleUserRound size={19} /> Profile</button>
            </div>
          </aside>
        </div>
      )}
    </header>
  );
}
