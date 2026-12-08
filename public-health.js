import axios from 'axios';
import { pathToFileURL } from 'node:url';
import { getSupabaseClient, getUserByPhone, createUserForOnboarding, updateUserByPhone } from './db.js';
import { sendVoice } from './speech.js';
import { classifyMessageIntent, parseNluResponse } from './nlu.js';
import { sendText } from './whatsapp.js';
import { runWorkflowPipeline } from './workflow.js';
import { parseDataUri, downloadWhatsAppMedia } from './services.js';

export { sendVoice };

const graph = 'https://graph.facebook.com/v23.0';
const pinPattern = /^[1-9][0-9]{5}$/;
const uwin = 'https://uwin.mohfw.gov.in/';
const schedule = 'https://static.pib.gov.in/WriteReadData/specificdocs/documents/2026/mar/doc2026317827201.pdf';
const languages = { or: 'Odia', hi: 'Hindi', en: 'English' };

export function indiaDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
}

function database() {
  const db = getSupabaseClient();
  if (!db) throw new Error('Database unavailable');
  return db;
}

async function checked(query) {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}

export async function findSession(pin, today = indiaDate()) {
  if (!pinPattern.test(pin)) return null;
  const rows = await checked(database().from('health_notices').select('event_date,venue,source_url')
    .eq('kind', 'session').eq('pincode', pin).gte('event_date', today)
    .order('event_date').order('id').limit(1));
  return rows[0] ?? null;
}

export function validateNotice(input, today = indiaDate()) {
  const clean = (name, limit) => typeof input?.[name] === 'string' ? input[name].trim().slice(0, limit + 1) : '';
  const kind = clean('kind', 12);
  const pincode = clean('pincode', 6);
  const district = clean('district', 80);
  const state = clean('state', 80);
  const event_date = clean('event_date', 10);
  const venue = clean('venue', 150);
  const action = clean('action', 300);
  const source_url = clean('source_url', 500);
  const date = new Date(event_date);
  if (!['session', 'outbreak'].includes(kind) || !/^\d{4}-\d{2}-\d{2}$/.test(event_date)
    || !Number.isFinite(+date) || date.toISOString().slice(0, 10) !== event_date
    || !district || district.length > 80 || !state || state.length > 80
    || source_url.length > 500 || (source_url && !/^https:\/\/[^\s]+$/i.test(source_url))) return null;
  if (kind === 'session' && (!pinPattern.test(pincode) || !venue || venue.length > 150 || event_date < today)) return null;
  if (kind === 'outbreak' && (!source_url || !action || action.length > 300 || event_date > today)) return null;
  return { kind, pincode: kind === 'session' ? pincode : null, district, state, event_date,
    venue: kind === 'session' ? venue : null, action: kind === 'outbreak' ? action : null, source_url: source_url || null };
}

export async function saveNotice(notice, id) {
  const table = database().from('health_notices');
  const query = id
    ? table.update(notice).eq('id', id).eq('kind', notice.kind).eq('district', notice.district)
      .eq('state', notice.state).filter('pincode', notice.pincode ? 'eq' : 'is', notice.pincode)
    : table.insert(notice);
  return checked(query.select('id,revision').maybeSingle());
}

export function parseVoiceIntent(text) {
  const nlu = parseNluResponse(text, 'or');
  const intentToTopic = {
    vaccination_session: 'session',
    vaccination_schedule: 'schedule',
    emergency: 'urgent',
    medical_query: 'prevention',
    unknown: 'unknown'
  };
  return {
    language: Object.hasOwn(languages, nlu.language) ? nlu.language : 'or',
    topic: intentToTopic[nlu.intent] || 'unknown',
    pincode: nlu.pincode
  };
}

