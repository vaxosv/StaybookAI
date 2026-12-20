import type { Workspace } from '../../hooks/use-workspace';
import { request, dollars } from '../../services/client';
import { blankBooking } from '../../hooks/use-workspace';

export function BookingsView({ workspace }: { workspace: Workspace }) {
  const {
    editing,
    submitBooking,
    draft,
    setDraft,
    records,
    busy,
    setEditing,
    active,
    name,
    payment,
    setPayment,
    run,
    search,
    setSearch,
    edit,
  } = workspace;
  return (
    <>
      <section className="card">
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
          <div className="row">
            <button className="primary" disabled={busy}>
              {editing ? 'Save changes' : 'Add booking'}
            </button>
            {editing && (
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setDraft(blankBooking);
                }}
              >
                Discard
              </button>
            )}
          </div>
        </form>
      </section>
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
              setPayment({ bookingId: '', date: '', amount: '' });
            });
          }}
        >
          <label>
            Booking
            <select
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
          <button className="primary" disabled={busy}>
            Record payment
          </button>
        </form>
      </section>
      <section className="card">
        <div className="row">
          <h2>Bookings</h2>
          <input
            placeholder="Search guest or apartment"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="list">
          {records.bookings
            .filter((b) =>
              (b.guest + ' ' + name(b.propertyId)).toLowerCase().includes(search.toLowerCase()),
            )
            .map((b) => (
              <div className="item" key={b.id}>
                <div>
                  <strong>{b.guest}</strong>
                  <p>
                    {name(b.propertyId)} · {b.checkIn} – {b.checkOut}
                  </p>
                  <span>
                    {dollars(b.priceCents)} · {b.canceled ? 'Canceled' : b.paymentStatus}
                  </span>
                </div>
                {!b.canceled && (
                  <div className="actions">
                    <button onClick={() => edit(b)}>Edit</button>
                    <button
                      onClick={() => {
                        if (window.confirm('Cancel this booking?'))
                          void run(() => request('/cancel', { id: b.id }));
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            ))}
          {!records.bookings.length && <p>No bookings yet.</p>}
        </div>
      </section>
    </>
  );
}
