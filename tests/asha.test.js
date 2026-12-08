import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import axios from 'axios';
import app from '../index.js';

const migration = await readFile(new URL('../migrations/002_asha_portal.sql', import.meta.url), 'utf8');
const ids = Array.from({ length: 6 }, (_, i) => '00000000-0000-4000-8000-00000000000' + i);

function signWebhook(body, secret) {
  return 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
}

function withEnv(vars, t) {
  const keys = Object.keys(vars);
  const prior = keys.map(k => [k, process.env[k]]);
  for (const [k, v] of Object.entries(vars)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  t.after(() => {
    for (const [k, v] of prior) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
}

test('real Postgres enforces consent, assignment, deduplication, reply windows and erasure', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE TABLE public.users(id uuid PRIMARY KEY,phone_number text UNIQUE,pincode text);`);
  await db.exec(migration);
  await db.exec(migration); // verify idempotency

  for (const id of ids.slice(0, 3)) await db.query('INSERT INTO auth.users VALUES ($1)', [id]);
  for (const [id, pin] of [[ids[0], '751001'], [ids[1], '751001'], [ids[2], '751002']]) {
    await db.query('INSERT INTO asha_workers VALUES ($1,$2,ARRAY[$3::text],true)', [id, 'Worker', pin]);
  }
  await db.query("INSERT INTO users VALUES ($1,'123','751001')", [ids[3]]);
  await db.query("INSERT INTO users VALUES ($1,'456',NULL)", [ids[4]]);
  await db.query("INSERT INTO users VALUES ($1,'789','999999')", [ids[5]]);

  const inboundFor = async (phone, id, command = '', body = 'Hello') => (await db.query(
    'SELECT asha_inbound($1,$2,$3,NULL,NULL,now(),$4) AS result', [phone, id, body, command])).rows[0].result;
  const inbound = (id, command = '', body = 'Hello') => inboundFor('123', id, command, body);

  // Unknown user, missing pincode, uncovered pincode
  assert.equal(await inboundFor('000', 'u-help', 'help'), 'location');
  assert.equal(await inboundFor('000', 'u-chat', ''), 'bot');
  assert.equal(await inboundFor('456', 'no-pin-help', 'help'), 'location');
  assert.equal(await inboundFor('456', 'no-pin-yes', 'consent'), 'location');
  assert.equal(await inboundFor('789', 'uncov-help', 'help'), 'unavailable');
  assert.equal(await inboundFor('789', 'uncov-yes', 'consent'), 'unavailable');

  // Normal consent & queue
  assert.equal(await inbound('first'), 'bot');
  assert.equal(await inbound('request', 'help'), 'consent');
  assert.equal((await db.query('SELECT * FROM asha_cases')).rows.length, 0);
  assert.equal(await inbound('consent', 'consent'), 'queued');
  assert.equal(await inbound('consent', 'consent'), 'handled'); // same wamid deduplicated
  assert.equal(await inbound('repeat-wait', 'help', 'ASHA'), 'already_waiting');
  assert.equal(await inbound('waiting'), 'handled');

  const { rows: [ticket] } = await db.query('SELECT * FROM asha_cases');
  const action = async (actor, name, body = '', key = crypto.randomUUID(), tid = ticket.id) => (await db.query(
    'SELECT asha_action($1,$2,$3,$4,$5) AS result', [actor, tid, name, body, key])).rows[0].result;

  // Cross-area isolation & single-owner atomic claim
  assert.equal((await action(ids[2], 'claim')).error, 'missing');
  assert.equal((await action(ids[3], 'claim')).error, 'forbidden');
  assert.equal((await action(ids[0], 'bogus')).error, 'invalid');

  const claimKey = crypto.randomUUID();
  const claims = await Promise.all([action(ids[0], 'claim'), action(ids[1], 'claim')]);
  assert.equal(claims.filter(result => result.entry).length, 1);
  const owner = claims[0].entry ? ids[0] : ids[1];
  const other = owner === ids[0] ? ids[1] : ids[0];

  // Wrong worker cannot reply or close
  assert.equal((await action(other, 'reply', 'Wrong worker')).error, 'conflict');
  assert.equal((await action(other, 'close', 'Guidance shared')).error, 'conflict');
  assert.equal(await inbound('repeat-active', 'consent', 'ASHA YES'), 'already_active');
  assert.equal(await inbound('active'), 'handled');

  // Reply & idempotency
  const key = crypto.randomUUID();
  assert.ok((await action(owner, 'reply', 'Hello', key)).entry);
  assert.equal((await action(owner, 'reply', 'Hello', key)).entry, null);
  assert.equal((await action(owner, 'close', 'Guidance shared', key)).entry, null); // no mutation on reused request_key!
  assert.equal((await db.query('SELECT status FROM asha_cases WHERE id=$1', [ticket.id])).rows[0].status, 'active');

  // 24h window enforcement + refresh on inbound
  await db.exec("UPDATE asha_cases SET last_inbound=now()-interval '24 hours'");
  assert.equal((await action(owner, 'reply', 'Late')).error, 'window');
  assert.equal(await inbound('fresh'), 'handled');
  assert.ok((await action(owner, 'reply', 'Now open')).entry);

  // Close & return to bot
  const closed = await action(owner, 'close', 'Referred to PHC');
  assert.ok(closed.entry);
  assert.match(closed.body, /Referred to PHC/);
  assert.equal(await inbound('after-close'), 'bot');
  assert.equal(await inbound('active'), 'handled');

  // Claim & close outside 24h window skips WhatsApp send cleanly
  assert.equal(await inbound('requeue', 'consent'), 'queued');
  const { rows: [secondTicket] } = await db.query("SELECT * FROM asha_cases WHERE status='waiting'");
  await db.exec("UPDATE asha_cases SET last_inbound=now()-interval '25 hours' WHERE status='waiting'");
  const skippedClaim = await action(owner, 'claim', '', claimKey, secondTicket.id);
  assert.ok(skippedClaim.entry);
  assert.equal(skippedClaim.send, false);
  // Cannot reuse request_key from another case
  assert.equal((await action(owner, 'reply', 'Cross-case reuse', key, secondTicket.id)).error, 'conflict');

  // BOT leave command closes active case
  assert.equal(await inbound('leave-now', 'leave'), 'left');
  assert.equal(await inbound('back-to-ai'), 'bot');

  // Erasure cascades to cases & messages, and RLS blocks authenticated role
  await db.query('DELETE FROM users WHERE id=$1', [ids[3]]);
  assert.equal((await db.query('SELECT * FROM asha_messages')).rows.length, 0);
  await assert.rejects(db.exec('SET ROLE authenticated; SELECT * FROM asha_messages'), { code: '42501' });
});

test('portal serves UI with security headers, validates config keys, and enforces auth & webhook signatures', async t => {
  const anonJwt = 'header.' + Buffer.from(JSON.stringify({ role: 'anon' })).toString('base64url') + '.sig';
  const serviceJwt = 'header.' + Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url') + '.sig';
  withEnv({
    ASHA_PORTAL_ENABLED: 'true',
    WHATSAPP_APP_SECRET: 'test-secret',
    SUPABASE_URL: ' https://asha-test.example ',
    ASHA_SUPABASE_PUBLIC_KEY: ' sb_publishable_demo_123 '
  }, t);

  const server = app.listen(0);
  t.after(() => server.close());
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;

  const htmlRes = await fetch(base + '/asha');
  assert.equal(htmlRes.status, 200);
  assert.equal(htmlRes.headers.get('cache-control'), 'no-store');
  assert.equal(htmlRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(htmlRes.headers.get('x-frame-options'), 'DENY');
  assert.match(await htmlRes.text(), /ASHA inbox/);

  assert.match(await (await fetch(base + '/asha/app.js')).text(), /function refresh/);

  const cfgRes = await fetch(base + '/asha/config');
  assert.equal(cfgRes.status, 200);
  assert.deepEqual(await cfgRes.json(), { url: 'https://asha-test.example', key: 'sb_publishable_demo_123' });

  process.env.ASHA_SUPABASE_PUBLIC_KEY = anonJwt;
  assert.equal((await fetch(base + '/asha/config')).status, 200);

  process.env.ASHA_SUPABASE_PUBLIC_KEY = serviceJwt;
  assert.equal((await fetch(base + '/asha/config')).status, 503);

  process.env.ASHA_SUPABASE_PUBLIC_KEY = 'sb_secret_not_public';
  assert.equal((await fetch(base + '/asha/config')).status, 503);

  assert.equal((await fetch(base + '/asha/api/cases')).status, 401);

  const body = '{"entry":[]}';
  const post = headers => fetch(base + '/webhook', { method: 'POST', body, headers: { 'Content-Type': 'application/json', ...headers } });
  assert.equal((await post({})).status, 401);
  assert.equal((await post({ 'x-hub-signature-256': signWebhook(body, 'test-secret') })).status, 200);
});

test('portal API endpoints handle worker auth, cases, actions, delivery status, and media proxy safely', async t => {
  const workerId = ids[0];
  const caseId = ids[1];
  const msgId = ids[2];
  withEnv({
    ASHA_PORTAL_ENABLED: 'true',
    WHATSAPP_APP_SECRET: 'test-secret',
    SUPABASE_URL: 'https://asha-api.example',
    SUPABASE_SERVICE_ROLE_KEY: 'test-role',
    WHATSAPP_TOKEN: 'test-wa-token',
    PHONE_NUMBER_ID: '1234'
  }, t);

  let authMode = 'ok';
  let actionRpcResponse = { entry: msgId, phone: '911234567890', body: 'Hello resident', worker: 'Demo ASHA', send: true };
  let updatedDeliveries = [];

  const originalFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (input, options = {}) => {
    const url = new URL(input);
    if (url.hostname !== 'asha-api.example') return originalFetch(input, options);

    if (url.pathname.endsWith('/auth/v1/user')) {
      if (authMode === 'invalid') return Response.json({ message: 'invalid' }, { status: 401 });
      if (authMode === 'outage') return Response.json({ message: 'down' }, { status: 500 });
      return Response.json({ id: workerId, email: 'asha@example.com' });
    }
    if (url.pathname.endsWith('/rest/v1/asha_workers')) {
      if (authMode === 'not_worker') return Response.json([]);
      return Response.json([{ id: workerId, display_name: 'Demo ASHA', pincodes: ['751001'] }]);
    }
    if (url.pathname.endsWith('/rest/v1/asha_cases')) {
      if (url.search.includes('id=eq.' + ids[4])) return Response.json([]);
      if (url.search.includes('id=eq.' + caseId)) {
        return Response.json([{ id: caseId, status: 'active', last_inbound: new Date().toISOString(), outcome: null }]);
      }
      return Response.json([{ id: caseId, pincode: '751001', status: 'active', created_at: new Date().toISOString(), last_inbound: new Date().toISOString(), outcome: null, worker_id: workerId }]);
    }
    if (url.pathname.endsWith('/rest/v1/asha_messages')) {
      if ((options.method || 'GET').toUpperCase() === 'PATCH') {
        updatedDeliveries.push(JSON.parse(options.body));
        return new Response(null, { status: 204 });
      }
      if (url.search.includes('media_id')) {
        return Response.json([{ media_id: '987654321', media_kind: 'audio' }]);
      }
      return Response.json([{ id: msgId, sender: 'resident', body: '[audio]', media_kind: 'audio', delivery: 'received', created_at: new Date().toISOString() }]);
    }
    if (url.pathname.endsWith('/rest/v1/rpc/asha_action')) {
      return Response.json(actionRpcResponse);
    }
    return new Response(null, { status: 404 });
  });

  let waFail = false;
  t.mock.method(axios, 'post', async (url, payload) => {
    assert.match(url, /graph\.facebook\.com/);
    if (waFail) throw new Error('Meta unavailable');
    return { data: { messages: [{ id: 'wamid.out.1' }] } };
  });
  t.mock.method(axios, 'get', async url => {
    if (url.includes('graph.facebook.com')) {
      return { data: { url: 'https://lookaside.example/audio.ogg', mime_type: 'audio/ogg; codecs=opus' } };
    }
    return { data: Buffer.from('OggS-audio-bytes') };
  });

  const server = app.listen(0);
  t.after(() => server.close());
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const authHeader = { Authorization: 'Bearer valid-jwt', 'Content-Type': 'application/json' };

  authMode = 'invalid';
  assert.equal((await fetch(base + '/asha/api/cases', { headers: authHeader })).status, 401);
  authMode = 'outage';
  assert.equal((await fetch(base + '/asha/api/cases', { headers: authHeader })).status, 503);
  authMode = 'not_worker';
  assert.equal((await fetch(base + '/asha/api/cases', { headers: authHeader })).status, 403);
  authMode = 'ok';

  const listRes = await fetch(base + '/asha/api/cases', { headers: authHeader });
  assert.equal(listRes.status, 200);
  const listJson = await listRes.json();
  assert.equal(listJson.worker, 'Demo ASHA');
  assert.deepEqual(listJson.pincodes, ['751001']);
  assert.equal(listJson.cases.length, 2);

  assert.equal((await fetch(base + '/asha/api/cases/' + ids[4], { headers: authHeader })).status, 404);
  assert.equal((await fetch(base + '/asha/api/cases/' + caseId, { headers: authHeader })).status, 200);

  const mediaRes = await fetch(base + '/asha/api/cases/' + caseId + '/media/' + msgId, { headers: authHeader });
  assert.equal(mediaRes.status, 200);
  assert.equal(mediaRes.headers.get('x-content-type-options'), 'nosniff');
  assert.match(mediaRes.headers.get('content-type'), /^audio\/ogg/);
  assert.equal(await mediaRes.text(), 'OggS-audio-bytes');

  // Bad payload validation
  assert.equal((await fetch(base + '/asha/api/cases/' + caseId + '/reply', {
    method: 'POST', headers: authHeader, body: JSON.stringify({ content: '   ', requestKey: crypto.randomUUID() })
  })).status, 400);
  assert.equal((await fetch(base + '/asha/api/cases/' + caseId + '/close', {
    method: 'POST', headers: authHeader, body: JSON.stringify({ content: 'Invalid outcome', requestKey: crypto.randomUUID() })
  })).status, 400);

  // Accepted reply
  const replyRes = await fetch(base + '/asha/api/cases/' + caseId + '/reply', {
    method: 'POST', headers: authHeader, body: JSON.stringify({ content: 'Drink ORS', requestKey: crypto.randomUUID() })
  });
  assert.equal(replyRes.status, 200);
  assert.deepEqual(await replyRes.json(), { delivery: 'accepted' });
  assert.equal(updatedDeliveries.at(-1).delivery, 'accepted');

  // Unconfirmed reply when Meta send fails
  waFail = true;
  const unconfRes = await fetch(base + '/asha/api/cases/' + caseId + '/reply', {
    method: 'POST', headers: authHeader, body: JSON.stringify({ content: 'Drink ORS', requestKey: crypto.randomUUID() })
  });
  assert.equal(unconfRes.status, 200);
  assert.deepEqual(await unconfRes.json(), { delivery: 'unconfirmed' });
  assert.equal(updatedDeliveries.at(-1).delivery, 'unconfirmed');
  waFail = false;

  // Window expired RPC error -> 409
  actionRpcResponse = { error: 'window' };
  assert.equal((await fetch(base + '/asha/api/cases/' + caseId + '/reply', {
    method: 'POST', headers: authHeader, body: JSON.stringify({ content: 'Late', requestKey: crypto.randomUUID() })
  })).status, 409);

  // Skipped send on close outside window
  actionRpcResponse = { entry: msgId, phone: '911234567890', body: 'Closed', worker: 'Demo ASHA', send: false };
  const skipRes = await fetch(base + '/asha/api/cases/' + caseId + '/close', {
    method: 'POST', headers: authHeader, body: JSON.stringify({ content: 'Guidance shared', requestKey: crypto.randomUUID() })
  });
  assert.deepEqual(await skipRes.json(), { delivery: 'skipped' });
});

test('signed WhatsApp handoff handles consent, audio, location, BOT return, and profile erasure without AI leak', async t => {
  const settings = {
    ASHA_PORTAL_ENABLED: 'true',
    WHATSAPP_APP_SECRET: 'test-signing',
    SUPABASE_URL: 'https://asha-test.example',
    SUPABASE_SERVICE_ROLE_KEY: 'test-role',
    WHATSAPP_TOKEN: 'test-token',
    PHONE_NUMBER_ID: '1234'
  };
  withEnv(settings, t);

  const originalFetch = globalThis.fetch;
  const stored = [];
  const userUpdates = [];
  let deletedPhones = [];
  let currentUser = { id: ids[3], phone_number: '911234567890', pincode: null, onboarding_step: 'done' };

  t.mock.method(globalThis, 'fetch', async (input, options = {}) => {
    const url = new URL(input);
    if (url.hostname !== 'asha-test.example') return originalFetch(input, options);
    if (url.pathname.endsWith('/rpc/asha_inbound')) {
      const message = JSON.parse(options.body);
      stored.push(message);
      if (message.command === 'help') return Response.json(currentUser.pincode ? 'consent' : 'location');
      if (message.command === 'consent') return Response.json('queued');
      if (message.command === 'leave') return Response.json('left');
      return Response.json('handled');
    }
    if (url.pathname.endsWith('/rest/v1/users')) {
      const method = (options.method || 'GET').toUpperCase();
      if (method === 'GET') return Response.json(currentUser);
      if (method === 'PATCH') {
        const patch = JSON.parse(options.body);
        userUpdates.push(patch);
        currentUser = { ...currentUser, ...patch };
        return Response.json([currentUser]);
      }
      if (method === 'DELETE') {
        deletedPhones.push(url.search);
        return new Response(null, { status: 204 });
      }
    }
    return new Response(null, { status: 404 });
  });

  const outbound = [];
  t.mock.method(axios, 'post', async (url, payload) => {
    assert.match(url, /graph\.facebook\.com/);
    outbound.push(payload);
    return { data: { messages: [{ id: 'accepted' }] } };
  });

  const server = app.listen(0);
  t.after(() => server.close());
  await once(server, 'listening');
  const webhookUrl = 'http://127.0.0.1:' + server.address().port + '/webhook';
  const sendWebhook = async messages => {
    const body = JSON.stringify({ entry: [{ changes: [{ value: { messages } }] }] });
    return fetch(webhookUrl, {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': signWebhook(body, settings.WHATSAPP_APP_SECRET) }
    });
  };

  // 1) Missing pincode sends location prompt and prepares settings_location
  const r1 = await sendWebhook([{ from: '911234567890', id: 'm1', type: 'text', text: { body: 'ଆଶା!' } }]);
  assert.equal(r1.status, 200);
  assert.equal(userUpdates.at(-1).onboarding_step, 'settings_location');
  assert.match(outbound.at(-1).text.body, /pincode/i);

  // 2) Duplicate wamid m1 is skipped
  const beforeCount = outbound.length;
  await sendWebhook([{ from: '911234567890', id: 'm1', type: 'text', text: { body: 'ଆଶା!' } }]);
  assert.equal(outbound.length, beforeCount);

  // 3) Consent, audio, location message, BOT exit, and RESET PROFILE erasure
  currentUser.pincode = '751001';
  const r2 = await sendWebhook([
    { from: '911234567890', id: 'm2', type: 'text', text: { body: 'asha  yes!' } },
    { from: '911234567890', id: 'm3', type: 'audio', audio: { id: '12345' } },
    { from: '911234567890', id: 'm4', type: 'location', location: { latitude: 20.2961, longitude: 85.8245, name: 'Unit 1' } },
    { from: '911234567890', id: 'm5', type: 'text', text: { body: 'Bot.' } },
    { from: '911234567890', id: 'm6', type: 'text', text: { body: 'reset profile!' } }
  ]);
  assert.equal(r2.status, 200);
  assert.equal(stored.find(m => m.message_id === 'm3').kind, 'audio');
  assert.equal(stored.find(m => m.message_id === 'm3').media, '12345');
  assert.match(stored.find(m => m.message_id === 'm4').message_body, /https:\/\/maps\.google\.com\/\?q=20\.2961,85\.8245/);
  assert.equal(stored.find(m => m.message_id === 'm5').command, 'leave');
  assert.equal(deletedPhones.length, 1);
  assert.ok(outbound.some(m => /ASHA queue/.test(m.text.body)));
  assert.ok(outbound.some(m => /back with the SwasthyaSathi/.test(m.text.body)));
  assert.ok(outbound.some(m => /erased/.test(m.text.body)));
});
