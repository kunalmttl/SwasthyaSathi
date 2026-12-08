import express from 'express';
import { fileURLToPath } from 'node:url';
import {
  createUserForOnboarding,
  deleteUserByPhone,
  getSupabaseClient,
  getUserByPhone,
  updateUserByPhone
} from './db.js';
import { downloadWhatsAppMedia, parseDataUri } from './services.js';
import { sendText } from './onboarding.js';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const outcomes = new Set(['Home visit planned', 'Referred to ANM / CHO', 'Referred to PHC', 'Guidance shared']);
const ashaHtmlPath = fileURLToPath(new URL('./asha.html', import.meta.url));
const ashaClientPath = fileURLToPath(new URL('./asha-client.js', import.meta.url));
const commands = new Map([
  ['ASHA', 'help'],
  ['ଆଶା', 'help'],
  ['ASHA YES', 'consent'],
  ['ଆଶା ହଁ', 'consent'],
  ['BOT', 'leave'],
  ['ବଟ୍', 'leave'],
  ['RESET PROFILE', 'erase']
]);

const replies = {
  consent: 'To share your new messages and pincode with a local ASHA worker, reply ASHA YES. You can return to the assistant anytime with BOT.\nଆଶା କର୍ମୀଙ୍କ ସହ କଥା ହେବାକୁ ASHA YES ପଠାନ୍ତୁ। AI ସହାୟକକୁ ଫେରିବାକୁ BOT ପଠାନ୍ତୁ।',
  queued: 'Your request is in the ASHA queue. A worker will reply here when available. For urgent help, contact local emergency services (108 / 112) or your nearest hospital. Reply BOT to return to the assistant.\nଆପଣଙ୍କ ଅନୁରୋଧ ପଠାଯାଇଛି। AI ସହାୟକକୁ ଫେରିବାକୁ BOT ପଠାନ୍ତୁ।',
  already_waiting: 'Your ASHA request is already in the queue. A worker will reply here when available. Reply BOT to return to the assistant.\nଆପଣଙ୍କ ଅନୁରୋଧ ପୂର୍ବରୁ ଅପେକ୍ଷାରେ ଅଛି। AI ସହାୟକକୁ ଫେରିବାକୁ BOT ପଠାନ୍ତୁ।',
  already_active: 'You are already connected with an ASHA worker in this chat. Send your message, voice note, or photo here, or reply BOT to return to the assistant.\nଆପଣ ପୂର୍ବରୁ ଆଶା କର୍ମୀଙ୍କ ସହ ଯୋଡ଼ି ହୋଇଛନ୍ତି। AI ସହାୟକକୁ ଫେରିବାକୁ BOT ପଠାନ୍ତୁ।',
  left: 'You are back with the SwasthyaSathi assistant.\nଆପଣ ପୁଣି SwasthyaSathi ସହାୟକଙ୍କ ସହ ଯୋଡ଼ି ହୋଇଛନ୍ତି।',
  unavailable: 'No ASHA worker is registered for your pincode. Contact your local health centre or call 104 (medical advice) / 108 (emergency) for help.\nଆପଣଙ୍କ ପିନକୋଡ୍ ପାଇଁ କୌଣସି ଆଶା କର୍ମୀ ପଞ୍ଜୀକୃତ ନାହାନ୍ତି।',
  location: 'Please share your WhatsApp location or reply with your 6-digit pincode (for example, 751001) to update your SwasthyaSathi profile, then send ASHA again.\nଆପଣଙ୍କ ଲୋକେସନ୍ କିମ୍ବା 6 ଅଙ୍କର ପିନକୋଡ୍ ପଠାନ୍ତୁ, ତାପରେ ପୁଣି ASHA ପଠାନ୍ତୁ।'
};

export function ashaEnabled() {
  return process.env.ASHA_PORTAL_ENABLED?.trim() === 'true';
}

async function checked(query) {
  const { data, error } = await query;
  if (error) throw new Error(error.code || 'Database operation failed');
  return data;
}

