import { ChevronRight, CircleUserRound, Shield } from 'lucide-react';
import type { Workspace } from '../../hooks/use-workspace';
import styles from './WorkspacePage.module.css';

export function SettingsPage({ workspace }: { workspace: Workspace }) {
  return (
    <section className={styles.settingsPage}>
      <div className={styles.settingsHeading}><h2>Settings</h2><p>Manage your account and review your privacy information.</p></div>
      <div className={`card ${styles.settingsCard}`}>
        <button className={styles.settingsOption} onClick={() => workspace.account.setDialog('profile')}>
          <CircleUserRound size={20} />
          <span className={styles.settingsOptionText}><strong>Account</strong><small>View your account and sign out</small></span>
          <ChevronRight size={18} />
        </button>
        <button className={styles.settingsOption} onClick={() => workspace.account.setDialog('privacy')}>
          <Shield size={20} />
          <span className={styles.settingsOptionText}><strong>Privacy</strong><small>Learn how your records are used</small></span>
          <ChevronRight size={18} />
        </button>
      </div>
    </section>
  );
}
