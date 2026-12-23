import { useState } from 'react';
import type { Workspace } from '../../hooks/use-workspace';
import styles from './AssistantPanel.module.css';
import type { ChatBooking } from '../../types/models';
import { dollars } from '../../services/client';

function normalize(name: string) {
  return name.trim().toLowerCase().replaceAll('’', "'");
}

export function BookingPicker({ draft, workspace }: { draft: ChatBooking; workspace: Workspace }) {
  const {
    records: { properties, bookings },
    setProposal,
    busy,
    reviewStay,
  } = workspace;
  const [choice, setChoice] = useState('');
  const [hint, setHint] = useState('');
  const [propertyId, setPropertyId] = useState(draft.propertyId);
  const [guest, setGuest] = useState(draft.guest);
  const [checkIn, setCheckIn] = useState(draft.checkIn);
  const [checkOut, setCheckOut] = useState(draft.checkOut);
  const [price, setPrice] = useState(draft.priceCents === null ? '' : String(draft.priceCents / 100));
  const selected = properties.find((p) => p.id === propertyId);
  const datesValid = checkIn && checkOut && checkOut > checkIn;
  const available = properties.filter(
    (p) =>
      !checkIn ||
      !bookings.some(
        (b) =>
          !b.canceled &&
          b.propertyId === p.id &&
          b.checkOut > checkIn &&
          (datesValid ? b.checkIn < checkOut : b.checkIn <= checkIn),
      ),
  );
  const conflict = selected && !available.includes(selected);
  const complete =
    !conflict &&
    guest.trim() &&
    datesValid &&
    price !== '' &&
    Number(price) >= 0 &&
    Number(price) <= 100000000;

  function review(id: string) {
    if (!complete || !available.some((p) => p.id === id)) return;
    const data = {
      ...draft,
      propertyId: id,
      guest: guest.trim(),
      checkIn,
      checkOut,
      priceCents: Math.round(Number(price) * 100),
    };
    reviewStay(data);
  }

  function choose(id: string) {
    setHint('');
    setPropertyId(id);
    if (complete) review(id);
  }

  function typedChoice() {
    const name = normalize(choice);
    const matches = available.filter((p) => normalize(p.name) === name);
    const ordinal = ['first', 'second', 'third', 'fourth', 'fifth'].indexOf(
      name.replace(/^the /, '').replace(/ one$/, ''),
    );
    const index = /^\d+$/.test(name) ? Number(name) - 1 : ordinal;
    const match = matches.length === 1 ? matches[0] : matches.length ? undefined : available[index];
    if (match) choose(match.id);
    else setHint('Choose an apartment from the list above.');
  }

  return (
    <form
      className={styles.bookingPicker}
      onSubmit={(e) => {
        e.preventDefault();
        if (selected) review(selected.id);
        else typedChoice();
      }}
    >
      <strong>
        {guest || 'New stay'}
        {price !== '' && ' · ' + dollars(Math.round(Number(price) * 100)) + ' · ' + draft.paymentStatus}
      </strong>
      {!selected ? (
        <>
          <div className={styles.availabilitySummary} role="status">
            {checkIn ? (
              <>
                {available.length ? 'Available' : 'No apartments available'}
                {datesValid ? ` from ${checkIn} to ${checkOut}` : ` for the night of ${checkIn}`}
              </>
            ) : (
              'Choose a check-in date to check availability.'
            )}
          </div>
          {(!checkIn || !available.length) && (
            <label>
              Check-in
              <input type="date" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} />
            </label>
          )}
          <div className={styles.apartmentChoices} role="group" aria-label="Choose an apartment">
            {available.map((p, index) => (
              <button type="button" key={p.id} disabled={busy} onClick={() => choose(p.id)}>
                <span>
                  {index + 1}. {p.name}
                </span>
                {p.address && <small>{p.address}</small>}
              </button>
            ))}
          </div>
          {available.length > 0 && (
            <div className={styles.choiceInput}>
              <input
                autoFocus
                aria-label="Apartment name or number"
                placeholder="Name or number"
                value={choice}
                onChange={(e) => setChoice(e.target.value)}
              />
              <button disabled={busy || !choice.trim()}>Select</button>
            </div>
          )}
          {hint && <p role="alert">{hint}</p>}
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={() => {
              setPropertyId('');
              setChoice('');
            }}
          >
            {selected.name} · Change
          </button>
          {!draft.guest && (
            <label>
              Guest
              <input autoFocus required maxLength={500} value={guest} onChange={(e) => setGuest(e.target.value)} />
            </label>
          )}
          <label>
            Check-in
            <input type="date" required value={checkIn} onChange={(e) => setCheckIn(e.target.value)} />
          </label>
          <label>
            Check-out
            <input type="date" required value={checkOut} onChange={(e) => setCheckOut(e.target.value)} />
          </label>
          {conflict && (
            <p role="alert">This apartment is booked during your stay. Change the apartment or dates.</p>
          )}
          {checkIn && checkOut && !datesValid && <p>Checkout must be after check-in.</p>}
          {draft.priceCents === null && (
            <label>
              Total price (USD)
              <input
                autoFocus={Boolean(draft.guest)}
                type="number"
                min="0"
                max="100000000"
                step="0.01"
                required
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </label>
          )}
          <button className="primary" disabled={busy || !complete}>
            Review booking
          </button>
        </>
      )}
      <button type="button" onClick={() => setProposal(null)}>
        Discard draft
      </button>
    </form>
  );
}
