import { ChevronRight } from 'lucide-react';
import type { Workspace } from '../../hooks/use-workspace';
import styles from './WorkspacePage.module.css';

export function SettingsPage({ workspace }: { workspace: Workspace }) {
  return (
    <section className={styles.settingsPage}>
      <div className={styles.settingsHeading}><h2>Settings</h2></div>
      <div className={`card ${styles.settingsCard}`}>
        <button className={styles.settingsOption} onClick={() => workspace.account.setDialog('profile')}>
          <span className={styles.settingsOptionText}><strong>Account</strong><small>View your account and sign out</small></span>
          <ChevronRight size={18} />
        </button>
        <button className={styles.settingsOption} onClick={() => workspace.account.setDialog('privacy')}>
          <span className={styles.settingsOptionText}><strong>Privacy</strong><small>Learn how your records are used</small></span>
          <ChevronRight size={18} />
        </button>
      </div>
    </section>
  );
}
