import { useNavigate } from 'react-router';
import { paths } from '../../../app/paths';
import type { useAccount } from '../../account/hooks/use-account';
import { useAssistant } from './use-assistant';
import { useBookingEditor } from './use-booking-editor';
import { useWorkspaceData } from './use-workspace-data';
import { useWorkspaceViews } from './use-workspace-views';

/** Composes the session-scoped workspace used by the workspace screens. */
export function useWorkspace(account: ReturnType<typeof useAccount>) {
  const navigate = useNavigate();
  const setTab = (tab: keyof typeof paths) => navigate(paths[tab]);
  const data = useWorkspaceData(account);
  const views = useWorkspaceViews(data.records);
  const booking = useBookingEditor({ run: data.run, setError: data.setError, setTab });
  const assistant = useAssistant({ account, data, today: views.today });
  const { records, loading, error, busy, usage, run, refreshUsage } = data;
  return {
    account,
    setTab,
    records,
    loading,
    error,
    busy,
    usage,
    run,
    refreshUsage,
    ...views,
    ...booking,
    ...assistant,
  };
}

export type Workspace = ReturnType<typeof useWorkspace>;
