import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { paths } from '../../../app/paths';
import type { useAccount } from '../../account/hooks/use-account';
import { getOverview, localDate } from '../utils/overview';
import { request } from '../services/client';
import type { Booking, Proposal, Records } from '../types/models';

const empty: Records = { properties: [], bookings: [], expenses: [], payments: [] };
const blankBooking = {
  propertyId: '',
  guest: '',
  contact: '',
  checkIn: '',
  checkOut: '',
  price: '',
  paymentStatus: 'unpaid',
  notes: '',
};

export function useWorkspace(account: ReturnType<typeof useAccount>) {
  const navigate = useNavigate();
  const setTab = (tab: keyof typeof paths) => navigate(paths[tab]);
  const [loading, setLoading] = useState(true);
  const currentSession = useRef(account.session?.sessionMarker);
  useEffect(() => { currentSession.current = account.session?.sessionMarker; }, [account.session?.sessionMarker]);
  const [records, setRecords] = useState<Records>(empty);
  const [error, setError] = useState('');
  const [property, setProperty] = useState({ name: '', address: '', notes: '' });
  const [propertyEdit, setPropertyEdit] = useState<string | null>(null);
  const [propertyFormOpen, setPropertyFormOpen] = useState(false);
  const [bookingForm, setBookingForm] = useState<'booking' | 'payment' | 'details' | null>(null);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [bookingDetailsOrigin, setBookingDetailsOrigin] = useState<'calendar' | 'bookings'>('calendar');
  const [draft, setDraft] = useState(blankBooking);
  const [editing, setEditing] = useState<string | null>(null);
  const [bookingEditFromDetails, setBookingEditFromDetails] = useState(false);
  const [usage, setUsage] = useState<{ used: number; limit: number; resets: string } | null>(null);
  const [question, setQuestion] = useState('');
  const requestIdentity = useRef<{ text: string; id: string } | null>(null);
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
  // WorkspacePage is keyed by session. Share the initial requests across effect
  // replays, but never between owners or after signing out.
  const initial = useRef<{
    records: Promise<Records>;
    usage: Promise<typeof usage>;
  } | null>(null);
  useEffect(() => {
    let current = true;
    initial.current ??= {
      records: request<Records>(''),
      usage: request<typeof usage>('/assistant/usage').catch(() => null),
    };
    void initial.current.usage.then(value => {
      if (current) setUsage(value);
    });
    void initial.current.records.then(
      value => {
        if (!current) return;
        setRecords(value);
        setLoading(false);
      },
      (e: unknown) => {
        if (current) setError(e instanceof Error ? e.message : 'Something went wrong.');
      },
    );
    return () => {
      current = false;
    };
  }, []);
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
  function closeBookingForm() {
    setBookingForm(null);
    setEditing(null);
    setDraft(blankBooking);
    setPayment({ bookingId: '', date: '', amount: '' });
    setError('');
  }
  function addBooking() {
    setEditing(null);
    setDraft(blankBooking);
    setBookingForm('booking');
  }
  function submitBooking(e: React.FormEvent) {
    e.preventDefault();
    void run(async () => {
      const { price, ...rest } = draft;
      await request('/reservation', {
        ...(editing ? { id: editing } : {}),
        data: { ...rest, priceCents: Math.round(Number(price) * 100) },
      });
      closeBookingForm();
    });
  }
  function edit(b: Booking) {
    setBookingEditFromDetails(bookingForm === 'details');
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
    setBookingForm('booking');
    setTab('bookings');
  }
  function showBooking(b: Booking, origin: 'calendar' | 'bookings' = 'calendar') {
    setSelectedBookingId(b.id);
    setBookingDetailsOrigin(origin);
    setBookingForm('details');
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
    const submittedSession = account.session?.sessionMarker;
    const message = question.trim();
    if (!message || busy || chatLoading) return;
    if (requestIdentity.current?.text !== message) requestIdentity.current = { text: message, id: crypto.randomUUID() };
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
      setHistory((h) => [
        ...h,
        { role: 'user' as const, text: message },
        { role: 'assistant' as const, text: result.message },
      ]);
      setQuestion('');
      requestIdentity.current = null;
    } catch (e) {
      if (currentSession.current === submittedSession) setChatError(e instanceof Error ? e.message : 'Could not ask AI. Please try again.');
    } finally {
      if (currentSession.current === submittedSession) void request<{ used: number; limit: number; resets: string }>('/assistant/usage').then(value => { if (currentSession.current === submittedSession) setUsage(value); }).catch(() => {});
      if (currentSession.current === submittedSession) {
        setPendingMessage('');
        setChatLoading(false);
        setBusy(false);
      }
    }
  }
  function reviewStay(data: Omit<Booking, 'id' | 'canceled'>) {
    followConversationRef.current = true;
    const message = 'Review this booking before saving it.';
    setHistory(h => [
      ...h,
      { role: 'user', text: name(data.propertyId) },
      { role: 'assistant', text: message },
    ]);
    setProposal({ action: 'reservation', message, data: JSON.stringify({ data }) });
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
    usage,
    records,
    loading,
    setTab,
    error,
    property,
    setProperty,
    propertyEdit,
    setPropertyEdit,
    propertyFormOpen,
    setPropertyFormOpen,
    draft,
    setDraft,
    editing,
    bookingEditFromDetails,
    bookingForm,
    setBookingForm,
    selectedBookingId,
    bookingDetailsOrigin,
    addBooking,
    closeBookingForm,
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
    showBooking,
    active,
    today,
    overview,
    monthStart,
    days,
    name,
    ask,
    reviewStay,
    confirm,
  };
}

export type Workspace = ReturnType<typeof useWorkspace>;
