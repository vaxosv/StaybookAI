import { useEffect, useRef, useState } from 'react';
import type { useAccount } from '../../account/hooks/use-account';
import { request } from '../services/client';
import type { ChatBooking, Proposal } from '../types/models';
import type { useWorkspaceData, Usage } from './use-workspace-data';

type Dependencies = {
  account: ReturnType<typeof useAccount>;
  data: ReturnType<typeof useWorkspaceData>;
  today: string;
};

/** Owns conversation, pending booking draft, proposal review and session-safe assistant requests. */
export function useAssistant({ account, data, today }: Dependencies) {
  const { busy, setBusy, setUsage, currentSession, run } = data;
  const [question, setQuestion] = useState('');
  const requestIdentity = useRef<{ text: string; id: string } | null>(null);
  const [history, setHistory] = useState<{ role: 'user' | 'assistant'; text: string }[]>([]);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [bookingDraft, setBookingDraft] = useState<ChatBooking | null>(null);
  const [editingDraft, setEditingDraft] = useState(false);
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

  function updateBookingDraft(patch: Partial<ChatBooking>) {
    setBookingDraft((current) => (current ? { ...current, ...patch } : current));
  }

  function discardBooking() {
    setProposal(null);
    setBookingDraft(null);
    setEditingDraft(false);
  }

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
        {
          message,
          history: history.slice(-10),
          today,
          ...(bookingDraft ? { draft: bookingDraft } : {}),
        },
        idempotencyKey,
        account.session?.sessionMarker ?? undefined,
      );
      if (currentSession.current !== submittedSession) return;
      if (result.action === 'abandon') {
        setProposal(null);
        setBookingDraft(null);
        setEditingDraft(false);
      } else {
        setProposal(result);
        setEditingDraft(false);
        if (result.bookingDraft) {
          setBookingDraft(result.bookingDraft);
        } else if (result.action === 'reservation') {
          try {
            const parsed = JSON.parse(result.data) as {
              id?: string;
              data?: Omit<ChatBooking, 'existingBookingId' | 'checkoutTime'>;
            };
            if (parsed.data && typeof parsed.data === 'object') {
              setBookingDraft({
                ...parsed.data,
                existingBookingId: parsed.id ?? null,
                checkoutTime: bookingDraft?.checkoutTime ?? '',
              });
            }
          } catch {
            /* Keep the previous draft if a reservation payload cannot be read. */
          }
        }
      }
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

  function reviewStay(booking: ChatBooking) {
    if (booking.priceCents === null) return;
    followConversationRef.current = true;
    const { existingBookingId, checkoutTime: _checkoutTime, ...fields } = booking;
    const message = existingBookingId
      ? 'Review these changes before saving them.'
      : 'Review this booking before saving it.';
    const payload = existingBookingId ? { id: existingBookingId, data: fields } : { data: fields };
    setBookingDraft(booking);
    setEditingDraft(false);
    setProposal({ action: 'reservation', message, data: JSON.stringify(payload) });
  }

  function confirm() {
    if (!proposal || proposal.action === 'none' || proposal.action === 'abandon') return;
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
      setBookingDraft(null);
      setEditingDraft(false);
    });
  }

  return {
    question,
    setQuestion,
    history,
    proposal,
    setProposal,
    bookingDraft,
    setBookingDraft,
    updateBookingDraft,
    editingDraft,
    setEditingDraft,
    discardBooking,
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
