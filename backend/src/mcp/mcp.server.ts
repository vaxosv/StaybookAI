import { HttpException } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { bookingInput, expenseInput, propertyInput } from '../booking/booking-input';
import { validate, type PostgresBookingStore } from '../booking/postgres-booking.store';
import { runIdempotent } from './idempotency';
import {
  apartmentsAddInput, apartmentsEditInput, apartmentsGetInput, apartmentsListInput,
  availabilityInput, bookingsCancelInput, bookingsCreateInput, bookingsEditInput, bookingsGetInput,
  bookingsListInput, bookingsSearchInput, expensesAddInput, expensesEditInput, expensesListInput,
  paymentsListInput, paymentsRecordInput, reportsSummaryInput,
} from './mcp-input';

type ToolResult = { isError?: boolean; content: { type: 'text'; text: string }[] };

async function respond(work: () => Promise<unknown>): Promise<ToolResult> {
  try {
    return { content: [{ type: 'text', text: JSON.stringify(await work()) }] };
  } catch (error) {
    if (error instanceof HttpException) return { isError: true, content: [{ type: 'text', text: String(error.message) }] };
    console.error('MCP tool failed.', error);
    return { isError: true, content: [{ type: 'text', text: 'Something went wrong.' }] };
  }
}

const read = { readOnlyHint: true };
const write = { readOnlyHint: false, destructiveHint: true };
const confirm = ' Describe the change and ask the user to confirm before calling this tool.';

/** Builds a tool server bound to one owner. The owner comes from the token, never from tool arguments. */
export function createOwnerServer(store: PostgresBookingStore, owner: string) {
  const server = new McpServer({ name: 'staybook', version: '1.0.0' });

  server.registerTool('apartments_list', { description: 'List active apartments.', inputSchema: apartmentsListInput, annotations: read },
    args => respond(async () => ({ apartments: await store.apartmentsList(owner, args.page, args.pageSize) })));
  server.registerTool('apartments_get', { description: 'Get one apartment.', inputSchema: apartmentsGetInput, annotations: read },
    args => respond(() => store.apartmentGet(owner, args.apartmentId)));
  server.registerTool('apartments_add', { description: 'Add an apartment.' + confirm, inputSchema: apartmentsAddInput, annotations: write },
    ({ idempotencyKey, ...args }) => respond(async () => {
      const data = validate(propertyInput, { name: args.name, address: args.address ?? '', notes: args.notes ?? '' });
      return runIdempotent(store, owner, 'apartments_add', idempotencyKey, data, client => store.property(owner, data, undefined, client));
    }));
  server.registerTool('apartments_edit', { description: 'Change fields of an apartment. Only the given fields change.' + confirm, inputSchema: apartmentsEditInput, annotations: write },
    ({ apartmentId, ...patch }) => respond(() => store.editApartment(owner, apartmentId, patch)));

  server.registerTool('bookings_list', { description: 'List bookings overlapping a date range. Canceled bookings are hidden unless includeCanceled is true.', inputSchema: bookingsListInput, annotations: read },
    args => respond(async () => ({ bookings: await store.bookingsFind(owner, args, args.page, args.pageSize) })));
  server.registerTool('bookings_search', { description: 'Search bookings by guest name, contact, or apartment name.', inputSchema: bookingsSearchInput, annotations: read },
    args => respond(async () => ({ bookings: await store.bookingsFind(owner, { query: args.query, includeCanceled: args.includeCanceled }, args.page, args.pageSize) })));
  server.registerTool('bookings_get', { description: 'Get one booking.', inputSchema: bookingsGetInput, annotations: read },
    args => respond(() => store.bookingGet(owner, args.bookingId)));
  server.registerTool('bookings_create', { description: 'Create a booking. Dates are YYYY-MM-DD and checkout must be after check-in.' + confirm, inputSchema: bookingsCreateInput, annotations: write },
    ({ idempotencyKey, ...args }) => respond(async () => {
      const data = validate(bookingInput, { ...args, contact: args.contact ?? '', notes: args.notes ?? '' });
      return runIdempotent(store, owner, 'bookings_create', idempotencyKey, data, client => store.saveBooking(owner, data, undefined, client));
    }));
  server.registerTool('bookings_edit', { description: 'Change fields of a booking. Only the given fields change.' + confirm, inputSchema: bookingsEditInput, annotations: write },
    ({ bookingId, ...patch }) => respond(() => store.editBooking(owner, bookingId, patch)));
  server.registerTool('bookings_cancel', { description: 'Cancel a booking. Canceling again is safe.' + confirm, inputSchema: bookingsCancelInput, annotations: write },
    args => respond(() => store.cancel(owner, args.bookingId)));

  server.registerTool('availability_check', { description: 'Check which apartments are free for a stay. Checkout must be after check-in.', inputSchema: availabilityInput, annotations: read },
    args => respond(async () => ({ apartments: await store.availability(owner, args.checkIn, args.checkOut, args.propertyId) })));

  server.registerTool('payments_list', { description: 'List payments, optionally for one booking or a date range.', inputSchema: paymentsListInput, annotations: read },
    args => respond(async () => ({ payments: await store.paymentsFind(owner, args, args.page, args.pageSize) })));
  server.registerTool('payments_record', { description: 'Record a payment for a booking.' + confirm, inputSchema: paymentsRecordInput, annotations: write },
    ({ idempotencyKey, ...args }) => respond(() => runIdempotent(store, owner, 'payments_record', idempotencyKey, args, client => store.payment(owner, args, client))));

  server.registerTool('expenses_list', { description: 'List expenses, optionally for one apartment or a date range.', inputSchema: expensesListInput, annotations: read },
    args => respond(async () => ({ expenses: await store.expensesFind(owner, args, args.page, args.pageSize) })));
  server.registerTool('expenses_add', { description: 'Add an expense, optionally for an apartment.' + confirm, inputSchema: expensesAddInput, annotations: write },
    ({ idempotencyKey, ...args }) => respond(async () => {
      const data = validate(expenseInput, { propertyId: args.propertyId ?? null, description: args.description, date: args.date, amountCents: args.amountCents });
      return runIdempotent(store, owner, 'expenses_add', idempotencyKey, data, client => store.expense(owner, data, undefined, client));
    }));
  server.registerTool('expenses_edit', { description: 'Change fields of an expense. Only the given fields change.' + confirm, inputSchema: expensesEditInput, annotations: write },
    ({ expenseId, ...patch }) => respond(() => store.editExpense(owner, expenseId, patch)));

  server.registerTool('reports_summary', { description: 'Booking value by check-in date, payments and expenses by date, and cash received less expenses. Dates are inclusive.', inputSchema: reportsSummaryInput, annotations: read },
    args => respond(() => store.reportsSummary(owner, args.from, args.to)));

  return server;
}
