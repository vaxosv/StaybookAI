import type { useAccount } from '../../../account/hooks/use-account';

export function WorkspaceHeader({ account }: { account: ReturnType<typeof useAccount> }) {
  return (
    <header>
      <div>
        <span className="eyebrow">YOUR PROPERTY WORKSPACE</span>
        <h1>Staybook</h1>
      </div>
      <div className="head-actions">
        <button onClick={() => account.setDialog('accounts')}>
          {account.session?.connection?.provider === 'local'
            ? 'Connect AI'
            : (account.session?.connection?.provider ?? 'Connect AI')}
        </button>
        <button onClick={() => account.setDialog('profile')}>{account.session?.name}</button>
      </div>
    </header>
  );
}
