import { BookOpen, ChartColumn, ReceiptText, Wallet } from 'lucide-react';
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
    { label: 'Booking value', amount: value, icon: BookOpen },
    { label: 'Payments received', amount: paid, icon: Wallet },
    { label: 'Expenses', amount: costs, icon: ReceiptText },
    { label: 'Cash received less expenses', amount: paid - costs, icon: ChartColumn },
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
        <p>See how your rentals are performing.</p>
      </div>
      <section className={`card ${styles.period}`} aria-labelledby="report-period-title">
        <div className={styles.sectionHeading}>
          <div><h3 id="report-period-title">Report period</h3><p>Choose the dates you want to review.</p></div>
        </div>
        <div className={styles.dateFields}>
          <label>From<input type="date" value={reportFrom} onChange={(event) => setReportFrom(event.target.value)} /></label>
          <label>To<input type="date" value={reportTo} onChange={(event) => setReportTo(event.target.value)} /></label>
        </div>
      </section>
      {reportFrom > reportTo ? (
        <p className="alert" role="alert">The end date must be after the start date.</p>
      ) : (
        <section aria-label="Report summary" className={styles.metrics}>
          {metrics.map(({ label, amount, icon: Icon }) => (
            <div className={styles.metric} key={label}>
              <span className={styles.metricIcon}><Icon size={19} /></span>
              <div><span>{label}</span><strong>{dollars(amount)}</strong><small>Selected period</small></div>
            </div>
          ))}
        </section>
      )}
      <section className={`card ${styles.totals}`}>
        <div className={styles.sectionHeading}><div><h3>All-time overview</h3><p>A snapshot of your rentals and payments.</p></div></div>
        <dl>
          {totals.map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{amount}</dd></div>)}
        </dl>
      </section>
    </div>
  );
}
