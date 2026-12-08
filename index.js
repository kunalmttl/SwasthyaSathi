import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { processOnboardingMessage } from './onboarding.js';
import { checkDatabaseHealth } from './db.js';
import { processPublicHealthMessage, saveNotice, sendHealthNotices, validateNotice } from './public-health.js';
import { ashaEnabled, ashaRouter, routeAshaMessage } from './asha.js';

const app = express();

// Capture rawBody so optional Meta X-Hub-Signature-256 verification works accurately
app.use(
  express.json({
    limit: '5mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    }
  })
);
app.use('/asha', ashaRouter);

// Track recently processed WhatsApp message IDs to suppress Meta webhook retry duplicates
const processedMessageIds = new Map();
const DEDUP_TTL_MS = 5 * 60 * 1000;

function isDuplicateMessage(msgId) {
  if (!msgId) return false;
  const now = Date.now();
  const ts = processedMessageIds.get(msgId);
  if (ts !== undefined && now - ts <= DEDUP_TTL_MS) return true;
  return false;
}

function markMessageProcessed(msgId) {
  if (!msgId) return;
  const now = Date.now();
  if (processedMessageIds.size > 500) {
    for (const [id, ts] of processedMessageIds.entries()) {
      if (now - ts > DEDUP_TTL_MS) processedMessageIds.delete(id);
    }
  }
  processedMessageIds.set(msgId, now);
}

export function verifyMetaSignature(rawBody, signatureHeader, appSecret) {
  if (!appSecret) return true;
  if (!signatureHeader || !rawBody) return false;
  const expected = `sha256=${crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
  const sigBuf = Buffer.from(signatureHeader);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export function getEnvSummary() {
  return {
    VERIFY_TOKEN: Boolean(process.env.VERIFY_TOKEN),
    WHATSAPP_TOKEN: Boolean(process.env.WHATSAPP_TOKEN),
    PHONE_NUMBER_ID: Boolean(process.env.PHONE_NUMBER_ID),
    WHATSAPP_APP_SECRET: Boolean(process.env.WHATSAPP_APP_SECRET || process.env.META_APP_SECRET),
    SUPABASE_URL: Boolean(process.env.SUPABASE_URL),
    SUPABASE_KEY: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY),
    GEMINI_API_KEY: Boolean(process.env.GEMINI_API_KEY),
    OPENCAGEDATA_API: Boolean(process.env.OPENCAGEDATA_API),
    ASHA_PORTAL_ENABLED: ashaEnabled(),
    ASHA_SUPABASE_PUBLIC_KEY: Boolean(process.env.ASHA_SUPABASE_PUBLIC_KEY?.trim())
  };
}

app.get('/', (req, res) => {
  if (req.get('user-agent')?.includes('facebookexternalhit')) {
    return res.type('html').send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>SwasthyaSathi - AI Public Health Assistant</title>
  <meta property="og:type" content="website">
  <meta property="og:title" content="SwasthyaSathi - AI Public Health Assistant">
  <meta property="og:description" content="Multilingual WhatsApp healthcare assistant for rural public health awareness, symptom triage, and localized alerts.">
  <meta property="og:url" content="https://swasthyasathi-rho.vercel.app/">
</head>
<body><h1>SwasthyaSathi</h1><p>Multilingual WhatsApp public health assistant.</p></body>
</html>`);
  }
  return res.json({
    service: 'SwasthyaSathi WhatsApp Health Assistant',
    status: 'running',
    endpoints: {
      health: '/health',
      webhook: '/webhook',
      privacy: '/privacy',
      terms: '/terms',
      cronOutbreaks: '/api/cron/outbreaks',
      cronVaccinations: '/api/cron/vaccinations'
    }
  });
});

app.get('/privacy', (_req, res) => {
  res.type('html').send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>SwasthyaSathi - Privacy Policy</title>
  <meta property="og:type" content="website">
  <meta property="og:title" content="SwasthyaSathi - Privacy Policy">
  <meta property="og:description" content="Privacy Policy for SwasthyaSathi WhatsApp Public Health Assistant.">
  <meta property="og:url" content="https://swasthyasathi-rho.vercel.app/privacy">
</head>
<body style="font-family:system-ui,sans-serif;max-width:720px;margin:40px auto;padding:0 16px;line-height:1.6;">
  <h1>SwasthyaSathi Privacy Policy</h1>
  <p>SwasthyaSathi is an AI-assisted public health awareness WhatsApp assistant.</p>
  <h2>Information Collected</h2>
  <p>Only when you explicitly consent during onboarding, we store your preferred language, phone number, age, gender, approximate location (pincode/city/state), chronic conditions, and health queries to provide personalized guidance and localized vaccination/outbreak alerts.</p>
  <h2>Data Control &amp; Deletion</h2>
  <p>You may decline storage consent during onboarding or send <strong>reset profile</strong> at any time on WhatsApp to permanently erase your profile and chat history.</p>
  <p>Voice notes sent to the assistant are processed by Google Gemini. SwasthyaSathi does not store those recordings. Local alerts are optional. Send <strong>alerts off</strong> to unsubscribe.</p>
  <h2>Medical Disclaimer</h2>
  <p>SwasthyaSathi provides informational guidance only and is not a substitute for professional medical diagnosis or emergency care.</p>
</body>
</html>`);
});

app.get('/terms', (_req, res) => {
  res.type('html').send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>SwasthyaSathi - Terms of Service</title>
  <meta property="og:type" content="website">
  <meta property="og:title" content="SwasthyaSathi - Terms of Service">
  <meta property="og:description" content="Terms of Service for SwasthyaSathi WhatsApp Public Health Assistant.">
  <meta property="og:url" content="https://swasthyasathi-rho.vercel.app/terms">
</head>
<body style="font-family:system-ui,sans-serif;max-width:720px;margin:40px auto;padding:0 16px;line-height:1.6;">
  <h1>SwasthyaSathi Terms of Service</h1>
  <p>SwasthyaSathi provides automated multilingual public health information via WhatsApp. Responses are AI-generated for educational awareness and do not constitute clinical diagnosis. In a medical emergency, contact local emergency services or visit a qualified healthcare provider immediately.</p>
</body>
</html>`);
});