export function voiceReply(intent, session) {
  const messages = {
    or: {
      ask: 'ଟିକାକରଣ କେନ୍ଦ୍ର ଖୋଜିବା ପାଇଁ ଆପଣଙ୍କ ଛଅ ଅଙ୍କର ପିନକୋଡ୍ କୁହନ୍ତୁ।',
      none: 'ଏହି ପିନକୋଡ୍ ପାଇଁ କୌଣସି ନିଶ୍ଚିତ ଟିକାକରଣ ତାରିଖ ମିଳିଲା ନାହିଁ। ଆଶା କର୍ମୀଙ୍କୁ ପଚାରନ୍ତୁ।',
      session: 'ଆଗାମୀ ନିଶ୍ଚିତ ଟିକାକରଣ ସେବା',
      schedule: 'ବୟସ ଅନୁଯାୟୀ ଟିକା ସୂଚୀ ବଦଳେ। ଶିଶୁର ଟିକା କାର୍ଡ ନେଇ ଆଶା କର୍ମୀଙ୍କୁ ପଚାରନ୍ତୁ।',
      urgent: 'ଏହା ଜରୁରୀ ହୋଇପାରେ। ଏବେ ହିଁ ସ୍ଥାନୀୟ ଜରୁରୀ ସେବା କିମ୍ବା ନିକଟସ୍ଥ ଡାକ୍ତରଖାନା ସହ ଯୋଗାଯୋଗ କରନ୍ତୁ।',
      prevention: 'ଟିକାକରଣ ଓ ପ୍ରତିରୋଧ ବିଷୟରେ ସ୍ଥାନୀୟ ଆଶା କର୍ମୀଙ୍କୁ ପଚାରନ୍ତୁ।',
      unknown: 'ମୁଁ ପ୍ରଶ୍ନଟି ବୁଝିପାରିଲି ନାହିଁ। ଟିକାକରଣ ବିଷୟରେ ପୁଣି ଛୋଟ କରି କୁହନ୍ତୁ।'
    },
    hi: {
      ask: 'स्थानीय टीकाकरण सत्र खोजने के लिए छह अंकों का पिनकोड बोलें।',
      none: 'इस पिनकोड में कोई पुष्ट सत्र नहीं मिला। अपनी आशा कार्यकर्ता से पूछें।',
      session: 'अगला पुष्ट टीकाकरण सत्र',
      schedule: 'टीकाकरण की समय-सारणी उम्र पर निर्भर है। टीका कार्ड दिखाकर अपनी आशा कार्यकर्ता से पूछें।',
      urgent: 'यह आपात स्थिति हो सकती है। अभी स्थानीय आपात सेवा या नज़दीकी अस्पताल से संपर्क करें।',
      prevention: 'टीकाकरण और रोकथाम की जानकारी के लिए अपनी आशा कार्यकर्ता से पूछें।',
      unknown: 'प्रश्न समझ नहीं आया। टीकाकरण के बारे में छोटा प्रश्न दोबारा बोलें।'
    },
    en: {
      ask: 'Say your six-digit pincode so I can look up a local vaccination session.',
      none: 'No confirmed session was found for this pincode. Ask your local ASHA worker.',
      session: 'Next confirmed vaccination session',
      schedule: 'Vaccination schedules depend on age. Ask your ASHA worker to check the vaccination card.',
      urgent: 'This may be urgent. Contact local emergency services or the nearest hospital now.',
      prevention: 'Ask your local ASHA worker about vaccination and preventive health services.',
      unknown: 'I could not understand the question. Try a short question about vaccination.'
    }
  };
  const copy = messages[intent.language] ?? messages.or;
  let spoken = copy[intent.topic] ?? copy.unknown;
  let links = [];
  if (intent.topic === 'session') {
    spoken = session ? copy.session + '. ' + session.event_date + '. ' + session.venue : copy[intent.pincode ? 'none' : 'ask'];
    if (intent.pincode) links = [session?.source_url, uwin].filter(Boolean);
  } else if (intent.topic === 'schedule') {
    links = [schedule, uwin];
  }
  return { spoken, text: [spoken, ...links].join('\n') };
}

async function whatsapp(path, body) {
  const { data } = await axios.post(graph + '/' + process.env.PHONE_NUMBER_ID + '/' + path, body, {
    headers: { Authorization: 'Bearer ' + process.env.WHATSAPP_TOKEN }, timeout: 10000
  });
  return data;
}

/**
 * Compatibility adapter executing the LangGraph workflow pipeline for pre-resolved or voice intents.
 */
export async function executeIntentPipeline({
  from,
  user = null,
  nluResult,
  targetLang = 'en',
  imageBase64 = null,
  sendAudioReply = true,
  rawInputLabel = ''
}) {
  return runWorkflowPipeline({
    from,
    user,
    nluResult,
    targetLang,
    imageBase64,
    hasImage: Boolean(imageBase64),
    sendAudioReply,
    rawInputLabel
  });
}

export function matchesNotice(user, notice) {
  if (!user.health_alerts_opt_in) return false;
  if (notice.kind === 'session') return user.pincode === notice.pincode;
  const normalize = value => value?.normalize('NFKC').trim().toLowerCase();
  return Boolean(user.district && user.state && normalize(user.district) === normalize(notice.district)
    && normalize(user.state) === normalize(notice.state));
}

export function noticeParameters(notice) {
  return notice.kind === 'session'
    ? [notice.event_date, notice.venue, notice.pincode, notice.source_url || uwin]
    : [notice.district, notice.event_date, notice.action, notice.source_url];
}

export function freeReplyWindow(lastInbound, now = Date.now()) {
  const age = now - Date.parse(lastInbound);
  return age >= 0 && age < 23 * 60 * 60 * 1000;
}

