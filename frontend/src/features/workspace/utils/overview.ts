export type OverviewBooking = {
  id: string;
  propertyId: string;
  guest: string;
  contact: string;
  checkIn: string;
  checkOut: string;
  paymentStatus: 'unpaid' | 'partial' | 'paid';
  canceled: number;
};

export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function getOverview<T extends OverviewBooking>(bookings: T[], today: string) {
  const end = new Date(`${today}T12:00:00`);
  end.setDate(end.getDate() + 7);
  const through = localDate(end);
  const active = bookings.filter((b) => !b.canceled);
  const upcoming = active
    .filter((b) => b.checkIn >= today && b.checkIn <= through)
    .sort((a, b) => a.checkIn.localeCompare(b.checkIn));
  return {
    arrivals: active.filter((b) => b.checkIn === today),
    departures: active.filter((b) => b.checkOut === today),
    unpaid: upcoming.filter((b) => b.paymentStatus !== 'paid'),
    missingContact: upcoming.filter((b) => !b.contact.trim()),
    through,
  };
}
