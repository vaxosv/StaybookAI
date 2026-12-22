import styles from './WorkspacePage.module.css';

export function WorkspaceSkeleton({ contentOnly = false }: { contentOnly?: boolean }) {
  return (
    <div className={styles.workspaceLoading} role="status" aria-label="Loading workspace">
      {!contentOnly && (
        <header>
          <h1>Staybook</h1>
          <span />
        </header>
      )}
      <div className={styles.loadingLayout} aria-hidden="true">
        <div>
          <span />
          <span />
          <div className={styles.loadingPanel} />
        </div>
        <div className={styles.loadingPanel} />
      </div>
    </div>
  );
}
