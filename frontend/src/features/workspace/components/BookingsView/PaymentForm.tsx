import type { Workspace } from '../../hooks/use-workspace';
import { request } from '../../services/client';
import styles from './BookingsView.module.css';

export function PaymentForm({ workspace }: { workspace: Workspace }) {
  const { run, payment, setPayment, closeBookingForm, active, name, busy } = workspace;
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
            autoFocus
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
}
