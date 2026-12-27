export type Property = { id: string; name: string; address: string; notes: string };
export type PropertyDraft = {
  operation: 'create' | 'edit' | 'archive';
  existingPropertyId: string | null;
  name: string;
  address: string;
  notes: string;
};
export type Booking = {
  id: string;
  propertyId: string;
  guest: string;
  contact: string;
  checkIn: string;
  checkOut: string;
  priceCents: number;
  paymentStatus: 'unpaid' | 'partial' | 'paid';
  notes: string;
  canceled: number;
};
export type Expense = {
  id: string;
  propertyId: string | null;
  description: string;
  date: string;
  amountCents: number;
};
export type Payment = { id: string; bookingId: string; date: string; amountCents: number };
export type Records = {
  properties: Property[];
  archivedProperties: Property[];
  bookings: Booking[];
  expenses: Expense[];
  payments: Payment[];
};
export type ChatBooking = Omit<Booking, 'id' | 'canceled' | 'priceCents'> & {
  existingBookingId?: string | null;
  checkoutTime?: string;
  priceCents: number | null;
};
export type BookingChoice = { label: string; value: string };
export type Proposal = {
  bookingDraft?: ChatBooking;
  propertyDraft?: PropertyDraft;
  choices?: {
    field: 'propertyId';
    options: BookingChoice[];
  } | null;
  message: string;
  action:
    | 'none'
    | 'property'
    | 'property-edit'
    | 'property-archive'
    | 'reservation'
    | 'cancel'
    | 'expense'
    | 'expense-edit'
    | 'payment'
    | 'abandon';
  data: string;
};
