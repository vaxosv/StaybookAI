import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Module, ForbiddenException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json } from 'express';
import { createServer } from 'node:net';
import type { Request } from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { BOOKING_STORE } from '../src/booking/booking-token';
import { PostgresBookingStore } from '../src/booking/postgres-booking.store';
import { McpController } from '../src/mcp/mcp.controller';
import { McpTokenStore } from '../src/mcp/mcp-token.store';
import type { SessionService } from '../src/auth/session.service';
import { testPool } from './postgres-fixture';

test('MCP endpoint authenticates by bearer token, exposes tools, and retries idempotently over HTTP', async t => {
  const port = await new Promise<number>((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => { const chosen = (probe.address() as { port: number }).port; probe.close(() => resolve(chosen)); });
  });
  const previousOrigin = process.env.APP_ORIGIN;
  const previousPort = process.env.PORT;
  process.env.APP_ORIGIN = `http://127.0.0.1:${port}`;
  process.env.PORT = String(port);
  process.env.LOCAL_PREVIEW = 'true';
  t.after(() => {
    if (previousOrigin === undefined) delete process.env.APP_ORIGIN; else process.env.APP_ORIGIN = previousOrigin;
    if (previousPort === undefined) delete process.env.PORT; else process.env.PORT = previousPort;
  });
  const { configure } = await import('../src/http/configure');
  const pool = testPool();
  await pool.query("INSERT INTO staybook_users(id,name,last_login) VALUES('o1','Owner',1),('o2','Other',1)");
  const store = new PostgresBookingStore(pool);
  const tokens = new McpTokenStore(pool);
  const token = await tokens.issue('o1');

  class McpTestModule {}
  Module({ controllers: [McpController], providers: [{ provide: BOOKING_STORE, useValue: store }, { provide: McpTokenStore, useValue: tokens }] })(McpTestModule);
  const app = await NestFactory.create<NestExpressApplication>(McpTestModule, { logger: false, bodyParser: false });
  app.use(json({ limit: '48kb', strict: true }));
  configure(app);
  await app.listen(port, '127.0.0.1');
  t.after(async () => { await app.close(); await pool.end(); });
  const base = `http://127.0.0.1:${port}/api`;

  // Without a token the endpoint rejects, but the POST is not blocked by the browser origin rule.
  const anonymous = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: '{}' });
  assert.equal(anonymous.status, 401);
  assert.equal(anonymous.headers.get('www-authenticate'), 'Bearer');
  const wrongToken = await fetch(`${base}/mcp`, { method: 'POST', headers: { Authorization: 'Bearer stay_mcp_wrong', 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: '{}' });
  assert.equal(wrongToken.status, 401);

  // Other POST routes still require the browser origin and X-Staybook marker.
  const guarded = await fetch(`${base}/booking/mcp-token`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(guarded.status, 403);
  const lookalike = await fetch(`${base}/mcp/extra`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(lookalike.status, 403);

  const connect = async (bearer: string) => {
    const client = new Client({ name: 'test-client', version: '1.0.0' });
    const transport = new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${bearer}` } } });
    await client.connect(transport);
    return client;
  };
  const client = await connect(token);
  t.after(() => client.close());

  async function call(name: string, args: Record<string, unknown> = {}) {
    return client.callTool({ name, arguments: args }) as Promise<{ isError?: boolean; content: { type: string; text: string }[] }>;
  }
  function parse<T>(result: { isError?: boolean; content: { text: string }[] }): T {
    assert.equal(result.isError, undefined, result.content[0]?.text);
    return JSON.parse(result.content[0].text) as T;
  }

  assert.ok((await client.listTools()).tools.some(tool => tool.name === 'bookings_create'));

  const failed = await call('bookings_create', { propertyId: 'missing', guest: 'Ann', checkIn: '2027-05-01', checkOut: '2027-05-04', priceCents: 1000, idempotencyKey: 'k1' });
  assert.equal(failed.isError, true);
  const apartment = parse<{ id: string }>(await call('apartments_add', { name: 'Garden', idempotencyKey: 'apt-1' }));
  const again = parse<{ id: string }>(await call('apartments_add', { name: 'Garden', idempotencyKey: 'apt-1' }));
  assert.deepEqual(again, apartment);
  assert.equal(parse<{ apartments: unknown[] }>(await call('apartments_list')).apartments.length, 1);

  const createArgs = { propertyId: apartment.id, guest: 'Ann', checkIn: '2027-05-01', checkOut: '2027-05-04', priceCents: 50000, idempotencyKey: 'stay-1' };
  const booking = parse<{ id: string }>(await call('bookings_create', createArgs));
  const duplicate = parse<{ id: string }>(await call('bookings_create', createArgs));
  assert.deepEqual(duplicate, booking);
  const conflict = await call('bookings_create', { ...createArgs, guest: 'Bob' });
  assert.equal(conflict.isError, true);
  assert.match(conflict.content[0].text, /different request/);

  const listed = parse<{ bookings: { id: string; canceled: boolean; checkIn: string }[] }>(await call('bookings_list', { from: '2027-05-01', to: '2027-05-31' }));
  assert.deepEqual(listed.bookings.map(b => b.id), [booking.id]);
  assert.equal(listed.bookings[0].canceled, false);
  assert.deepEqual(parse<{ apartments: { available: boolean }[] }>(await call('availability_check', { checkIn: '2027-05-02', checkOut: '2027-05-03' })).apartments, [{ id: apartment.id, name: 'Garden', available: false }]);
  const edited = parse<{ id: string }>(await call('bookings_edit', { bookingId: booking.id, notes: 'late check-in' }));
  assert.equal(edited.id, booking.id);
  assert.equal(parse<{ notes: string }>(await call('bookings_get', { bookingId: booking.id })).notes, 'late check-in');
  assert.deepEqual(parse<{ ok: boolean }>(await call('bookings_cancel', { bookingId: booking.id })), { ok: true });
  assert.deepEqual(parse<{ ok: boolean }>(await call('bookings_cancel', { bookingId: booking.id })), { ok: true });

  const payment = parse<{ id: string }>(await call('payments_record', { bookingId: booking.id, date: '2027-05-02', amountCents: 20000, idempotencyKey: 'pay-1' }));
  assert.deepEqual(parse<{ id: string }>(await call('payments_record', { bookingId: booking.id, date: '2027-05-02', amountCents: 20000, idempotencyKey: 'pay-1' })), payment);
  const expense = parse<{ id: string }>(await call('expenses_add', { description: 'Cleaning', date: '2027-05-03', amountCents: 5000, propertyId: apartment.id, idempotencyKey: 'exp-1' }));
  assert.deepEqual(parse<{ expenses: { id: string }[] }>(await call('expenses_list')).expenses.map(e => e.id), [expense.id]);
  const report = parse<{ bookingValueCents: number; paymentsCents: number; expensesCents: number; cashFlowCents: number }>(await call('reports_summary', { from: '2027-05-01', to: '2027-05-31' }));
  // The canceled booking is not counted in booking value, matching the dashboard.
  assert.deepEqual(report, { bookingValueCents: 0, paymentsCents: 20000, expensesCents: 5000, cashFlowCents: 15000, period: { from: '2027-05-01', to: '2027-05-31' } });

  // Invalid input and cross-owner IDs come back as tool errors, not crashes.
  const invalid = await call('reports_summary', { from: '2027-06-01', to: '2027-05-01' });
  assert.equal(invalid.isError, true);
  const other = await connect(await tokens.issue('o2'));
  t.after(() => other.close());
  const foreign = await other.callTool({ name: 'bookings_get', arguments: { bookingId: booking.id } }) as { isError?: boolean; content: { text: string }[] };
  assert.equal(foreign.isError, true);
  assert.match(foreign.content[0].text, /Booking not found/);

  // Regenerating revokes the old token.
  const rotated = await tokens.issue('o1');
  assert.equal((await fetch(`${base}/mcp`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: '{}' })).status, 401);
  const fresh = await connect(rotated);
  t.after(() => fresh.close());
  assert.ok((await fresh.listTools()).tools.length > 0);
});

test('token management requires a session and the matching session marker', async () => {
  const { McpTokenController } = await import('../src/mcp/mcp-token.controller');
  const pool = testPool();
  await pool.query("INSERT INTO staybook_users(id,name,last_login) VALUES('o1','Owner',1)");
  try {
    const tokens = new McpTokenStore(pool);
    const session = { user: { id: 'o1', name: 'Owner' }, sessionMarker: 'marker-1', expires: Date.now() + 60000 };
    const sessions = {
      require: (request: Request) => {
        const current = (request as unknown as { staybookSession?: typeof session }).staybookSession;
        if (!current) throw new ForbiddenException('Sign in to continue.');
        return current;
      },
    } as unknown as SessionService;
    const controller = new McpTokenController(sessions, tokens);
    const request = (headers: Record<string, string>, signedIn = true) => ({ headers, staybookSession: signedIn ? session : undefined }) as unknown as Request;

    await assert.rejects(() => controller.issue(request({}, false)));
    await assert.rejects(() => controller.issue(request({})), ForbiddenException);
    await assert.rejects(() => controller.issue(request({ 'x-staybook-session': 'marker-old' })), ForbiddenException);
    const issued = await controller.issue(request({ 'x-staybook-session': 'marker-1' }));
    assert.match(issued.token, /^stay_mcp_/);
    assert.deepEqual(await controller.status(request({})), { connected: true, createdAt: (await tokens.status('o1')).createdAt });
    // The status response never contains the token or its hash.
    assert.equal(JSON.stringify(await controller.status(request({}))).includes(issued.token), false);
  } finally { await pool.end(); }
});
