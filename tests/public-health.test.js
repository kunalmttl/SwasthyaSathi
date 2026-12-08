import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import axios from 'axios';
import app from '../index.js';
import { freeReplyWindow, indiaDate, matchesNotice, parseVoiceIntent, saveNotice, sendHealthNotices, validateNotice, voiceReply } from '../public-health.js';
import { pcmToOpus } from '../speech.js';

const session = { kind: 'session', pincode: '751001', district: 'Khordha', state: 'Odisha',
  event_date: '2026-12-09', venue: 'Anganwadi Centre' };

test('validates notice content and India calendar boundaries', () => {
  assert.equal(indiaDate(new Date('2026-12-07T18:31:00Z')), '2026-12-08');
  assert.equal(validateNotice(session, '2026-12-07').venue, session.venue);
  assert.equal(validateNotice({ ...session, event_date: '2026-02-30' }), null);
  assert.equal(validateNotice({ ...session, pincode: '000000' }), null);
  assert.equal(validateNotice({ ...session, kind: 'outbreak' }, '2026-12-10'), null);
  assert.equal(validateNotice({ ...session, kind: 'outbreak', action: 'Follow the official notice',
    source_url: 'https://idsp.mohfw.gov.in/' }, '2026-12-10').kind, 'outbreak');
});

test('limits alerts to opted-in users in the matching area', () => {
  const user = { pincode: '751001', district: ' KHORDHA ', state: 'Odisha', health_alerts_opt_in: true };
  const outbreak = { ...session, kind: 'outbreak' };
  assert.equal(matchesNotice(user, session), true);
  assert.equal(matchesNotice(user, outbreak), true);
  assert.equal(matchesNotice({ ...user, state: 'Bihar' }, outbreak), false);
  assert.equal(matchesNotice({ ...user, district: 'Puri' }, outbreak), false);
  assert.equal(matchesNotice({ ...user, health_alerts_opt_in: false }, session), false);
  assert.equal(freeReplyWindow('2026-12-07T12:00:00Z', Date.parse('2026-12-08T10:59:00Z')), true);
  assert.equal(freeReplyWindow('2026-12-07T12:00:00Z', Date.parse('2026-12-08T11:00:00Z')), false);
});

test('Odia reply uses the confirmed session and asks for a missing pincode', () => {
  const intent = parseVoiceIntent('{"language":"or","topic":"session","pincode":"751001"}');
  assert.match(voiceReply(intent, session).text, /2026-12-09.*Anganwadi Centre/);
  assert.match(voiceReply(intent, session).text, /uwin\.mohfw\.gov\.in/);
  assert.match(voiceReply({ ...intent, pincode: '' }).text, /ପିନକୋଡ୍/);
  assert.equal(parseVoiceIntent('{"language":"fr","topic":"invent","pincode":751001}').topic, 'unknown');
});

test('outputs an actual Ogg Opus stream from PCM', async () => {
  const result = await pcmToOpus(Buffer.alloc(4800));
  assert.equal(result.subarray(0, 4).toString(), 'OggS');
  assert.ok(result.includes(Buffer.from('OpusHead')));
});

test('worker routes and first-time voice webhook use the public entry points', async t => {
  const oldEnv = { ...process.env };
  Object.assign(process.env, { HEALTH_WORKER_KEY: 'test-key', WHATSAPP_TOKEN: 'mock',
    PHONE_NUMBER_ID: '1234', GEMINI_API_KEY: 'mock', WHATSAPP_APP_SECRET: '', ASHA_PORTAL_ENABLED: 'false' });
  delete process.env.META_APP_SECRET;
  t.after(() => {
    for (const key of ['HEALTH_WORKER_KEY', 'WHATSAPP_TOKEN', 'PHONE_NUMBER_ID',
      'GEMINI_API_KEY', 'WHATSAPP_APP_SECRET', 'META_APP_SECRET', 'ASHA_PORTAL_ENABLED']) {
      if (oldEnv[key] === undefined) delete process.env[key];
      else process.env[key] = oldEnv[key];
    }
  });
  const server = app.listen(0);
  t.after(() => server.close());
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  assert.match(await (await fetch(url + '/health-worker')).text(), /Publish local health notices/);
  assert.equal((await fetch(url + '/api/health-notices', { method: 'POST' })).status, 401);
  assert.equal((await fetch(url + '/api/health-notices', { method: 'POST',
    headers: { Authorization: 'Bearer test-key', 'Content-Type': 'application/json' }, body: '{}' })).status, 400);

  t.mock.method(axios, 'get', async target => target.includes('graph.facebook.com')
    ? { data: { url: 'https://lookaside.fbsbx.com/test', mime_type: 'audio/ogg; codecs=opus' } }
    : { data: Buffer.from('fake input') });
  const sent = [];
  t.mock.method(axios, 'post', async (target, body) => {
    if (target.includes('generativelanguage')) {
      const part = body.generationConfig.responseModalities
        ? { inlineData: { data: Buffer.alloc(4800).toString('base64') } }
        : { text: '{"language":"or","topic":"schedule"}' };
      return { data: { candidates: [{ content: { parts: [part] } }] } };
    }
    if (target.endsWith('/media')) {
      assert.equal(body.get('file').type, 'audio/ogg');
      return { data: { id: 'uploaded-voice' } };
    }
    sent.push(body);
    return { data: { messages: [{ id: 'accepted' }] } };
  });
  const payload = { entry: [{ changes: [{ value: { messages: [
    { id: 'test-audio', from: '911234567890', type: 'audio', audio: { id: '123456' } }
  ] } }] }] };
  const response = await fetch(url + '/webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
  });
  assert.equal(response.status, 200);
  assert.match(sent[0].text.body, /ଟିକା/);
  assert.deepEqual(sent[1].audio, { id: 'uploaded-voice' });
});

