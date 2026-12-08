import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import app, { verifyMetaSignature, getEnvSummary } from '../index.js';
import { translations, getTranslatedText } from '../onboarding.js';
import { mapLanguageCode, parseNominatimResult, parseDataUri, getGeminiAnalysis, splitTextForMyMemory } from '../services.js';

describe('Translations & WhatsApp UI Compliance', () => {
  const supportedLangs = ['en', 'hi', 'bn', 'te', 'ta', 'gu', 'mr', 'pa', 'ur'];
  const buttonKeys = ['startSetup', 'askQuestion', 'later', 'male', 'female', 'other', 'agree', 'disagree'];
  const requiredKeys = [...Object.keys(translations.en)];

  it('includes all required translation keys for every static language', () => {
    for (const lang of supportedLangs) {
      assert.ok(translations[lang], `Missing language dictionary for ${lang}`);
      for (const key of requiredKeys) {
        assert.ok(
          typeof translations[lang][key] === 'string' && translations[lang][key].length > 0,
          `Missing or empty key "${key}" in language "${lang}"`
        );
      }
    }
  });

  it('keeps all WhatsApp interactive button titles within the 20-character limit', () => {
    for (const lang of supportedLangs) {
      for (const key of buttonKeys) {
        const title = translations[lang][key];
        assert.ok(
          title.length <= 20,
          `Button title too long for WhatsApp Cloud API (${title.length} > 20): ${lang}.${key} = "${title}"`
        );
      }
    }
  });

  it('getTranslatedText falls back safely without throwing on unknown languages or literal fallbacks', () => {
    assert.equal(getTranslatedText('hi', 'welcome'), translations.hi.welcome);
    assert.equal(getTranslatedText('kn', 'welcome'), translations.en.welcome);
    assert.equal(getTranslatedText(null, 'welcome'), translations.en.welcome);
    assert.equal(getTranslatedText('hi', 'nonExistentKey', 'Fallback text'), 'Fallback text');
    assert.equal(getTranslatedText('hi', 'imageDescriptionPrompt'), translations.hi.imageDescriptionPrompt);
  });
});

describe('Services Helpers', () => {
  it('maps Manipuri code mni to mni-Mtei for Google Translate', () => {
    assert.equal(mapLanguageCode('mni'), 'mni-Mtei');
    assert.equal(mapLanguageCode('hi'), 'hi');
  });

  it('normalizes Nominatim address payloads properly', () => {
    const parsed = parseNominatimResult({
      display_name: 'Sector 22, Chandigarh, 160018, India',
      address: {
        postcode: '160018',
        state_district: 'Chandigarh',
        suburb: 'Sector 22',
        city: 'Chandigarh',
        state: 'Chandigarh',
        country: 'India'
      }
    });
    assert.deepEqual(parsed, {
      pincode: '160018',
      district: 'Chandigarh',
      subdistrict: 'Sector 22',
      city: 'Chandigarh',
      state: 'Chandigarh',
      country: 'India',
      full_address: 'Sector 22, Chandigarh, 160018, India'
    });
    assert.equal(parseNominatimResult(null), null);
  });

  it('parses Base64 image data URIs cleanly for Gemini inlineData', () => {
    const parsed = parseDataUri('data:image/jpeg;base64,abc123==');
    assert.deepEqual(parsed, { mimeType: 'image/jpeg', data: 'abc123==' });
    assert.equal(parseDataUri('not-a-data-uri'), null);
    assert.equal(parseDataUri(null), null);
  });

  it('handles missing GEMINI_API_KEY gracefully without throwing', async () => {
    const orig = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const msg = await getGeminiAnalysis('I have fever', { consent: false });
      assert.match(msg, /not configured|doctor/i);
    } finally {
      if (orig !== undefined) process.env.GEMINI_API_KEY = orig;
    }
  });

  it('splits oversized text cleanly for MyMemory translation chunks', () => {
    const short = splitTextForMyMemory('hello', 450);
    assert.deepEqual(short, ['hello']);
    const lines = Array.from({ length: 10 }, (_, i) => `Line ${i}: ` + 'a'.repeat(80)).join('\n');
    const chunks = splitTextForMyMemory(lines, 450);
    assert.ok(chunks.length > 1);
    for (const c of chunks) {
      assert.ok(c.length <= 450);
    }
  });
});

describe('Express Webhook & Security Endpoints', () => {
  let server;
  let baseUrl;
  const origVerifyToken = process.env.VERIFY_TOKEN;
  const origSecret = process.env.WHATSAPP_APP_SECRET;

  before(async () => {
    process.env.VERIFY_TOKEN = 'test_verify_token_123';
    delete process.env.WHATSAPP_APP_SECRET;
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (origVerifyToken !== undefined) process.env.VERIFY_TOKEN = origVerifyToken;
    else delete process.env.VERIFY_TOKEN;

    if (origSecret !== undefined) process.env.WHATSAPP_APP_SECRET = origSecret;
    else delete process.env.WHATSAPP_APP_SECRET;

    await new Promise((resolve) => server.close(resolve));
  });

  it('GET / returns service status metadata', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.status, 'running');
    assert.equal(json.endpoints.webhook, '/webhook');
  });

  it('GET /webhook verifies valid hub.verify_token and rejects invalid ones', async () => {
    const okRes = await fetch(
      `${baseUrl}/webhook?hub.mode=subscribe&hub.verify_token=test_verify_token_123&hub.challenge=CHALLENGE_OK`
    );
    assert.equal(okRes.status, 200);
    assert.equal(await okRes.text(), 'CHALLENGE_OK');

    const badRes = await fetch(
      `${baseUrl}/webhook?hub.mode=subscribe&hub.verify_token=wrong_token&hub.challenge=CHALLENGE_OK`
    );
    assert.equal(badRes.status, 403);
  });

  it('verifyMetaSignature validates HMAC SHA-256 signatures strictly', () => {
    const body = Buffer.from('{"entry":[]}');
    const secret = 'my_app_secret';
    const validSig = 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');

    assert.equal(verifyMetaSignature(body, validSig, secret), true);
    assert.equal(verifyMetaSignature(body, 'sha256=deadbeef', secret), false);
    assert.equal(verifyMetaSignature(body, undefined, secret), false);
  });

  it('POST /webhook enforces X-Hub-Signature-256 when WHATSAPP_APP_SECRET is configured', async () => {
    process.env.WHATSAPP_APP_SECRET = 'secret_for_test';
    const payload = JSON.stringify({ entry: [] });
    const validSig = 'sha256=' + crypto.createHmac('sha256', 'secret_for_test').update(payload).digest('hex');

    const rejected = await fetch(`${baseUrl}/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': 'sha256=0000' },
      body: payload
    });
    assert.equal(rejected.status, 401);

    const accepted = await fetch(`${baseUrl}/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': validSig },
      body: payload
    });
    assert.equal(accepted.status, 200);
    delete process.env.WHATSAPP_APP_SECRET;
  });

  it('getEnvSummary returns boolean flags without leaking secret values', () => {
    const summary = getEnvSummary();
    for (const val of Object.values(summary)) {
      assert.equal(typeof val, 'boolean');
    }
  });

  it('GET /privacy and /terms serve HTML policy pages for Meta App Live mode', async () => {
    const pRes = await fetch(`${baseUrl}/privacy`);
    assert.equal(pRes.status, 200);
    assert.match(await pRes.text(), /SwasthyaSathi Privacy Policy/);

    const tRes = await fetch(`${baseUrl}/terms`);
    assert.equal(tRes.status, 200);
    assert.match(await tRes.text(), /SwasthyaSathi Terms of Service/);
  });
});
