import { useEffect, useRef, useState } from 'react';
import type { useAccount } from '../../account/hooks/use-account';
import { request } from '../services/client';
import type { ChatBooking, Proposal, PropertyDraft } from '../types/models';
import type { useWorkspaceData, Usage } from './use-workspace-data';

const firstApartmentPrompt =
  "You don't have any apartments yet. Tell me about your first apartment — what should I name it? You can include its address and notes too.";

type Dependencies = {
  account: ReturnType<typeof useAccount>;
  data: ReturnType<typeof useWorkspaceData>;
  today: string;
};

/** Owns conversation, pending booking draft, proposal review and session-safe assistant requests. */
export function useAssistant({ account, data, today }: Dependencies) {
  const { busy, setBusy, setUsage, currentSession, run, loading, records } = data;
  const [question, setQuestion] = useState('');
  const requestIdentity = useRef<{ text: string; id: string } | null>(null);
  const [history, setHistory] = useState<{ role: 'user' | 'assistant'; text: string }[]>([]);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [bookingDraft, setBookingDraft] = useState<ChatBooking | null>(null);
  const [propertyDraft, setPropertyDraft] = useState<PropertyDraft | null>(null);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');
  const [pendingMessage, setPendingMessage] = useState('');
  const conversationRef = useRef<HTMLDivElement>(null);
  const followConversationRef = useRef(true);
  const firstApartmentAsked = useRef(false);

  useEffect(() => {
    if (
      firstApartmentAsked.current ||
      loading ||
      records.properties.length > 0 ||
      records.archivedProperties.length > 0 ||
      history.length > 0 ||
      proposal ||
      bookingDraft ||
      propertyDraft ||
      pendingMessage
    )
      return;
    firstApartmentAsked.current = true;
    setHistory([{ role: 'assistant', text: firstApartmentPrompt }]);
  }, [
    loading,
    records.properties.length,
    records.archivedProperties.length,
    history.length,
    proposal,
    bookingDraft,
    propertyDraft,
    pendingMessage,
  ]);

  useEffect(() => {
    const conversation = conversationRef.current;
    if (conversation && followConversationRef.current)
      conversation.scrollTop = conversation.scrollHeight;
  }, [history, pendingMessage, proposal, bookingDraft, propertyDraft]);

  function discardBooking() {
    setProposal(null);
    setBookingDraft(null);
    setPropertyDraft(null);
  }

  async function sendAssistant(
    message: string,
    selection: { field: 'propertyId'; value: string } | undefined,
    idempotencyKey: string,
  ) {
    const submittedSession = account.session?.sessionMarker;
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
          ...(propertyDraft ? { propertyDraft } : {}),
          ...(selection ? { selection } : {}),
        },
        idempotencyKey,
        account.session?.sessionMarker ?? undefined,
      );
      if (currentSession.current !== submittedSession) return;
      if (result.action === 'abandon') {
        setProposal(null);
        setBookingDraft(null);
        setPropertyDraft(null);
      } else {
        setProposal(result);
        if (result.propertyDraft) {
          setPropertyDraft(result.propertyDraft);
          setBookingDraft(null);
        } else if (result.bookingDraft) {
          setBookingDraft(result.bookingDraft);
          setPropertyDraft(null);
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
              setPropertyDraft(null);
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

  async function ask(event: React.FormEvent) {
    event.preventDefault();
    const message = question.trim();
    if (!message || busy || chatLoading) return;
    if (requestIdentity.current?.text !== message)
      requestIdentity.current = { text: message, id: crypto.randomUUID() };
    await sendAssistant(message, undefined, requestIdentity.current.id);
  }

  async function choose(field: 'propertyId', value: string, label: string) {
    if (busy || chatLoading) return;
    await sendAssistant(label, { field, value }, crypto.randomUUID());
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
      setPropertyDraft(null);
    });
  }

  return {
    question,
    setQuestion,
    history,
    proposal,
    setProposal,
    bookingDraft,
    propertyDraft,
    discardBooking,
    chatLoading,
    chatError,
    setChatError,
    pendingMessage,
    conversationRef,
    followConversationRef,
    ask,
    choose,
    confirm,
  };
}
