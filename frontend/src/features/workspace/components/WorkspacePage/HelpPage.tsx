import { Link } from 'react-router';
import { paths } from '../../../../app/paths';
import styles from './WorkspacePage.module.css';

const topics = [
  [
    'Apartments',
    paths.apartments,
    'Add an apartment before creating its first booking. The address helps distinguish similar names. Use notes for details such as parking and check-in instructions.',
  ],
  [
    'Calendar',
    paths.calendar,
    'Today follows your device’s local date. Upcoming stays include arrivals today and over the next seven days. A stay occupies each night from check-in up to, but excluding, checkout. Select a stay to edit it.',
  ],
  [
    'Bookings and payments',
    paths.bookings,
    'A booking’s payment status and the money received are tracked separately. Marking a stay paid does not record cash. Use Record payment for each amount received and update the booking status separately.',
  ],
  [
    'Expenses',
    paths.expenses,
    'Record costs on the date you paid them. Choose an apartment for a property cost or leave it unassigned for a shared expense.',
  ],
  [
    'Reports',
    paths.reports,
    'Booking value counts the full stay on its check-in date and excludes canceled bookings. Payments and expenses use their recorded dates. Payments on canceled stays still count. Cash received minus expenses shows cash flow, not profit.',
  ],
  [
    'AI assistant',
    paths.calendar,
    'Ask about availability, draft a guest message or prepare a booking. The AI provider receives your question, recent chat and workspace records. Check answers and figures before using them. Review and confirm changes before saving. Guest messages are drafts you send yourself. Free accounts get 10 assistant requests a day; active subscribers get 1,000. When available, checkout on the Subscription page activates the subscriber plan after payment. Unsubscribe returns you to the free plan. Daily usage includes failed requests and resets at midnight UTC.',
  ],
] as const;

export function HelpPage() {
  return (
    <section className={`${styles.helpPage} card`}>
      <h2>Staybook help</h2>
      {topics.map(([title, path, body]) => (
        <details key={title}>
          <summary>{title}</summary>
          <p>{body}</p>
          <Link to={path}>Open {path === paths.calendar ? 'calendar' : path.slice(1)} →</Link>
        </details>
      ))}
    </section>
  );
}
