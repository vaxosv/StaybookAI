import type { Booking, Property, Proposal } from '../../types/models';
import styles from './ProposalDetails.module.css';
import { dollars } from '../../services/client';

function getProposalFields(
  proposal: Proposal,
  properties: Property[],
  bookings: Booking[],
): [string, string][] | null {
  try {
    const parsed: unknown = JSON.parse(proposal.data);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    const object = parsed as Record<string, unknown>;
    const data =
      object.data && typeof object.data === 'object' && !Array.isArray(object.data)
        ? (object.data as Record<string, unknown>)
        : object;
    const fields: [string, string][] = [];
    if (typeof object.id === 'string') {
      const booking = bookings.find((item) => item.id === object.id);
      const property = properties.find((item) => item.id === object.id);
      fields.push([
        'Existing record',
        booking
          ? `${booking.guest}, ${booking.checkIn} – ${booking.checkOut}`
          : (property?.name ?? 'Existing record'),
      ]);
    }
    const labels: Record<string, string> = {
      propertyId: 'Apartment',
      guest: 'Guest',
      contact: 'Contact',
      checkIn: 'Check-in',
      checkOut: 'Check-out',
      priceCents: 'Booking value',
      paymentStatus: 'Payment status',
      notes: 'Notes',
      name: 'Name',
      address: 'Address',
      description: 'Description',
      date: 'Date',
      amountCents: 'Amount',
      bookingId: 'Booking',
    };
    for (const [key, value] of Object.entries(data)) {
      if (key === 'id') continue;
      let display = value == null || value === '' ? 'Not provided' : String(value);
      if (key === 'propertyId' && typeof value === 'string') {
        const apartment = properties.find(item => item.id === value);
        display = apartment ? [apartment.name, apartment.address].filter(Boolean).join(', ') : 'Unavailable apartment';
      }
      if (key === 'bookingId' && typeof value === 'string') {
        const booking = bookings.find((item) => item.id === value);
        if (booking) display = `${booking.guest}, ${booking.checkIn} – ${booking.checkOut}`;
      }
      if ((key === 'priceCents' || key === 'amountCents') && typeof value === 'number')
        display = dollars(value);
      fields.push([labels[key] ?? key, display]);
    }
    if (proposal.action === 'property-archive' && typeof object.id === 'string') {
      const count = bookings.filter(
        (booking) => !booking.canceled && booking.propertyId === object.id,
      ).length;
      if (count > 0)
        fields.push([
          'Non-canceled bookings',
          `${count} ${count === 1 ? 'booking' : 'bookings'} will keep this apartment name`,
        ]);
    }
    return fields;
  } catch {
    return null;
  }
}

export function ProposalDetails({
  proposal,
  properties,
  bookings,
}: {
  proposal: Proposal;
  properties: Property[];
  bookings: Booking[];
}) {
  const fields = getProposalFields(proposal, properties, bookings);
  if (!fields) return <p>Details could not be displayed. Discard this proposal and ask again.</p>;
  return (
    <dl className={styles.proposalDetails}>
      {fields.map(([label, value], index) => (
        <div key={index}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
