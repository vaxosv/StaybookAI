import type { Workspace } from '../../hooks/use-workspace';

export function CalendarView({ workspace }: { workspace: Workspace }) {
  const { today, overview, setTab, edit, name, month, setMonth, monthStart, days, active } = workspace;
  return (
    <>
      {' '}
      <section className="card overview" aria-label="Daily overview">
        <div className="row">
          <div>
            <h2>Today’s overview</h2>
            <p>{today} · Dates use your device’s local time.</p>
          </div>
          <button onClick={() => setTab('bookings')}>View bookings</button>
        </div>
        <div className="overview-grid">
          {(
            [
              ['Arrivals today', overview.arrivals],
              ['Departures today', overview.departures],
              ['Upcoming: not marked paid', overview.unpaid],
              ['Upcoming: missing contact', overview.missingContact],
            ] as const
          ).map(([label, bookings]) => (
            <div className="overview-group" key={label}>
              <strong>
                {label} <span>{bookings.length}</span>
              </strong>
              {bookings.length ? (
                bookings.map((booking) => (
                  <button className="overview-booking" key={booking.id} onClick={() => edit(booking)}>
                    {booking.guest} · {name(booking.propertyId)}
                    <small>
                      {booking.checkIn} – {booking.checkOut}
                    </small>
                  </button>
                ))
              ) : (
                <small>None</small>
              )}
            </div>
          ))}
        </div>
        <p className="overview-note">
          Upcoming means arrivals from today through {overview.through}, inclusive. Payment status is set
          separately from payment records.
        </p>
      </section>
      <section className="card">
        <div className="row">
          <div>
            <h2>Calendar</h2>
            <p>See your reservations at a glance.</p>
          </div>
          <input
            aria-label="Month"
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
        </div>
        <div className="calendar">
          <div className="weekdays">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <div className="days">
            {Array.from({ length: monthStart.getDay() }, (_, i) => (
              <div key={'blank' + i} />
            ))}
            {Array.from({ length: days }, (_, i) => {
              const day = month + '-' + String(i + 1).padStart(2, '0');
              const stays = active.filter((b) => b.checkIn <= day && b.checkOut > day);
              return (
                <div className="day" key={day}>
                  <strong>{i + 1}</strong>
                  {stays.map((b) => (
                    <span key={b.id} title={name(b.propertyId) + ' · ' + b.guest}>
                      {name(b.propertyId)}
                    </span>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
