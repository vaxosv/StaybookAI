import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'libpg-query';
import ts from 'typescript';

test('migration and static repository queries parse as PostgreSQL', async () => {
  const migration = readFileSync(resolve(__dirname, '../../migrations/20261220134612_create_staybook_tables.sql'), 'utf8');
  await parse(migration);
  await parse(readFileSync(resolve(__dirname, '../../migrations/20261226120000_paypal_sandbox_orders.sql'), 'utf8'));
  await parse(readFileSync(resolve(__dirname, '../../migrations/20261226140000_paypal_order_environment.sql'), 'utf8'));
  await parse(readFileSync(resolve(__dirname, '../../migrations/20261227120000_user_email_verification.sql'), 'utf8'));
  let checked = 0;
  for (const name of ['account/postgres-account.store.ts', 'billing/postgres-billing.store.ts', 'auth/postgres-session-store.ts', 'booking/postgres-booking.store.ts', 'assistant/analysis/session-operations.ts']) {
    const content = readFileSync(resolve(__dirname, '../src', name), 'utf8');
    const source = ts.createSourceFile(name, content, ts.ScriptTarget.Latest, true);
    const queries: string[] = [];
    function visit(node: ts.Node) {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
        && node.expression.name.text === 'query' && node.arguments.length
        && (ts.isStringLiteral(node.arguments[0]) || ts.isNoSubstitutionTemplateLiteral(node.arguments[0]))) {
        queries.push(node.arguments[0].text);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
    for (const query of queries) { await parse(query); checked++; }
  }
  assert.ok(checked >= 20, 'expected repository SQL to be checked');
});
