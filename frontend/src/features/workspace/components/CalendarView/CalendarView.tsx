import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import type { Workspace } from '../../hooks/use-workspace';
import styles from './CalendarView.module.css';

export function CalendarView({ workspace }: { workspace: Workspace }) {
  const { today, overview, setTab, showBooking, name, month, setMonth, monthStart, days, active, filter, setFilter } = workspace;
  const groups = [
    ['Arrival', overview.arrivals],
    ['Departure', overview.departures],
    ['Not paid', overview.unpaid],
    ['Missing contact', overview.missingContact],
  ] as const;
  const rows = [...new Set(groups.flatMap(([, stays]) => stays))].filter(
    (b) => filter === null || groups[filter][1].includes(b),
  );
  const move = (step: number) => {
    const d = new Date(monthStart.getFullYear(), monthStart.getMonth() + step, 1);
    setMonth(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'));
  };
  return (
    <div className={styles.calendarLayout}>
      <section className={styles.overview} aria-label="Daily overview">
        <div className="row">
          <h2>
            Overview{' '}
            <time dateTime={today}>
              {new Date(today + 'T12:00:00').toLocaleDateString('en-US', {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
              })}
            </time>
          </h2>
          <button
            className="primary new-stay"
            onClick={() => {
              workspace.addBooking();
              setTab('bookings');
            }}
          >
            <Plus size={16} />
            Add booking
          </button>
        </div>
        <div className={`card ${styles.overviewCard}`}>
          <div className={styles.summaryGroups}>
            {['Today', `Through ${new Date(overview.through + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`].map((period, groupIndex) => (
              <div className={styles.summaryGroup} key={period}>
                <h3>{period}</h3>
                <div className={styles.overviewGrid}>
                  {groups.slice(groupIndex * 2, groupIndex * 2 + 2).map(([label, stays], itemIndex) => {
                    const index = groupIndex * 2 + itemIndex;
                    return <button key={label} aria-pressed={filter === index} onClick={() => setFilter(filter === index ? null : index)}>
                      <span>{index < 2 ? label + 's' : label}</span><strong>{stays.length}</strong>
                    </button>;
                  })}
                </div>
              </div>
            ))}
          </div>
          {rows.length > 0 && (
            <div className={styles.stayList}>
              <h3>{filter === null ? 'Bookings to review' : `${groups[filter][0]} bookings`}</h3>
              {rows.map((b) => (
                <button key={b.id} className={styles.stayLine} onClick={() => showBooking(b)}>
                  <span className={styles.stayIdentity}>
                    <strong>{b.guest}</strong>
                    <span className={styles.stayMeta}>
                      <span>{name(b.propertyId)}</span>
                      <span>{b.checkIn} – {b.checkOut}</span>
                    </span>
                  </span>
                  <span className={styles.stayReasons}>
                    {groups
                      .filter(([, stays]) => stays.includes(b))
                      .map(([label]) => (
                        <span key={label} className={styles.stayReason}>{label}</span>
                      ))}
                  </span>
                </button>
              ))}
            </div>
          )}
          {rows.length === 0 && <p className={styles.overviewEmpty}>{filter === null ? 'Nothing to review right now.' : 'No bookings in this category.'}</p>}
        </div>
      </section>
      <section className={`card ${styles.monthCard}`}>
        <div className="row">
          <input
            aria-label="Month"
            type="month"
            value={month}
            onChange={(e) => {
              if (e.target.value) setMonth(e.target.value);
            }}
          />
          <div className={styles.monthActions}>
            <button aria-label="Previous month" onClick={() => move(-1)}>
              <ChevronLeft size={17} />
            </button>
            <button onClick={() => setMonth(today.slice(0, 7))}>Today</button>
            <button aria-label="Next month" onClick={() => move(1)}>
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
        <div>
          <div className={styles.weekdays}>
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <div className={styles.days}>
            {Array.from({ length: monthStart.getDay() }, (_, i) => (
              <div className={`${styles.day} ${styles.blank}`} key={'blank' + i} />
            ))}
            {Array.from({ length: days }, (_, i) => {
              const day = month + '-' + String(i + 1).padStart(2, '0');
              return (
                <div className={styles.day} key={day}>
                  <strong aria-current={day === today ? 'date' : undefined}>{i + 1}</strong>
                  {active
                    .filter((b) => b.checkIn <= day && b.checkOut > day)
                    .map((b) => (
                      <button
                        key={b.id}
                        onClick={() => showBooking(b)}
                        title={`${name(b.propertyId)}, ${b.guest}`}
                        aria-label={`${b.guest}, ${name(b.propertyId)}, ${day}`}
                      >
                        {name(b.propertyId)}
                      </button>
                    ))}
                </div>
              );
            })}
            {Array.from({ length: (7 - ((monthStart.getDay() + days) % 7)) % 7 }, (_, i) => (
              <div className={`${styles.day} ${styles.blank}`} key={'end' + i} />
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
