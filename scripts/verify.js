import 'dotenv/config';
import axios from 'axios';
import { getSupabaseClient } from '../db.js';
import { getAddressFromCoords, translateText } from '../services.js';
import { fetchVaccinationSessions } from '../vaccination.js';

function statusBadge(ok, optional = false) {
  if (ok) return '[PASS]';
  return optional ? '[WARN]' : '[FAIL]';
}

async function verifySupabase() {
  const client = getSupabaseClient();
  if (!client) {
    return { ok: false, message: 'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY/SUPABASE_KEY' };
  }
  const tables = [
    'users',
    'chat_history',
    'public_outbreaks',
    'health_notices',
    'health_notice_deliveries',
    'asha_workers',
    'asha_cases',
    'asha_messages'
  ];
  const missingOrFailed = [];
  for (const table of tables) {
    const { error } = await client.from(table).select('*', { head: true, count: 'exact' });
    if (error) {
      missingOrFailed.push(`${table}: ${error.message}`);
    }
  }
  if (missingOrFailed.length > 0) {
    return { ok: false, message: missingOrFailed.join(' | ') };
  }
  return { ok: true, message: `Connected; tables ${tables.join(', ')} accessible` };
}

async function verifyWhatsApp() {
  const token = process.env.WHATSAPP_TOKEN?.trim();
  const phoneId = process.env.PHONE_NUMBER_ID?.trim();
  if (!token || !phoneId) {
    return { ok: false, message: 'Missing WHATSAPP_TOKEN or PHONE_NUMBER_ID' };
  }
  try {
    const res = await axios.get(`https://graph.facebook.com/v23.0/${phoneId}`, {
      params: { fields: 'id,display_phone_number,verified_name,status' },
      headers: { Authorization: `Bearer ${token}` },
      timeout: 10000
    });
    return {
      ok: true,
      message: `Phone ID ${res.data.id} (${res.data.display_phone_number || 'N/A'} - ${res.data.verified_name || 'Unverified'})`
    };
  } catch (err) {
    const apiErr = err.response?.data?.error;
    let extra = '';
    try {
      const dbg = await axios.get('https://graph.facebook.com/v23.0/debug_token', {
        params: { input_token: token, access_token: token },
        timeout: 8000
      });
      const scopes = dbg.data?.data?.scopes;
      if (Array.isArray(scopes)) {
        extra = ` [token scopes: ${scopes.join(', ')}; required: whatsapp_business_messaging, whatsapp_business_management]`;
      }
    } catch {
      // ignore debug_token failure
    }
    return {
      ok: false,
      message: (apiErr ? `HTTP ${err.response.status}: ${apiErr.message}` : err.message) + extra
    };
  }
}

async function verifyGemini() {
  const key = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  if (!key) return { ok: false, message: 'Missing GEMINI_API_KEY' };
  try {
    const res = await axios.post(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        contents: [{ role: 'user', parts: [{ text: 'Reply with OK only.' }] }],
        generationConfig: { maxOutputTokens: 10, temperature: 0 }
      },
      {
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
        timeout: 15000
      }
    );
    const reply = res.data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return { ok: Boolean(reply), message: `Model ${model} responded ("${reply}")` };
  } catch (err) {
    return {
      ok: false,
      message: err.response?.data?.error?.message || `HTTP ${err.response?.status || 'ERR'}: ${err.message}`
    };
  }
}

async function verifyGeminiTts() {
  const key = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_TTS_MODEL?.trim() || 'gemini-3.1-flash-tts-preview';
  if (!key) return { ok: false, message: 'Missing GEMINI_API_KEY' };
  try {
    const res = await axios.post(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        contents: [{ role: 'user', parts: [{ text: 'Read verbatim in English:\nHello' }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } }
        }
      },
      {
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
        timeout: 20000
      }
    );
    const audio = res.data?.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data)?.inlineData;
    return { ok: Boolean(audio?.data), message: audio?.data ? `Model ${model} returned PCM audio` : 'No audio returned' };
  } catch (err) {
    return {
      ok: false,
      message: err.response?.data?.error?.message || `HTTP ${err.response?.status || 'ERR'}: ${err.message}`
    };
  }
}

async function verifyPilotSecurity() {
  const hasWorkerKey = Boolean(process.env.HEALTH_WORKER_KEY?.trim());
  const hasAppSecret = Boolean((process.env.WHATSAPP_APP_SECRET || process.env.META_APP_SECRET)?.trim());
  const parts = [
    `HEALTH_WORKER_KEY=${hasWorkerKey ? 'set' : 'missing'}`,
    `WHATSAPP_APP_SECRET=${hasAppSecret ? 'set' : 'missing (required on Vercel for voice & alerts)'}`
  ];
  return { ok: hasWorkerKey && hasAppSecret, message: parts.join(', ') };
}