function formatInboundBody(message, raw) {
  if (raw) return raw;
  if (message.type === 'location' && message.location) {
    const { latitude, longitude, name, address } = message.location;
    const label = [name, address].filter(Boolean).join(', ');
    const coords = Number.isFinite(Number(latitude)) && Number.isFinite(Number(longitude))
      ? `https://maps.google.com/?q=${latitude},${longitude}`
      : '';
    return ['[Location]', label, coords].filter(Boolean).join(' ');
  }
  if (message.type === 'interactive') {
    const title = message.interactive?.button_reply?.title || message.interactive?.list_reply?.title;
    if (title) return `[Selected: ${title}]`;
  }
  return message[message.type]?.caption || '[' + (message.type || 'message') + ']';
}

async function prepareLocationStep(phone) {
  try {
    let user = await getUserByPhone(phone);
    if (!user) {
      user = await createUserForOnboarding(phone);
    }
    if (user && (!user.onboarding_step || ['start', 'done', 'awaiting_hospital_location', 'awaiting_vaccine_location'].includes(user.onboarding_step))) {
      await updateUserByPhone(phone, { onboarding_step: 'settings_location' });
    }
  } catch {
    // Best effort: never fail the ASHA reply if onboarding state update fails
  }
}

export async function routeAshaMessage(message) {
  if (!ashaEnabled()) return false;
  const db = getSupabaseClient();
  if (!db) throw new Error('Database unavailable');

  const raw = (message.text?.body || '').trim();
  const normalized = raw.replace(/\s+/g, ' ').replace(/[.!?।]+$/u, '').trim().toUpperCase();
  const interactiveId = message.type === 'interactive'
    ? (message.interactive?.list_reply?.id || message.interactive?.button_reply?.id)
    : '';
  const command = interactiveId === 'settings_delete_profile'
    ? 'erase'
    : (commands.get(normalized) ?? '');

  if (command === 'erase') {
    const erased = await deleteUserByPhone(message.from);
    await sendText(
      message.from,
      erased
        ? 'Your profile and saved conversations were erased.\nଆପଣଙ୍କ ପ୍ରୋଫାଇଲ୍ ଏବଂ ସଞ୍ଚିତ ବାର୍ତ୍ତାଳାପ ଲିଭାଯାଇଛି।'
        : 'Could not erase the profile. Please try again.'
    );
    return true;
  }

  const kind = { audio: 'audio', image: 'image', document: 'application' }[message.type] ?? null;
  const media = kind ? message[message.type]?.id : null;
  const timestamp = Number(message.timestamp) * 1000;
  const sent = timestamp > 0 && timestamp <= Date.now() ? timestamp : Date.now();
  const result = await checked(db.rpc('asha_inbound', {
    phone: message.from,
    message_id: message.id || null,
    message_body: formatInboundBody(message, raw).slice(0, 4000),
    media: media || null,
    kind,
    sent_at: new Date(sent).toISOString(),
    command
  }));

  if (result === 'location') {
    await prepareLocationStep(message.from);
  }
  if (replies[result]) await sendText(message.from, replies[result]);
  return result !== 'bot';
}

export const ashaRouter = express.Router();
ashaRouter.use((_req, res, next) => {
  if (!ashaEnabled()) return res.sendStatus(404);
  res.set({
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer'
  });
  next();
});

ashaRouter.get('/', (_req, res) => res.sendFile(ashaHtmlPath));
ashaRouter.get('/app.js', (_req, res) => res.sendFile(ashaClientPath));

ashaRouter.get('/config', (_req, res) => {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.ASHA_SUPABASE_PUBLIC_KEY?.trim();
  let publicKey = Boolean(key?.startsWith('sb_publishable_'));
  if (key && !publicKey) {
    try {
      publicKey = JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role === 'anon';
    } catch {
      publicKey = false;
    }
  }
  let validUrl = false;
  if (url) {
    try {
      const parsed = new URL(url);
      validUrl = parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      validUrl = false;
    }
  }
  if (!validUrl || !publicKey) return res.sendStatus(503);
  res.json({ url, key });
});

