import { useEffect, useRef, useState } from 'react';
import type { useAccount } from '../../account/hooks/use-account';
import { request } from '../services/client';
import type { Records } from '../types/models';

export type Usage = { used: number; limit: number | null; resets: string };
const empty: Records = { properties: [], archivedProperties: [], bookings: [], expenses: [], payments: [] };
const normalizeRecords = (records: Records): Records => ({
  ...records,
  archivedProperties: records.archivedProperties ?? [],
});

// For returning signed-in users the records request is cookie-authenticated,
// so it can start before the session check resolves instead of after it.
// Consumed once by the first workspace mount; a failed prefetch (e.g. an
// expired cookie) clears itself so later loads retry normally.
let prefetched: { records: Promise<Records>; usage: Promise<Usage | null> } | null = null;

export function prefetchWorkspaceData() {
  if (prefetched) return prefetched;
  const entry = {
    records: request<Records>(''),
    usage: request<Usage>('/assistant/usage').catch(() => null),
  };
  prefetched = entry;
  entry.records.catch(() => {
    if (prefetched === entry) prefetched = null;
  });
  return entry;
}

function consumePrefetchedWorkspaceData() {
  const entry = prefetched;
  prefetched = null;
  return entry;
}

/** Owns the workspace snapshot, its initial load and mutations that refresh it. */
export function useWorkspaceData(account: ReturnType<typeof useAccount>) {
  const [records, setRecords] = useState<Records>(empty);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [usage, setUsage] = useState<Usage | null>(null);
  const currentSession = useRef(account.session?.sessionMarker);
  useEffect(() => {
    currentSession.current = account.session?.sessionMarker;
  }, [account.session?.sessionMarker]);

  // Keep initial requests stable across Strict Mode effect replays within a session.
  const initial = useRef<{ records: Promise<Records>; usage: Promise<Usage | null> } | null>(null);
  useEffect(() => {
    let current = true;
    initial.current ??= consumePrefetchedWorkspaceData() ?? {
      records: request<Records>(''),
      usage: request<Usage>('/assistant/usage').catch(() => null),
    };
    void initial.current.usage.then((value) => {
      if (current) setUsage(value);
    });
    void initial.current.records.then(
      (value) => {
        if (current) {
          setRecords(normalizeRecords(value));
          setLoading(false);
        }
      },
      (reason: unknown) => {
        if (current) setError(reason instanceof Error ? reason.message : 'Something went wrong.');
      },
    );
    return () => {
      current = false;
    };
  }, []);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await action();
      setRecords(normalizeRecords(await request<Records>('')));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }
  async function refreshUsage() {
    try {
      setUsage(await request<Usage>('/assistant/usage'));
    } catch {
      /* Keep the last known usage if the request fails. */
    }
  }

  return { records, loading, error, setError, busy, setBusy, usage, setUsage, currentSession, run, refreshUsage };
}