async function verifyAshaPortal() {
  const enabled = process.env.ASHA_PORTAL_ENABLED?.trim() === 'true';
  const pubKey = process.env.ASHA_SUPABASE_PUBLIC_KEY?.trim();
  const hasAppSecret = Boolean((process.env.WHATSAPP_APP_SECRET || process.env.META_APP_SECRET)?.trim());
  let validPubKey = Boolean(pubKey?.startsWith('sb_publishable_'));
  if (pubKey && !validPubKey) {
    try {
      validPubKey = JSON.parse(Buffer.from(pubKey.split('.')[1], 'base64url')).role === 'anon';
    } catch {
      validPubKey = false;
    }
  }
  const client = getSupabaseClient();
  let workerCount = 0;
  if (client) {
    const { count, error } = await client.from('asha_workers').select('*', { head: true, count: 'exact' }).eq('enabled', true);
    if (!error) workerCount = count || 0;
  }
  const ok = enabled && validPubKey && hasAppSecret && workerCount > 0;
  return {
    ok,
    message: `enabled=${enabled}, publicKey=${validPubKey ? 'valid' : 'missing/invalid'}, appSecret=${hasAppSecret ? 'set' : 'missing'}, enabledWorkers=${workerCount}`
  };
}

async function verifyOpenCage() {
  const key = process.env.OPENCAGEDATA_API?.trim();
  if (!key) return { ok: false, message: 'OPENCAGEDATA_API not set (Nominatim fallback active)' };
  try {
    const res = await axios.get(`https://api.opencagedata.com/geocode/v1/json?q=30.7333+76.7794&key=${key}`, {
      timeout: 10000
    });
    if (res.data?.results?.length > 0) {
      return { ok: true, message: `Key valid (${res.data.rate?.remaining ?? '?'} requests remaining today)` };
    }
    return { ok: false, message: 'OpenCage returned empty results' };
  } catch (err) {
    return {
      ok: false,
      message: `HTTP ${err.response?.status || 'ERR'}: ${err.response?.data?.status?.message || err.message} (Nominatim fallback active)`
    };
  }
}

async function verifyGeocodingFallback() {
  const details = await getAddressFromCoords(30.7333, 76.7794);
  if (details && (details.pincode || details.city || details.state)) {
    return {
      ok: true,
      message: `Resolved coords -> ${details.city || details.district}, ${details.state} (${details.pincode})`
    };
  }
  return { ok: false, message: 'Reverse geocoding failed across OpenCage and Nominatim' };
}

async function verifyTranslate() {
  const translated = await translateText('Hello, I have fever', 'en', 'hi');
  if (translated && translated !== 'Hello, I have fever') {
    return { ok: true, message: `en -> hi succeeded ("${translated}")` };
  }
  return { ok: false, message: 'Translation returned unchanged text (rate-limited or unavailable)' };
}

async function verifyCowin() {
  const today = new Date()
    .toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' })
    .replace(/\//g, '-');
  const session = await fetchVaccinationSessions('110001', today);
  if (session && session.centers?.length > 0) {
    return {
      ok: true,
      message: `CoWIN v5 active: ${session.centers.length} center(s) found for 110001 on ${today}`
    };
  }
  return { ok: false, message: `No centers or failed request for 110001 on ${today}` };
}

async function verifyTextBee() {
  const apiKey = process.env.TEXTBEE_API?.trim();
  const deviceId = process.env.DEVICE_ID?.trim();
  if (!apiKey || !deviceId) {
    return { ok: false, message: 'Not configured (optional)' };
  }
  try {
    const res = await axios.get(`https://api.textbee.dev/api/v1/gateway/devices/${deviceId}`, {
      headers: { 'x-api-key': apiKey },
      timeout: 10000
    });
    const d = res.data?.data;
    return { ok: true, message: `Device online: ${d?.brand} ${d?.model} (enabled=${d?.enabled})` };
  } catch (err) {
    return { ok: false, message: `HTTP ${err.response?.status || 'ERR'}: ${err.message}` };
  }
}

async function main() {
  console.log('\n=== SwasthyaSathi Live API & Integration Verification ===\n');

  const checks = [
    { name: 'Supabase DB', fn: verifySupabase, optional: false },
    { name: 'Meta WhatsApp API', fn: verifyWhatsApp, optional: false },
    { name: 'Google Gemini AI', fn: verifyGemini, optional: false },
    { name: 'Google Gemini TTS', fn: verifyGeminiTts, optional: false },
    { name: 'Pilot Security Env', fn: verifyPilotSecurity, optional: true },
    { name: 'ASHA Worker Portal', fn: verifyAshaPortal, optional: process.env.ASHA_PORTAL_ENABLED?.trim() !== 'true' },
    { name: 'OpenCage Geocoding', fn: verifyOpenCage, optional: true },
    { name: 'Effective Geocoder (OpenCage/Nominatim)', fn: verifyGeocodingFallback, optional: false },
    { name: 'Translation Service', fn: verifyTranslate, optional: false },
    { name: 'CoWIN v5 Vaccination API', fn: verifyCowin, optional: false },
    { name: 'TextBee SMS Gateway', fn: verifyTextBee, optional: true }
  ];

  let requiredFailures = 0;
  for (const check of checks) {
    const res = await check.fn();
    if (!res.ok && !check.optional) requiredFailures += 1;
    console.log(`${statusBadge(res.ok, check.optional)} ${check.name}: ${res.message}`);
  }

  console.log('\nSummary:', requiredFailures === 0 ? 'All required integrations passed!' : `${requiredFailures} required integration(s) need attention.`);
  process.exit(requiredFailures === 0 ? 0 : 1);
}

main();
