// Synthetic preview-only end-to-end test. All credentials are supplied through the environment.
const { randomUUID } = require('node:crypto');
const signature = require('cookie-signature');
const { Pool } = require('pg');

async function main() {
  const { STAYBOOK_TEST_PGHOST: host, STAYBOOK_TEST_PGPASSWORD: password, STAYBOOK_TEST_SESSION_SECRET: secret, STAYBOOK_TEST_ORIGIN: origin, STAYBOOK_TEST_CONFIRM_PREVIEW: confirm } = process.env;
  if (confirm !== 'yes' || !host?.includes('source-upload-') || !origin?.startsWith('https://preview-') || !password || !secret) throw Error('Preview test settings required');
  const pool = new Pool({ host, port: 5432, database: 'amplify', user: 'amplify_admin', password, ssl: { rejectUnauthorized: true } });
  const sid = 'test-' + randomUUID();
  const owner = 'integration-test:' + randomUUID();
  const marker = randomUUID();
  const expires = new Date(Date.now() + 300000);
  try {
    await pool.query('INSERT INTO staybook_users(id,name,last_login) VALUES($1,$2,$3)', [owner, 'Synthetic test', Date.now()]);
    const sess = { cookie: { originalMaxAge: 300000, expires: expires.toISOString(), secure: true, httpOnly: true, path: '/', sameSite: 'lax' }, staybook: { user: { id: owner, name: 'Synthetic test' }, sessionMarker: marker, expires: expires.getTime(), calls: [] } };
    await pool.query('INSERT INTO staybook_sessions(sid,sess,expire) VALUES($1,$2,$3)', [sid, JSON.stringify(sess), expires]);
    const cookie = 'staybook_sid=' + encodeURIComponent('s:' + signature.sign(sid, secret));
    const response = await fetch(origin + '/api/booking/assistant', { method: 'POST', headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json', 'X-Staybook': '1', 'X-Staybook-Session': marker, 'X-Staybook-Request': randomUUID() }, body: JSON.stringify({ message: 'What is 2 + 2?', history: [] }), signal: AbortSignal.timeout(90000) });
    const body = await response.json().catch(() => ({}));
    const rows = await pool.query('SELECT status,requested_model,actual_model,total_tokens,cost,error_category FROM staybook_ai_generations WHERE owner_id=$1', [owner]);
    console.log(JSON.stringify({ http: response.status, responseMessage: response.ok ? 'received' : body.message, usageRows: rows.rowCount, usage: rows.rows }));
    if (!response.ok || rows.rowCount !== 1 || rows.rows[0].status !== 'succeeded') process.exitCode = 1;
  } finally {
    await pool.query('DELETE FROM staybook_ai_generations WHERE owner_id=$1', [owner]);
    await pool.query('DELETE FROM staybook_ai_requests WHERE owner_id=$1', [owner]);
    await pool.query('DELETE FROM staybook_sessions WHERE sid=$1', [sid]);
    await pool.query('DELETE FROM staybook_users WHERE id=$1', [owner]);
    await pool.end();
  }
}
main().catch(error => { console.error('Preview test failed:', error.name); process.exitCode = 1; });
