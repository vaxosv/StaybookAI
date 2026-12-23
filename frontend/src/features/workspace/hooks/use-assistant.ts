import { useEffect, useRef, useState } from 'react';
import type { useAccount } from '../../account/hooks/use-account';
import { request } from '../services/client';
import type { Booking, Proposal } from '../types/models';
import type { useWorkspaceData, Usage } from './use-workspace-data';

type Dependencies = {
  account: ReturnType<typeof useAccount>;
  data: ReturnType<typeof useWorkspaceData>;
  today: string;
  name: (id: string) => string;
};

/** Owns conversation, proposal review and session-safe assistant requests. */
export function useAssistant({ account, data, today, name }: Dependencies) {
  const { busy, setBusy, setUsage, currentSession, run } = data;
  const [question, setQuestion] = useState('');
  const requestIdentity = useRef<{ text: string; id: string } | null>(null);
  const [history, setHistory] = useState<{ role: 'user' | 'assistant'; text: string }[]>([]);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');
  const [pendingMessage, setPendingMessage] = useState('');
  const conversationRef = useRef<HTMLDivElement>(null);
  const followConversationRef = useRef(true);

  useEffect(() => {
    const conversation = conversationRef.current;
    if (conversation && followConversationRef.current)
      conversation.scrollTop = conversation.scrollHeight;
  }, [history, pendingMessage, proposal]);

  async function ask(event: React.FormEvent) {
    event.preventDefault();
    const submittedSession = account.session?.sessionMarker;
    const message = question.trim();
    if (!message || busy || chatLoading) return;
    if (requestIdentity.current?.text !== message)
      requestIdentity.current = { text: message, id: crypto.randomUUID() };
    const idempotencyKey = requestIdentity.current.id;
    setBusy(true);
    setChatLoading(true);
    followConversationRef.current = true;
    setPendingMessage(message);
    setChatError('');
    try {
      const result = await request<Proposal>(
        '/assistant',
        { message, history: history.slice(-10), today },
        idempotencyKey,
        account.session?.sessionMarker ?? undefined,
      );
      if (currentSession.current !== submittedSession) return;
      setProposal(result);
      setHistory((previous) => [
        ...previous,
        { role: 'user', text: message },
        { role: 'assistant', text: result.message },
      ]);
      setQuestion('');
      requestIdentity.current = null;
    } catch (reason) {
      if (currentSession.current === submittedSession)
        setChatError(reason instanceof Error ? reason.message : 'Could not ask AI. Please try again.');
    } finally {
      if (currentSession.current === submittedSession) {
        void request<Usage>('/assistant/usage')
          .then((value) => {
            if (currentSession.current === submittedSession) setUsage(value);
          })
          .catch(() => {});
        setPendingMessage('');
        setChatLoading(false);
        setBusy(false);
      }
    }
  }
  function reviewStay(booking: Omit<Booking, 'id' | 'canceled'>) {
    followConversationRef.current = true;
    const message = 'Review this booking before saving it.';
    setHistory((previous) => [
      ...previous,
      { role: 'user', text: name(booking.propertyId) },
      { role: 'assistant', text: message },
    ]);
    setProposal({ action: 'reservation', message, data: JSON.stringify({ data: booking }) });
  }
  function confirm() {
    if (!proposal || proposal.action === 'none') return;
    void run(async () => {
      let payload: unknown;
      try {
        payload = JSON.parse(proposal.data);
      } catch {
        throw new Error('The proposed action could not be read. Please ask again.');
      }
      await request('/' + proposal.action, payload);
      setHistory((previous) => [
        ...previous,
        { role: 'assistant', text: 'The owner confirmed the proposed change and it was saved.' },
      ]);
      setProposal(null);
    });
  }
  return {
    question,
    setQuestion,
    history,
    proposal,
    setProposal,
    chatLoading,
    chatError,
    setChatError,
    pendingMessage,
    conversationRef,
    followConversationRef,
    ask,
    reviewStay,
    confirm,
  };
}
