import { AccountDialog } from '../features/account/components/AccountDialog/AccountDialog';
import { WelcomePage } from '../features/account/components/WelcomePage/WelcomePage';
import { useWorkspace } from '../features/workspace/hooks/use-workspace';
import { WorkspacePage } from '../features/workspace/components/WorkspacePage/WorkspacePage';
import '../styles/booking.css';

export default function App() {
  const workspace = useWorkspace();
  const { account } = workspace;

  return (
    <div className="shell">
      {account.session?.name ? (
        <WorkspacePage workspace={workspace} />
      ) : (
        <WelcomePage account={account} />
      )}
      <div className="account-dialog">
        <AccountDialog
          page={account.dialog}
          close={() => account.setDialog(null)}
          session={account.session}
          pending={account.pending}
          error={account.error}
          connect={(provider) => account.connect(provider, false)}
          disconnect={account.disconnect}
          logout={account.logout}
          setPage={account.setDialog}
        />
      </div>
    </div>
  );
}