ashaRouter.use('/api', async (req, res, next) => {
  const match = /^Bearer (\S+)$/.exec(req.get('authorization') || '');
  if (!match) return res.sendStatus(401);
  const db = getSupabaseClient();
  if (!db) return res.sendStatus(503);
  try {
    const { data, error } = await db.auth.getUser(match[1]);
    if (error) {
      if (error.name === 'AuthRetryableFetchError' || (error.status && error.status >= 500)) {
        return res.sendStatus(503);
      }
      return res.sendStatus(401);
    }
    if (!data?.user) return res.sendStatus(401);
    const worker = await checked(db.from('asha_workers').select('id,display_name,pincodes')
      .eq('id', data.user.id).eq('enabled', true).maybeSingle());
    if (!worker) return res.sendStatus(403);
    req.worker = worker;
    req.db = db;
    next();
  } catch {
    res.sendStatus(503);
  }
});

ashaRouter.get('/api/cases', async (req, res) => {
  const { worker, db } = req;
  const columns = 'id,pincode,status,created_at,last_inbound,outcome,worker_id';
  const wait = db.from('asha_cases').select(columns).in('pincode', worker.pincodes)
    .eq('status', 'waiting').order('created_at').limit(100);
  const own = db.from('asha_cases').select(columns).in('pincode', worker.pincodes)
    .eq('worker_id', worker.id).order('created_at', { ascending: false }).limit(100);
  const [waiting, assigned] = await Promise.all([checked(wait), checked(own)]);
  res.json({ worker: worker.display_name, pincodes: worker.pincodes, cases: [...waiting, ...assigned] });
});

async function owned(req) {
  if (!uuid.test(req.params.id)) return null;
  return checked(req.db.from('asha_cases').select('id,status,last_inbound,outcome')
    .eq('id', req.params.id).eq('worker_id', req.worker.id).in('pincode', req.worker.pincodes).maybeSingle());
}

ashaRouter.get('/api/cases/:id', async (req, res) => {
  const ticket = await owned(req);
  if (!ticket) return res.sendStatus(404);
  const messages = await checked(req.db.from('asha_messages').select('id,sender,body,media_kind,delivery,created_at')
    .eq('case_id', ticket.id).order('created_at', { ascending: false }).order('id').limit(200));
  res.json({ ticket, messages: messages.reverse() });
});

ashaRouter.get('/api/cases/:id/media/:message', async (req, res) => {
  const ticket = await owned(req);
  if (!ticket || !uuid.test(req.params.message)) return res.sendStatus(404);
  const row = await checked(req.db.from('asha_messages').select('media_id,media_kind')
    .eq('case_id', ticket.id).eq('id', req.params.message).maybeSingle());
  if (!row?.media_id) return res.sendStatus(404);
  const media = parseDataUri(await downloadWhatsAppMedia(row.media_id, row.media_kind));
  if (!media || !/^(audio\/(ogg|mpeg|mp4|aac|amr|opus)|image\/(jpeg|png|webp)|application\/pdf)$/.test(media.mimeType)) return res.sendStatus(404);
  res.set('X-Content-Type-Options', 'nosniff').type(media.mimeType).send(Buffer.from(media.data, 'base64'));
});

ashaRouter.post('/api/cases/:id/:action', async (req, res) => {
  const { id, action } = req.params;
  const requestKey = req.body?.requestKey;
  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
  if (!uuid.test(id) || !uuid.test(requestKey) || !['claim', 'reply', 'close'].includes(action)
    || (action === 'reply' && (!content || content.length > 3500))
    || (action === 'close' && !outcomes.has(content))) return res.sendStatus(400);
  const result = await checked(req.db.rpc('asha_action', {
    actor: req.worker.id, ticket_id: id, action, content, request_key: requestKey
  }));
  if (result.error) return res.status(result.error === 'missing' ? 404 : result.error === 'forbidden' ? 403 : 409).json(result);
  if (!result.entry || !result.send) return res.json({ delivery: result.entry ? 'skipped' : 'duplicate' });
  const sent = await sendText(result.phone, action === 'reply' ? result.worker + ' (ASHA worker)\n' + result.body : result.body);
  const wamid = sent?.messages?.[0]?.id;
  const delivery = wamid ? 'accepted' : 'unconfirmed';
  await checked(req.db.from('asha_messages').update({ delivery, wamid: wamid || null }).eq('id', result.entry));
  res.json({ delivery });
});

ashaRouter.use((_error, _req, res, _next) => res.sendStatus(503));
