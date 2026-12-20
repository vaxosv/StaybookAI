import { useEffect, useRef, useState } from 'react';
import { useAccount } from '../../account/hooks/use-account';
import { getOverview, localDate } from '../utils/overview';
import { request } from '../services/client';
import type { Booking, Proposal, Records } from '../types/models';

const empty: Records = { properties: [], bookings: [], expenses: [], payments: [] };
export const blankBooking = {
  propertyId: '',
  guest: '',
  contact: '',
  checkIn: '',
  checkOut: '',
  price: '',
  paymentStatus: 'unpaid',
  notes: '',
};

export function useWorkspace() {
  const account = useAccount();
  const [records, setRecords] = useState<Records>(empty);
  const [tab, setTab] = useState<'calendar' | 'bookings' | 'apartments' | 'expenses' | 'reports'>(
    'calendar',
  );
  const [error, setError] = useState('');
  const [property, setProperty] = useState({ name: '', address: '', notes: '' });
  const [propertyEdit, setPropertyEdit] = useState<string | null>(null);
  const [propertyFormOpen, setPropertyFormOpen] = useState(false);
  const [expenseEdit, setExpenseEdit] = useState<string | null>(null);
  const [draft, setDraft] = useState(blankBooking);
  const [editing, setEditing] = useState<string | null>(null);
  const [expense, setExpense] = useState({ description: '', date: '', amount: '', propertyId: '' });
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<{ role: 'user' | 'assistant'; text: string }[]>([]);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');
  const [pendingMessage, setPendingMessage] = useState('');
  const conversationRef = useRef<HTMLDivElement>(null);
  const followConversationRef = useRef(true);
  const [busy, setBusy] = useState(false);
  const [month, setMonth] = useState(() => localDate().slice(0, 7));
  const [reportFrom, setReportFrom] = useState(() => new Date().getFullYear() + '-01-01');
  const [reportTo, setReportTo] = useState(() => new Date().getFullYear() + '-12-31');
  const [search, setSearch] = useState('');
  const [payment, setPayment] = useState({ bookingId: '', date: '', amount: '' });
  const load = async () => setRecords(await request<Records>(''));
  useEffect(() => {
    let current = true;
    // Reset account-specific data whenever the signed-in account changes.
    // oxlint-disable-next-line react/set-state-in-effect
    setHistory([]);
    setProposal(null);
    setQuestion('');
    setChatError('');
    setError('');
    setRecords(empty);
    if (account.session?.name) {
      void request<Records>('')
        .then((value) => {
          if (current) setRecords(value);
        })
        .catch((e: unknown) => {
          if (current) setError(e instanceof Error ? e.message : 'Something went wrong.');
        });
    }
    return () => {
      current = false;
    };
  }, [account.session?.name]);
  useEffect(() => {
    const conversation = conversationRef.current;
    if (conversation && followConversationRef.current)
      conversation.scrollTop = conversation.scrollHeight;
  }, [history, pendingMessage, proposal]);
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await action();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }
  function submitBooking(e: React.FormEvent) {
    e.preventDefault();
    void run(async () => {
      const { price, ...rest } = draft;
      await request('/reservation', {
        ...(editing ? { id: editing } : {}),
        data: { ...rest, priceCents: Math.round(Number(price) * 100) },
      });
      setDraft(blankBooking);
      setEditing(null);
    });
  }
  function edit(b: Booking) {
    setDraft({
      propertyId: b.propertyId,
      guest: b.guest,
      contact: b.contact,
      checkIn: b.checkIn,
      checkOut: b.checkOut,
      price: String(b.priceCents / 100),
      paymentStatus: b.paymentStatus,
      notes: b.notes,
    });
    setEditing(b.id);
    setTab('bookings');
  }
  const active = records.bookings.filter((b) => !b.canceled);
  const today = localDate();
  const overview = getOverview(records.bookings, today);
  const monthStart = new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1);
  const days = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0).getDate();
  const name = (id: string) => records.properties.find((p) => p.id === id)?.name ?? 'Apartment';
  async function ask(e: React.FormEvent) {
    e.preventDefault();
    if (!account.session?.connection || account.session.connection.provider === 'local') {
      account.setDialog('accounts');
      return;
    }
    const message = question.trim();
    if (!message || busy || chatLoading) return;
    setBusy(true);
    setChatLoading(true);
    followConversationRef.current = true;
    setPendingMessage(message);
    setChatError('');
    try {
      const result = await request<Proposal>(
        '/assistant',
        { message, history: history.slice(-10), today },
        account.session.connection.id,
      );
      setProposal(result);
      setHistory((h) => [
        ...h,
        { role: 'user' as const, text: message },
        { role: 'assistant' as const, text: result.message },
      ]);
      setQuestion('');
    } catch (e) {
      setChatError(e instanceof Error ? e.message : 'Could not ask AI. Please try again.');
    } finally {
      setPendingMessage('');
      setChatLoading(false);
      setBusy(false);
    }
  }
  function confirm() {
    if (!proposal || proposal.action === 'none') return;
    void run(async () => {
      let data: unknown;
      try {
        data = JSON.parse(proposal.data);
      } catch {
        throw new Error('The proposed action could not be read. Please ask again.');
      }
      await request('/' + proposal.action, data);
      setHistory((h) => [
        ...h,
        {
          role: 'assistant' as const,
          text: 'The owner confirmed the proposed change and it was saved.',
        },
      ]);
      setProposal(null);
    });
  }
  return {
    account,
    records,
    tab,
    setTab,
    error,
    property,
    setProperty,
    propertyEdit,
    setPropertyEdit,
    propertyFormOpen,
    setPropertyFormOpen,
    expenseEdit,
    setExpenseEdit,
    draft,
    setDraft,
    editing,
    setEditing,
    expense,
    setExpense,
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
    busy,
    month,
    setMonth,
    reportFrom,
    setReportFrom,
    reportTo,
    setReportTo,
    search,
    setSearch,
    payment,
    setPayment,
    run,
    submitBooking,
    edit,
    active,
    today,
    overview,
    monthStart,
    days,
    name,
    ask,
    confirm,
  };
}

export type Workspace = ReturnType<typeof useWorkspace>;
