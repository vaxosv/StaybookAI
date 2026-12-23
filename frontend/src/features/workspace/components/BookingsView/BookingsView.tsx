import { useEffect, useRef, useState } from 'react';
import type { Workspace } from '../../hooks/use-workspace';
import type { Booking } from '../../types/models';
import styles from './BookingsView.module.css';
import { request, dollars } from '../../services/client';
import { BookOpen, CircleAlert, Plus, Search } from 'lucide-react';

function displayDate(value: string) {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function BookingsView({ workspace }: { workspace: Workspace }) {
  const [bookingToCancel, setBookingToCancel] = useState<Booking | null>(null);
  const cancelDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (bookingToCancel && cancelDialog.current && !cancelDialog.current.open) cancelDialog.current.showModal();
  }, [bookingToCancel]);
  const {
    editing,
    bookingEditFromDetails,
    submitBooking,
    draft,
    setDraft,
    records,
    busy,
    bookingForm,
    setBookingForm,
    addBooking,
    closeBookingForm,
    active,
    name,
    payment,
    setPayment,
    run,
    search,
    setSearch,
    edit,
    selectedBookingId,
    bookingDetailsOrigin,
    showBooking,
    setTab,
  } = workspace;
  const filteredBookings = records.bookings.filter((b) =>
    (b.guest + ' ' + name(b.propertyId)).toLowerCase().includes(search.toLowerCase()),
  );
  const selectedBooking = records.bookings.find((booking) => booking.id === selectedBookingId);
  if (bookingForm === 'details' && selectedBooking)
    return (
      <section className="card">
        <button className={styles.backButton} onClick={() => {
          if (bookingDetailsOrigin === 'calendar') setTab('calendar');
          else setBookingForm(null);
        }}>
          ← Back to {bookingDetailsOrigin === 'calendar' ? 'calendar' : 'bookings'}
        </button>
        <div className={styles.detailHeading}>
          <div>
            <span className={styles.detailEyebrow}>Booking details</span>
            <h2>{selectedBooking.guest}</h2>
            <p>{name(selectedBooking.propertyId)}</p>
          </div>
          {!selectedBooking.canceled && <button className="primary" onClick={() => edit(selectedBooking)}>Edit booking</button>}
        </div>
        <dl className={styles.detailGrid}>
          <div><dt>Check-in</dt><dd>{selectedBooking.checkIn}</dd></div>
          <div><dt>Check-out</dt><dd>{selectedBooking.checkOut}</dd></div>
          <div><dt>Price</dt><dd>{dollars(selectedBooking.priceCents)}</dd></div>
          <div><dt>Payment status</dt><dd>{selectedBooking.paymentStatus === 'partial' ? 'Partially paid' : selectedBooking.paymentStatus === 'paid' ? 'Paid' : 'Unpaid'}</dd></div>
          {Boolean(selectedBooking.canceled) && <div><dt>Booking status</dt><dd>Canceled</dd></div>}
          <div><dt>Contact</dt><dd>{selectedBooking.contact || 'Not provided'}</dd></div>
          <div><dt>Notes</dt><dd>{selectedBooking.notes || 'No notes'}</dd></div>
        </dl>
      </section>
    );
  if (bookingForm === 'booking')
    return (
      <section className="card">
        <button type="button" className={styles.backButton} disabled={busy} onClick={() => {
          if (editing && bookingEditFromDetails) setBookingForm('details');
          else closeBookingForm();
        }}>
          ← Back to {editing && bookingEditFromDetails ? 'booking details' : 'bookings'}
        </button>
        <h2>{editing ? 'Edit booking' : 'Add a booking'}</h2>
        <form onSubmit={submitBooking} className="form-grid">
          <label>
            Apartment
            <select
              autoFocus
              required
              value={draft.propertyId}
              onChange={(e) => setDraft({ ...draft, propertyId: e.target.value })}
            >
              <option value="">Select apartment</option>
              {records.properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Guest name
            <input
              required
              value={draft.guest}
              onChange={(e) => setDraft({ ...draft, guest: e.target.value })}
            />
          </label>
          <label>
            Check-in
            <input
              required
              type="date"
              value={draft.checkIn}
              onChange={(e) => setDraft({ ...draft, checkIn: e.target.value })}
            />
          </label>
          <label>
            Check-out
            <input
              required
              type="date"
              value={draft.checkOut}
              onChange={(e) => setDraft({ ...draft, checkOut: e.target.value })}
            />
          </label>
          <label>
            Price (USD)
            <input
              required
              type="number"
              min="0"
              step="0.01"
              value={draft.price}
              onChange={(e) => setDraft({ ...draft, price: e.target.value })}
            />
          </label>
          <label>
            Payment status
            <select
              value={draft.paymentStatus}
              onChange={(e) => setDraft({ ...draft, paymentStatus: e.target.value })}
            >
              <option value="unpaid">Unpaid</option>
              <option value="partial">Partially paid</option>
              <option value="paid">Paid</option>
            </select>
          </label>
          <label>
            Contact
            <input
              value={draft.contact}
              onChange={(e) => setDraft({ ...draft, contact: e.target.value })}
            />
          </label>
          <label>
            Notes
            <input value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
          </label>
          <div className={`actions ${styles.formActions}`}>
            <button className="primary" disabled={busy}>
              {editing ? 'Save changes' : 'Add booking'}
            </button>
            <button type="button" disabled={busy} onClick={closeBookingForm}>
              Cancel
            </button>
          </div>
        </form>
      </section>
    );
  if (bookingForm === 'payment')
    return (
      <section className="card">
        <h2>Record payment</h2>
        <form
          className="form-grid"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await request('/payment', {
                bookingId: payment.bookingId,
                date: payment.date,
                amountCents: Math.round(Number(payment.amount) * 100),
              });
              closeBookingForm();
            });
          }}
        >
          <label>
            Booking
            <select
              autoFocus
              required
              value={payment.bookingId}
              onChange={(e) => setPayment({ ...payment, bookingId: e.target.value })}
            >
              <option value="">Select booking</option>
              {active.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.guest} · {name(b.propertyId)} · {b.checkIn}
                </option>
              ))}
            </select>
          </label>
          <label>
            Date
            <input
              required
              type="date"
              value={payment.date}
              onChange={(e) => setPayment({ ...payment, date: e.target.value })}
            />
          </label>
          <label>
            Amount (USD)
            <input
              required
              type="number"
              min="0.01"
              step="0.01"
              value={payment.amount}
              onChange={(e) => setPayment({ ...payment, amount: e.target.value })}
            />
          </label>
          <div className={`actions ${styles.formActions}`}>
            <button className="primary" disabled={busy}>
              Record payment
            </button>
            <button type="button" disabled={busy} onClick={closeBookingForm}>
              Cancel
            </button>
          </div>
        </form>
      </section>
    );
  return (
    <section className={styles.page}>
      <div className={styles.pageHeading}>
        <div><h2>Bookings</h2></div>
        <div className={`actions ${styles.recordActions}`}>
          <button className="primary new-stay" onClick={addBooking}>
            <Plus size={16} />
            Add booking
          </button>
          <button onClick={() => setBookingForm('payment')}>Record payment</button>
        </div>
      </div>
      <div className={styles.listHeader}>
        <div className={styles.searchWrap}>
          <Search size={18} aria-hidden="true" />
          <input
            className={styles.bookingSearch}
            type="search"
            aria-label="Search guest or apartment"
            placeholder="Search guest or apartment"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>
      <div className={styles.bookingList}>
        {filteredBookings.length > 0 && <div className={styles.columnHeadings} aria-hidden="true"><span>Guest</span><span>Check-in</span><span>Check-out</span><span>Price</span><span>Actions</span></div>}
        {filteredBookings.map((b) => (
            <article className={styles.bookingCard} key={b.id}>
              <div className={styles.bookingTop}>
                <div className={styles.guestInfo}>
                  <div><h3>{b.guest}</h3><p>{name(b.propertyId)} · {b.canceled ? 'Canceled' : b.paymentStatus === 'partial' ? 'Partially paid' : b.paymentStatus === 'paid' ? 'Paid' : 'Unpaid'}</p></div>
                </div>
              </div>
              <div className={styles.stayDetails}>
                <div><span>Check-in</span><strong>{displayDate(b.checkIn)}</strong></div>
                <div><span>Check-out</span><strong>{displayDate(b.checkOut)}</strong></div>
                <div><span>Price</span><strong>{dollars(b.priceCents)}</strong></div>
              </div>
              <div className={styles.bookingActions}>
                  <button className={`primary ${styles.viewButton}`} onClick={() => showBooking(b, 'bookings')}>View details</button>
                  {!b.canceled && <>
                  <button className={styles.secondaryAction} onClick={() => edit(b)}>Edit</button>
                  <button
                    className={styles.cancelAction}
                    onClick={() => setBookingToCancel(b)}
                  >
                    Cancel
                  </button>
                  </>}
              </div>
            </article>
          ))}
        {!records.bookings.length && <div className={styles.emptyState}><span className={styles.guestIcon}><BookOpen size={21} /></span><strong>No bookings yet</strong><p>Your guest stays will appear here.</p><button onClick={addBooking}><Plus size={16} /> Add your first booking</button></div>}
        {records.bookings.length > 0 && filteredBookings.length === 0 && (
          <div className={styles.emptyState}><span className={styles.guestIcon}><Search size={21} /></span><strong>No bookings found</strong><p>Try another guest or apartment name.</p></div>
        )}
      </div>
      <dialog ref={cancelDialog} className={styles.confirmDialog} aria-labelledby="cancel-booking-title" aria-describedby="cancel-booking-description" onClose={() => setBookingToCancel(null)}>
        {bookingToCancel && <>
          <span className={styles.confirmIcon}><CircleAlert size={22} /></span>
          <h2 id="cancel-booking-title">Cancel this booking?</h2>
          <p id="cancel-booking-description">Cancel the stay for <strong>{bookingToCancel.guest}</strong> at {name(bookingToCancel.propertyId)} from {bookingToCancel.checkIn} to {bookingToCancel.checkOut}?</p>
          <div className={styles.confirmActions}>
            <button type="button" autoFocus onClick={() => cancelDialog.current?.close()}>Keep booking</button>
            <button type="button" className={`primary ${styles.confirmCancel}`} onClick={() => {
              const id = bookingToCancel.id;
              cancelDialog.current?.close();
              void run(() => request('/cancel', { id }));
            }}>Cancel booking</button>
          </div>
        </>}
      </dialog>
    </section>
  );
}
