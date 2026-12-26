import type { Workspace } from '../../hooks/use-workspace';
import styles from './ReportsView.module.css';
import { dollars } from '../../services/client';

export function ReportsView({ workspace }: { workspace: Workspace }) {
  const { reportFrom, setReportFrom, reportTo, setReportTo, active, records } = workspace;
  const within = (date: string) => date >= reportFrom && date <= reportTo;
  const value = active.filter((booking) => within(booking.checkIn)).reduce((sum, booking) => sum + booking.priceCents, 0);
  const paid = records.payments.filter((payment) => within(payment.date)).reduce((sum, payment) => sum + payment.amountCents, 0);
  const costs = records.expenses.filter((expense) => within(expense.date)).reduce((sum, expense) => sum + expense.amountCents, 0);
  const metrics = [
    { label: 'Booking value', amount: value },
    { label: 'Payments received', amount: paid },
    { label: 'Expenses', amount: costs },
    { label: 'Cash received less expenses', amount: paid - costs },
  ];
  const totals = [
    ['Apartments', records.properties.length],
    ['Bookings', active.length],
    ['Booking value', dollars(active.reduce((sum, booking) => sum + booking.priceCents, 0))],
    ['Payments received', dollars(records.payments.reduce((sum, payment) => sum + payment.amountCents, 0))],
  ];
  return (
    <div className={styles.page}>
      <div className={styles.heading}>
        <h2>Reports</h2>
      </div>
      <section className={`card ${styles.period}`} aria-labelledby="report-period-title">
        <h3 id="report-period-title">Report period</h3>
        <div className={styles.dateFields}>
          <label>From<input type="date" value={reportFrom} onChange={(event) => setReportFrom(event.target.value)} /></label>
          <label>To<input type="date" value={reportTo} onChange={(event) => setReportTo(event.target.value)} /></label>
        </div>
      </section>
      {reportFrom > reportTo ? (
        <p className="alert" role="alert">The end date must be after the start date.</p>
      ) : (
        <section className={styles.metricsBlock} aria-label="Report summary">
          <h3>Selected period</h3>
          <div className={`card ${styles.metrics}`}>
            {metrics.map(({ label, amount }) => (
              <div className={styles.metric} key={label}>
                <span>{label}</span>
                <strong>{dollars(amount)}</strong>
              </div>
            ))}
          </div>
        </section>
      )}
      <section className={`card ${styles.totals}`} aria-labelledby="all-time-title">
        <h3 id="all-time-title">All-time overview</h3>
        <dl>
          {totals.map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{amount}</dd></div>)}
        </dl>
      </section>
    </div>
  );
}
