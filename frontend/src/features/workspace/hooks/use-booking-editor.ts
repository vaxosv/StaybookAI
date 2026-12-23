import { useState } from 'react';
import type { paths } from '../../../app/paths';
import { request } from '../services/client';
import type { Booking } from '../types/models';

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
type Dependencies = {
  run: (action: () => Promise<unknown>) => Promise<void>;
  setError: (error: string) => void;
  setTab: (tab: keyof typeof paths) => void;
};

/** Owns booking and payment form state and the path back from booking details. */
export function useBookingEditor({ run, setError, setTab }: Dependencies) {
  const [bookingForm, setBookingForm] = useState<'booking' | 'payment' | 'details' | null>(null);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [bookingDetailsOrigin, setBookingDetailsOrigin] = useState<'calendar' | 'bookings'>('calendar');
  const [draft, setDraft] = useState(blankBooking);
  const [editing, setEditing] = useState<string | null>(null);
  const [bookingEditFromDetails, setBookingEditFromDetails] = useState(false);
  const [payment, setPayment] = useState({ bookingId: '', date: '', amount: '' });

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
  function submitBooking(event: React.FormEvent) {
    event.preventDefault();
    void run(async () => {
      const { price, ...rest } = draft;
      await request('/reservation', {
        ...(editing ? { id: editing } : {}),
        data: { ...rest, priceCents: Math.round(Number(price) * 100) },
      });
      closeBookingForm();
    });
  }
  function edit(booking: Booking) {
    setBookingEditFromDetails(bookingForm === 'details');
    setDraft({
      propertyId: booking.propertyId,
      guest: booking.guest,
      contact: booking.contact,
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      price: String(booking.priceCents / 100),
      paymentStatus: booking.paymentStatus,
      notes: booking.notes,
    });
    setEditing(booking.id);
    setBookingForm('booking');
    setTab('bookings');
  }
  function showBooking(booking: Booking, origin: 'calendar' | 'bookings' = 'calendar') {
    setSelectedBookingId(booking.id);
    setBookingDetailsOrigin(origin);
    setBookingForm('details');
    setTab('bookings');
  }
  return {
    bookingForm,
    setBookingForm,
    selectedBookingId,
    bookingDetailsOrigin,
    draft,
    setDraft,
    editing,
    bookingEditFromDetails,
    payment,
    setPayment,
    closeBookingForm,
    addBooking,
    submitBooking,
    edit,
    showBooking,
  };
}
