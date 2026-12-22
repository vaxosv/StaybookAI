export function WorkspaceSkeleton({ contentOnly = false }: { contentOnly?: boolean }) {
  return (
    <div className="workspace-loading" role="status" aria-label="Loading workspace">
      {!contentOnly && (
        <header>
          <h1>Staybook</h1>
          <span />
        </header>
      )}
      <div className="loading-layout" aria-hidden="true">
        <div>
          <span />
          <span />
          <div className="loading-panel" />
        </div>
        <div className="loading-panel" />
      </div>
    </div>
  );
}
