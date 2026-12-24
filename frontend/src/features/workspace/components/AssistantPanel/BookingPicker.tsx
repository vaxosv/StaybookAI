import { useState } from 'react';
import type { Workspace } from '../../hooks/use-workspace';
import type { ChatBooking } from '../../types/models';
import { dollars } from '../../services/client';
import styles from './AssistantPanel.module.css';

function normalize(name: string) {
  return name.trim().toLowerCase().replaceAll('’', "'");
}

export function BookingPicker({ workspace }: { workspace: Workspace }) {
  const {
    records: { properties, bookings },
    bookingDraft: draft,
    updateBookingDraft,
    reviewStay,
    discardBooking,
    busy,
  } = workspace;
  const [choice, setChoice] = useState('');
  const [hint, setHint] = useState('');
  const [priceText, setPriceText] = useState(
    draft?.priceCents == null ? '' : String(draft.priceCents / 100),
  );

  if (!draft) return null;
  const current = draft;

  const selected = properties.find((p) => p.id === current.propertyId);
  const { checkIn, checkOut } = current;
  const datesValid = Boolean(checkIn && checkOut && checkOut > checkIn);
  const available = properties.filter(
    (p) =>
      !checkIn ||
      !bookings.some(
        (b) =>
          !b.canceled &&
          b.id !== current.existingBookingId &&
          b.propertyId === p.id &&
          b.checkOut > checkIn &&
          (datesValid ? b.checkIn < checkOut : b.checkIn <= checkIn),
      ),
  );
  const conflict = Boolean(selected && !available.includes(selected));
  const priceValid =
    current.priceCents !== null && current.priceCents >= 0 && current.priceCents <= 10000000000;

  function completeFor(id: string) {
    return (
      available.some((p) => p.id === id) &&
      current.guest.trim() !== '' &&
      datesValid &&
      priceValid
    );
  }

  const canReview = Boolean(selected && completeFor(selected.id));

  function review(id: string) {
    if (!completeFor(id)) return;
    reviewStay({ ...current, propertyId: id });
  }

  function choose(id: string) {
    setHint('');
    updateBookingDraft({ propertyId: id });
    if (completeFor(id)) reviewStay({ ...current, propertyId: id });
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
        {draft.guest || 'New stay'}
        {draft.priceCents !== null && ' · ' + dollars(draft.priceCents) + ' · ' + draft.paymentStatus}
      </strong>
      <label>
        Guest
        <input
          required
          maxLength={500}
          value={draft.guest}
          onChange={(e) => updateBookingDraft({ guest: e.target.value })}
        />
      </label>
      <label>
        Contact
        <input
          maxLength={500}
          value={draft.contact}
          onChange={(e) => updateBookingDraft({ contact: e.target.value })}
        />
      </label>
      <label>
        Check-in
        <input
          type="date"
          required
          value={checkIn}
          onChange={(e) => updateBookingDraft({ checkIn: e.target.value })}
        />
      </label>
      <label>
        Check-out
        <input
          type="date"
          required
          value={checkOut}
          onChange={(e) => updateBookingDraft({ checkOut: e.target.value })}
        />
      </label>
      <label>
        Payment status
        <select
          value={draft.paymentStatus}
          onChange={(e) =>
            updateBookingDraft({ paymentStatus: e.target.value as ChatBooking['paymentStatus'] })
          }
        >
          <option value="unpaid">unpaid</option>
          <option value="partial">partial</option>
          <option value="paid">paid</option>
        </select>
      </label>
      <label>
        Total price (USD)
        <input
          type="number"
          min="0"
          max="100000000"
          step="0.01"
          required
          value={priceText}
          onChange={(e) => {
            const value = e.target.value;
            setPriceText(value);
            const cents =
              value.trim() === '' || !Number.isFinite(Number(value))
                ? null
                : Math.round(Number(value) * 100);
            updateBookingDraft({ priceCents: cents });
          }}
        />
      </label>
      <label>
        Notes
        <textarea
          maxLength={500}
          value={draft.notes}
          onChange={(e) => updateBookingDraft({ notes: e.target.value })}
        />
      </label>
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
              updateBookingDraft({ propertyId: '' });
              setChoice('');
            }}
          >
            {selected.name} · Change
          </button>
          {conflict && (
            <p role="alert">This apartment is booked during your stay. Change the apartment or dates.</p>
          )}
          {checkIn && checkOut && !datesValid && <p>Checkout must be after check-in.</p>}
          <button className="primary" disabled={busy || !canReview}>
            Review booking
          </button>
        </>
      )}
      <button type="button" disabled={busy} onClick={discardBooking}>
        Abandon booking
      </button>
    </form>
  );
}