app.get('/health', async (_req, res) => {
  const dbHealth = await checkDatabaseHealth();
  const env = getEnvSummary();
  const coreEnvReady = env.VERIFY_TOKEN && env.WHATSAPP_TOKEN && env.PHONE_NUMBER_ID && env.SUPABASE_URL && env.SUPABASE_KEY;
  const ok = Boolean(coreEnvReady && dbHealth.ok);

  res.status(ok ? 200 : 503).json({
    ok,
    timestamp: new Date().toISOString(),
    env,
    database: dbHealth
  });
});

app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  const verifyToken = process.env.VERIFY_TOKEN;

  if (mode && token && mode === 'subscribe' && verifyToken && token === verifyToken) {
    console.log('Webhook verified!');
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
});

app.post('/webhook', async (req, res) => {
  const appSecret = (process.env.WHATSAPP_APP_SECRET || process.env.META_APP_SECRET)?.trim();
  const signature = req.get('x-hub-signature-256');
  if ((ashaEnabled() && !appSecret) || (appSecret && !verifyMetaSignature(req.rawBody, signature, appSecret))) {
    console.warn('Rejected webhook request with invalid X-Hub-Signature-256');
    return res.sendStatus(401);
  }

  try {
    const body = req.body;
    const entries = Array.isArray(body?.entry) ? body.entry : [];
    const messages = entries.flatMap(entry => Array.isArray(entry?.changes) ? entry.changes : [])
      .flatMap(change => Array.isArray(change?.value?.messages) ? change.value.messages : []);

    for (const msg of messages) {
      if (!msg?.from) continue;
      if (isDuplicateMessage(msg.id)) {
        console.log(`Skipping duplicate WhatsApp message ID: ${msg.id}`);
        continue;
      }
      if (ashaEnabled()) {
        try {
          if (await routeAshaMessage(msg)) {
            markMessageProcessed(msg.id);
            continue;
          }
        } catch {
          return res.sendStatus(503);
        }
      }
      try {
        markMessageProcessed(msg.id);
        const allowPilot = Boolean(appSecret) || (!process.env.VERCEL && process.env.NODE_ENV !== 'production');
        if (!await processPublicHealthMessage(msg, allowPilot)) await processOnboardingMessage(msg);
      } catch {
        console.error('Could not process a WhatsApp message.');
      }
    }
  } catch {
    console.error('Could not read the WhatsApp webhook payload.');
  }

  return res.sendStatus(200);
});

function isAuthorizedCron(req) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    // Allow locally in non-production unless CRON_SECRET is configured
    return !process.env.VERCEL && process.env.NODE_ENV !== 'production';
  }
  return req.get('authorization') === `Bearer ${secret}`;
}

app.get('/api/cron/outbreaks', async (req, res) => {
  if (!isAuthorizedCron(req)) return res.sendStatus(401);
  try {
    const result = await sendHealthNotices('outbreak');
    return res.status(result.ok ? 200 : 502).json(result);
  } catch (err) {
    console.error('Cron outbreaks error:', err?.message || err);
    return res.status(503).json({ ok: false, error: 'Database or dispatch failure' });
  }
});

app.get('/api/cron/vaccinations', async (req, res) => {
  if (!isAuthorizedCron(req)) return res.sendStatus(401);
  try {
    const result = await sendHealthNotices('session');
    return res.status(result.ok ? 200 : 502).json(result);
  } catch (err) {
    console.error('Cron vaccinations error:', err?.message || err);
    return res.status(503).json({ ok: false, error: 'Database or dispatch failure' });
  }
});

app.get('/health-worker', (_req, res) => {
  res.sendFile(fileURLToPath(new URL('./worker.html', import.meta.url)));
});

app.post('/api/health-notices', async (req, res) => {
  const key = process.env.HEALTH_WORKER_KEY;
  const actual = Buffer.from(req.get('authorization') || '');
  const expected = Buffer.from('Bearer ' + key);
  if (!key || actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return res.sendStatus(401);
  const notice = validateNotice(req.body);
  const id = req.body?.id;
  if (!notice || (id && (typeof id !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)))) {
    return res.sendStatus(400);
  }
  try {
    const saved = await saveNotice(notice, id);
    return saved ? res.status(id ? 200 : 201).json(saved) : res.sendStatus(404);
  } catch {
    return res.sendStatus(503);
  }
});

export default app;

const isDirectExecution = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectExecution && !process.env.VERCEL) {
  const PORT = process.env.PORT || 5000;
  const env = getEnvSummary();
  console.log('Environment readiness:', env);
  if (!env.WHATSAPP_APP_SECRET) {
    console.warn('Note: WHATSAPP_APP_SECRET not set; X-Hub-Signature-256 verification is disabled.');
  }
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}
