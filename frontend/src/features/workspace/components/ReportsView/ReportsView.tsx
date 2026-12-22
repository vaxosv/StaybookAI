import type { Workspace } from '../../hooks/use-workspace';
import styles from './ReportsView.module.css';
import { dollars } from '../../services/client';

export function ReportsView({ workspace }: { workspace: Workspace }) {
  const { reportFrom, setReportFrom, reportTo, setReportTo, active, records } = workspace;
  return (
    <>
      <section className="card">
        <h2>Reports</h2>
        <div className="form-grid">
          <label>
            From
            <input type="date" value={reportFrom} onChange={(e) => setReportFrom(e.target.value)} />
          </label>
          <label>
            To
            <input type="date" value={reportTo} onChange={(e) => setReportTo(e.target.value)} />
          </label>
        </div>
        {reportFrom > reportTo ? (
          <p role="alert">The end date must be after the start date.</p>
        ) : (
          <div className="list">
            {(() => {
              const within = (d: string) => d >= reportFrom && d <= reportTo;
              const value = active.filter((b) => within(b.checkIn)).reduce((n, b) => n + b.priceCents, 0);
              const paid = records.payments
                .filter((p) => within(p.date))
                .reduce((n, p) => n + p.amountCents, 0);
              const costs = records.expenses
                .filter((x) => within(x.date))
                .reduce((n, x) => n + x.amountCents, 0);
              return [
                ['Booking value', value],
                ['Payments received', paid],
                ['Expenses', costs],
                ['Cash received less expenses', paid - costs],
              ].map(([label, amount]) => (
                <div className="item" key={String(label)}>
                  <strong>{label}</strong>
                  <strong>{dollars(Number(amount))}</strong>
                </div>
              ));
            })()}
          </div>
        )}
      </section>
      <section className={`card ${styles.totals}`}>
        <h2>All time</h2>
        <dl>
          {[
            ['Apartments', records.properties.length],
            ['Bookings', active.length],
            ['Booking value', dollars(active.reduce((sum, b) => sum + b.priceCents, 0))],
            ['Received', dollars(records.payments.reduce((sum, p) => sum + p.amountCents, 0))],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