test('dispatches each session revision once and targets district alerts inside the free window', async t => {
  const settings = { SUPABASE_URL: 'https://pilot.example', SUPABASE_SERVICE_ROLE_KEY: 'mock-key',
    WHATSAPP_SESSION_TEMPLATE: '', WHATSAPP_OUTBREAK_TEMPLATE: '', PHONE_NUMBER_ID: '1234' };
  const prior = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
  Object.assign(process.env, settings);
  t.after(() => {
    for (const [key, value] of Object.entries(prior)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  let saved;
  const deliveries = new Map();
  const user = { id: 'local-user', phone_number: '911234567890', pincode: session.pincode, state: 'Odisha', district: 'Khordha',
    health_alerts_opt_in: true, health_last_inbound_at: new Date().toISOString() };
  t.mock.method(globalThis, 'fetch', async (target, options) => {
    const url = new URL(target);
    const json = value => Response.json(value);
    if (url.pathname.endsWith('/users')) return json([user, { ...user, id: 'other', pincode: '751002', district: 'Puri' },
      { ...user, id: 'expired', health_last_inbound_at: '2000-01-01T00:00:00Z' }]);
    if (url.pathname.endsWith('/health_notices')) {
      if (options.method === 'GET') return json([saved]);
      saved = { ...JSON.parse(options.body), id: 'notice', revision: (saved?.revision ?? 0) + 1 };
      return json(saved);
    }
    if (options.method === 'GET') return json([...deliveries.values()].filter(row => row.status === 'sent'));
    if (options.method === 'PATCH') {
      const revision = Number(url.searchParams.get('revision').slice(3));
      Object.assign(deliveries.get(revision), JSON.parse(options.body));
      return new Response(null, { status: 204 });
    }
    const claim = JSON.parse(options.body);
    if (deliveries.has(claim.revision)) return Response.json({ code: '23505' }, { status: 409 });
    deliveries.set(claim.revision, claim);
    return new Response(null, { status: 201 });
  });
  const sent = [];
  t.mock.method(axios, 'post', async (_url, payload) => {
    sent.push(payload);
    return { data: { messages: [{ id: 'accepted' }] } };
  });
  const date = indiaDate();
  assert.equal((await saveNotice({ ...session, event_date: date })).revision, 1);
  assert.equal((await sendHealthNotices('session')).sent, 1);
  assert.equal((await sendHealthNotices('session')).sent, 0);
  const later = indiaDate(new Date(Date.now() + 10 * 86400000));
  assert.equal((await saveNotice({ ...session, event_date: later }, saved.id)).revision, 2);
  assert.equal((await sendHealthNotices('session')).sent, 1);
  assert.equal(sent.length, 2);
  assert.ok(sent.every(message => message.type === 'text' && message.to === user.phone_number));
  assert.ok(sent[1].text.body.includes(later));
  const source = 'https://idsp.mohfw.gov.in/';
  await saveNotice({ kind: 'outbreak', event_date: date, district: 'Khordha', state: 'Odisha',
    source_url: source, action: 'Follow the district health advisory.' });
  assert.equal((await sendHealthNotices('outbreak')).sent, 1);
  assert.equal((await sendHealthNotices('outbreak')).sent, 0);
  assert.equal(sent[2].to, user.phone_number);
  assert.ok(sent[2].text.body.includes(source));
});