export async function sendHealthNotices(kind) {
  const template = kind === 'session' ? process.env.WHATSAPP_SESSION_TEMPLATE : process.env.WHATSAPP_OUTBREAK_TEMPLATE;
  const db = database();
  const today = indiaDate();
  const start = indiaDate(new Date(Date.now() - 7 * 86400000));
  const upcoming = indiaDate(new Date(Date.now() + 3 * 86400000));
  let query = db.from('health_notices').select('*').eq('kind', kind);
  query = kind === 'session' ? query.gte('event_date', today) : query.gte('event_date', start).lte('event_date', today);
  const notices = await checked(query);
  let sent = 0;
  let failed = 0;
  for (const notice of notices) {
    let audience = db.from('users').select('id,phone_number,pincode,district,state,health_alerts_opt_in,health_last_inbound_at')
      .eq('health_alerts_opt_in', true);
    if (kind === 'session') audience = audience.eq('pincode', notice.pincode);
    const users = await checked(audience);
    for (const user of users.filter(candidate => matchesNotice(candidate, notice))) {
      if (!template && !freeReplyWindow(user.health_last_inbound_at)) continue;
      if (kind === 'session' && notice.event_date > upcoming) {
        const previous = await checked(db.from('health_notice_deliveries').select('notice_id')
          .eq('notice_id', notice.id).eq('user_id', user.id).eq('status', 'sent').limit(1));
        if (!previous.length) continue;
      }
      const delivery = { notice_id: notice.id, user_id: user.id, revision: notice.revision };
      const claim = await db.from('health_notice_deliveries').insert(delivery);
      if (claim.error?.code === '23505') continue;
      if (claim.error) throw new Error(claim.error.message);
      let response;
      try {
        const values = noticeParameters(notice);
        const headline = kind === 'session' ? 'Confirmed vaccination session' : 'District health alert';
        const payload = template ? {
          type: 'template',
          template: { name: template, language: { code: process.env.WHATSAPP_NOTICE_LANGUAGE || 'en' },
            components: [{ type: 'body', parameters: values.map(text => ({ type: 'text', text })) }] }
        } : { type: 'text', text: { body: [headline, ...values].join('\n') } };
        response = await whatsapp('messages', {
          messaging_product: 'whatsapp', to: user.phone_number, ...payload
        });
      } catch (error) {
        failed += 1;
        if (error.response?.status && error.response.status < 500) {
          await checked(db.from('health_notice_deliveries').delete().match(delivery));
        }
        continue;
      }
      await checked(db.from('health_notice_deliveries').update({
        status: 'sent', message_id: response.messages?.[0]?.id
      }).match(delivery));
      sent += 1;
    }
  }
  return { ok: failed === 0, sent, failed };
}

export async function processPublicHealthMessage(message, allowPilot = true) {
  const command = message.text?.body?.trim().toLowerCase();
  const optIn = /^alerts (on|off|[1-9][0-9]{5})$/.exec(command ?? '');
  if (message.type !== 'audio' && !optIn) return false;
  if (!allowPilot) return true;
  const sentAt = Number(message.timestamp) * 1000;
  const inboundAt = Number.isFinite(sentAt) && sentAt > 0 && sentAt <= Date.now()
    ? new Date(sentAt).toISOString() : null;
  if (optIn) {
    const user = await getUserByPhone(message.from) || await createUserForOnboarding(message.from);
    const value = optIn[1];
    if (!user || (value === 'on' && !user.pincode && !(user.state && user.district))) {
      await sendText(message.from, 'Send alerts followed by your six-digit pincode to subscribe.');
      return true;
    }
    const updates = { health_alerts_opt_in: value !== 'off' };
    if (inboundAt) updates.health_last_inbound_at = inboundAt;
    if (pinPattern.test(value) && value !== user.pincode) {
      Object.assign(updates, { pincode: value, district: null, state: null });
    }
    const saved = await updateUserByPhone(message.from, updates);
    await sendText(message.from, !saved ? 'Could not update alerts. Please try again.'
      : updates.health_alerts_opt_in ? 'Subscribed to local health alerts. Send alerts off to unsubscribe.' : 'Local health alerts are off.');
    return true;
  }

  try {
    const media = parseDataUri(await downloadWhatsAppMedia(message.audio?.id, 'audio'));
    if (!media) throw new Error('Audio unavailable');

    const user = await getUserByPhone(message.from);
    if (inboundAt && user?.health_alerts_opt_in && Date.parse(inboundAt) > (Date.parse(user.health_last_inbound_at) || 0)) {
      await updateUserByPhone(message.from, { health_last_inbound_at: inboundAt });
    }

    const defaultLang = user?.native_language || 'or';
    const nluResult = await classifyMessageIntent({ audioDataUri: media, defaultLanguage: defaultLang });
    const targetLang = user?.native_language || nluResult.language || 'or';

    await runWorkflowPipeline({
      from: message.from,
      user,
      audioDataUri: media,
      nluResult,
      targetLang,
      sendAudioReply: true,
      rawInputLabel: nluResult.query || '[Voice message]'
    });
  } catch {
    await sendText(message.from, 'ଭଏସ୍ ବାର୍ତ୍ତା ଶୁଣିହେଲା ନାହିଁ। ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।\nCould not process this voice note. Please try again.');
  }
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const kind = process.argv[2];
  if (!['session', 'outbreak'].includes(kind)) {
    console.error('Specify session or outbreak.');
    process.exitCode = 1;
  } else {
    try {
      const result = await sendHealthNotices(kind);
      console.log(result);
      if (!result.ok) process.exitCode = 1;
    } catch {
      console.error('Could not dispatch health notices.');
      process.exitCode = 1;
    }
  }
}
