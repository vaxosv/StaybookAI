import type { Workspace } from '../../hooks/use-workspace';
import styles from './BookingsView.module.css';

export function BookingForm({ workspace }: { workspace: Workspace }) {
  const {
    editing,
    bookingEditFromDetails,
    setBookingForm,
    closeBookingForm,
    busy,
    submitBooking,
    draft,
    setDraft,
    records,
  } = workspace;
  const editingBooking = records.bookings.find((booking) => booking.id === editing);
  const currentArchived = editingBooking
    ? records.archivedProperties.find((property) => property.id === editingBooking.propertyId)
    : undefined;
  return (
    <section className="card">
      <button
        type="button"
        className={styles.backButton}
        disabled={busy}
        onClick={() => {
          if (editing && bookingEditFromDetails) setBookingForm('details');
          else closeBookingForm();
        }}
      >
        ← Back to {editing && bookingEditFromDetails ? 'booking details' : 'bookings'}
      </button>
      <h2>{editing ? 'Edit booking' : 'Add a booking'}</h2>
      <form onSubmit={submitBooking} className="form-grid">
        <label>
          Apartment
          <select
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
            {currentArchived && (
              <option value={currentArchived.id}>{currentArchived.name} (removed)</option>
            )}
          </select>
        </label>
        <label>
          Guest name
          <input
            autoFocus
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
            {editing ? 'Save booking' : 'Add booking'}
          </button>
          <button type="button" disabled={busy} onClick={closeBookingForm}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
