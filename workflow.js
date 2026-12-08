import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import {
  deleteUserByPhone,
  getSupabaseClient,
  saveChatLog,
  updateUserByPhone
} from './db.js';
import { classifyMessageIntent } from './nlu.js';
import {
  LANGUAGE_NAMES,
  buildSpokenSummary,
  findNearbyHospitals,
  getGeminiAnalysis,
  getPrescriptionAnalysis,
  translateText
} from './services.js';
import { sendVoice } from './speech.js';
import { fetchVaccinationSessions } from './vaccination.js';
import {
  sendLanguageListPage1,
  sendLocationRequest,
  sendMainMenu,
  sendSettingsMenu,
  sendText
} from './whatsapp.js';

const PIN_PATTERN = /^[1-9][0-9]{5}$/;
const UWIN_URL = 'https://uwin.mohfw.gov.in/';
const SCHEDULE_PDF_URL = 'https://static.pib.gov.in/WriteReadData/specificdocs/documents/2026/mar/doc2026317827201.pdf';
const VOICE_PILOT_LANGUAGES = new Set(['or', 'hi', 'en']);

const PILOT_COPY = {
  or: {
    askPin: 'ଟିକାକରଣ କେନ୍ଦ୍ର ଖୋଜିବା ପାଇଁ ଆପଣଙ୍କ ଛଅ ଅଙ୍କର ପିନକୋଡ୍ କୁହନ୍ତୁ କିମ୍ବା ଲେଖନ୍ତୁ।',
    nonePin: 'ଏହି ପିନକୋଡ୍ ପାଇଁ କୌଣସି ନିଶ୍ଚିତ ଟିକାକରଣ ତାରିଖ ମିଳିଲା ନାହିଁ। ଆଶା କର୍ମୀଙ୍କୁ ପଚାରନ୍ତୁ।',
    sessionHead: 'ଆଗାମୀ ନିଶ୍ଚିତ ଟିକାକରଣ ସେବା',
    schedule: 'ବୟସ ଅନୁଯାୟୀ ଟିକା ସୂଚୀ ବଦଳେ। ଶିଶୁର ଟିକା କାର୍ଡ ନେଇ ଆଶା କର୍ମୀଙ୍କୁ ପଚାରନ୍ତୁ।',
    urgent: 'ଏହା ଜରୁରୀ ହୋଇପାରେ। ଏବେ ହିଁ ସ୍ଥାନୀୟ ଜରୁରୀ ସେବା (108 / 112) କିମ୍ବା ନିକଟସ୍ଥ ଡାକ୍ତରଖାନା ସହ ଯୋଗାଯୋଗ କରନ୍ତୁ।'
  },
  hi: {
    askPin: 'स्थानीय टीकाकरण सत्र खोजने के लिए अपना छह अंकों का पिनकोड बोलें या लिखें।',
    nonePin: 'इस पिनकोड में कोई पुष्ट सत्र नहीं मिला। अपनी आशा कार्यकर्ता से पूछें।',
    sessionHead: 'अगला पुष्ट टीकाकरण सत्र',
    schedule: 'टीकाकरण की समय-सारणी उम्र पर निर्भर है। टीका कार्ड दिखाकर अपनी आशा कार्यकर्ता से पूछें।',
    urgent: 'यह आपात स्थिति हो सकती है। अभी 108 / 112 या नज़दीकी अस्पताल से संपर्क करें।'
  },
  en: {
    askPin: 'Please share or say your six-digit pincode so I can look up local vaccination sessions.',
    nonePin: 'No confirmed session was found for this pincode. Please check with your local ASHA worker.',
    sessionHead: 'Next confirmed vaccination session',
    schedule: 'Vaccination schedules depend on age. Ask your ASHA worker to check your immunization card.',
    urgent: 'This may be a medical emergency. Call 108 (Ambulance) or 112 immediately, or visit the nearest hospital.'
  }
};

export const WORKFLOW_ROUTES = Object.freeze({
  emergency: 'emergencyNode',
  prescription_analysis: 'prescriptionNode',
  nearby_hospitals: 'hospitalsNode',
  vaccination_session: 'vaccinationSessionNode',
  vaccination_schedule: 'vaccinationScheduleNode',
  onboarding_settings: 'settingsNode',
  asha_handoff: 'ashaHandoffNode',
  greeting: 'greetingNode',
  medical_query: 'medicalQueryNode',
  unknown: 'fallbackRecoveryNode'
});

export const SwasthyaState = Annotation.Root({
  from: Annotation(),
  rawText: Annotation(),
  audioDataUri: Annotation(),
  imageBase64: Annotation(),
  hasImage: Annotation(),
  user: Annotation(),
  defaultLang: Annotation(),
  targetLang: Annotation(),
  sendAudioReply: Annotation(),
  rawInputLabel: Annotation(),
  nlu: Annotation(),
  route: Annotation(),
  responseText: Annotation(),
  responseSpoken: Annotation(),
  interactiveAction: Annotation(),
  hospitals: Annotation(),
  shouldLogChat: Annotation(),
  delivered: Annotation()
});

function indiaDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
}

function indiaDateDDMMYYYY(now = new Date()) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  })
    .format(now)
    .replace(/\//g, '-');
}

async function localizeFromEnglish(englishText, targetLang) {
  if (!targetLang || targetLang === 'en') return englishText;
  return translateText(englishText, 'en', targetLang);
}

async function safeFindNoticeSession(pincode) {
  if (!PIN_PATTERN.test(pincode || '')) return null;
  const db = getSupabaseClient();
  if (!db) return null;
  try {
    const today = indiaDate();
    const { data, error } = await db
      .from('health_notices')
      .select('event_date,venue,source_url')
      .eq('kind', 'session')
      .eq('pincode', pincode)
      .gte('event_date', today)
      .order('event_date')
      .order('id')
      .limit(1);
    if (error) return null;
    return data?.[0] ?? null;
  } catch {
    return null;
  }
}

async function formatHospitalsReply(hospitals, targetLang) {
  const spokenEn = `Nearest hospitals: ${hospitals.slice(0, 3).map((h, i) => `${i + 1}. ${h.name}, ${h.distanceKm} km away`).join('. ')}.`;
  const spoken = await localizeFromEnglish(spokenEn, targetLang);
  const header = await localizeFromEnglish('🏥 Nearby Hospitals & Clinics:', targetLang);
  const lines = hospitals.map((h, i) => `${i + 1}. *${h.name}* (${h.distanceKm} km)\n📍 ${h.address}\n🗺️ ${h.mapsUrl}`);
  return {
    spoken,
    text: `${header}\n\n${lines.join('\n\n')}`
  };
}

function extractUserLocationInputs(state) {
  const user = state.user || {};
  const nlu = state.nlu || {};
  const pincode = nlu.pincode || user.pincode || '';
  const hasCoords = Number.isFinite(Number(user.latitude)) && Number.isFinite(Number(user.longitude));
  const hasArea = Boolean(hasCoords || nlu.locationQuery || pincode || user.city || user.district || user.state);
  return {
    pincode,
    hasCoords,
    hasArea,
    queryArgs: {
      latitude: user.latitude,
      longitude: user.longitude,
      pincode,
      city: user.city,
      district: user.district,
      state: user.state,
      locationQuery: nlu.locationQuery
    }
  };
}

async function classifyNode(state) {
  const nlu = state.nlu || await classifyMessageIntent({
    text: state.rawText || '',
    audioDataUri: state.audioDataUri || null,
    hasImage: Boolean(state.imageBase64 || state.hasImage),
    defaultLanguage: state.defaultLang || state.user?.native_language || 'en',
    pendingStep: state.user?.onboarding_step || ''
  });

  const targetLang = state.targetLang || state.user?.native_language || nlu.language || state.defaultLang || 'en';
  const route = WORKFLOW_ROUTES[nlu.intent] || WORKFLOW_ROUTES.unknown;
  return { nlu, targetLang, route };
}

export function selectRoute(state) {
  return WORKFLOW_ROUTES[state.nlu?.intent] || WORKFLOW_ROUTES.unknown;
}

async function emergencyNode(state) {
  const lang = state.targetLang || 'en';
  const copy = PILOT_COPY[lang];
  const baseSpoken = copy ? copy.urgent : await localizeFromEnglish(PILOT_COPY.en.urgent, lang);
  let text = `${baseSpoken}\n📞 108 / 112`;
  let spoken = baseSpoken;
  let interactiveAction = null;
  let hospitals = [];

  const loc = extractUserLocationInputs(state);
  if (loc.hasArea) {
    const result = await findNearbyHospitals(loc.queryArgs);
    hospitals = result.hospitals || [];
    if (hospitals.length > 0) {
      const nearest = await formatHospitalsReply(hospitals.slice(0, 2), lang);
      text = `${text}\n\n${nearest.text}`;
      spoken = `${spoken} ${nearest.spoken}`;
    }
  }

  if (hospitals.length === 0) {
    if (state.user) {
      await updateUserByPhone(state.from, { onboarding_step: 'awaiting_hospital_location' });
    }
    const locHint = await localizeFromEnglish('Share your WhatsApp location now so I can find the nearest emergency hospital.', lang);
    text = `${text}\n\n${locHint}`;
    interactiveAction = 'location_request';
  }

  return { responseText: text, responseSpoken: spoken, interactiveAction, hospitals };
}

async function prescriptionNode(state) {
  const lang = state.targetLang || 'en';
  const user = state.user || {};
  const label = state.rawInputLabel || state.nlu?.query || state.rawText || '';

  if (state.imageBase64) {
    const englishQuery = state.nlu?.query || (label ? await translateText(label, lang, 'en') : 'Please analyze this prescription or report.');
    const englishAnalysis = await getPrescriptionAnalysis(englishQuery, user, state.imageBase64);
    const localized = lang === 'en' ? englishAnalysis : await translateText(englishAnalysis, 'en', lang);
    const spoken = buildSpokenSummary(localized);
    if (user.onboarding_step === 'awaiting_prescription' || user.pending_media_id) {
      await updateUserByPhone(state.from, { onboarding_step: 'done', pending_media_id: null });
    }
    return {
      responseText: localized,
      responseSpoken: spoken,
      shouldLogChat: true
    };
  }

  if (state.user) {
    await updateUserByPhone(state.from, { onboarding_step: 'awaiting_prescription' });
  }
  const askPhotoEn =
    '📸 Please send a clear photo of your prescription, medicine strip, or lab report right now. I will read and explain it in your language.';
  const localized = await localizeFromEnglish(askPhotoEn, lang);
  return {
    responseText: localized,
    responseSpoken: buildSpokenSummary(localized),
    interactiveAction: 'main_menu'
  };
}

async function hospitalsNode(state) {
  const lang = state.targetLang || 'en';
  const loc = extractUserLocationInputs(state);

  if (!loc.hasArea) {
    if (state.user) {
      await updateUserByPhone(state.from, { onboarding_step: 'awaiting_hospital_location' });
    }
    const promptMsg = await localizeFromEnglish(
      'Please share your WhatsApp location or reply with your 6-digit pincode or city name so I can find nearby hospitals.',
      lang
    );
    return {
      responseText: promptMsg,
      responseSpoken: buildSpokenSummary(promptMsg),
      interactiveAction: 'location_request',
      hospitals: []
    };
  }

  const { hospitals } = await findNearbyHospitals(loc.queryArgs);
  if (hospitals.length > 0) {
    const reply = await formatHospitalsReply(hospitals, lang);
    return {
      responseText: reply.text,
      responseSpoken: reply.spoken,
      hospitals
    };
  }

  if (state.user) {
    await updateUserByPhone(state.from, { onboarding_step: 'awaiting_hospital_location' });
  }
  const notFoundMsg = await localizeFromEnglish(
    'I could not find hospitals for that area automatically. Please tap below to share your GPS location or call 108 / 104 for nearby health center support.',
    lang
  );
  return {
    responseText: notFoundMsg,
    responseSpoken: buildSpokenSummary(notFoundMsg),
    interactiveAction: 'location_request',
    hospitals: []
  };
}

async function vaccinationSessionNode(state) {
  const lang = state.targetLang || 'en';
  const pincode = state.nlu?.pincode || state.user?.pincode || '';
  const copy = PILOT_COPY[lang];

  if (!PIN_PATTERN.test(pincode)) {
    const askText = copy ? copy.askPin : await localizeFromEnglish(PILOT_COPY.en.askPin, lang);
    return {
      responseText: askText,
      responseSpoken: askText,
      interactiveAction: 'location_request'
    };
  }

  const session = await safeFindNoticeSession(pincode);
  if (session) {
    const head = copy ? copy.sessionHead : await localizeFromEnglish(PILOT_COPY.en.sessionHead, lang);
    const spoken = `${head}. ${session.event_date}. ${session.venue}`;
    const text = [spoken, session.source_url, UWIN_URL].filter(Boolean).join('\n');
    return { responseText: text, responseSpoken: spoken };
  }

  const cowin = await fetchVaccinationSessions(pincode, indiaDateDDMMYYYY()).catch(() => null);
  if (cowin?.centers?.length) {
    const top = cowin.centers.slice(0, 3);
    const summaryEn = `Vaccination centers for pincode ${pincode} (${cowin.district}, ${cowin.state}): ` +
      top.map((c, i) => `${i + 1}. ${c.name} (${c.timing})`).join('; ');
    const spoken = await localizeFromEnglish(summaryEn, lang);
    const listText = top.map((c, i) => `${i + 1}. *${c.name}*\n📍 ${c.address}\n🕒 ${c.timing}`).join('\n\n');
    const header = await localizeFromEnglish(`💉 Vaccination Centers (${pincode})`, lang);
    return {
      responseText: `${header}\n\n${listText}\n\n${UWIN_URL}`,
      responseSpoken: spoken
    };
  }

  const noneText = copy ? copy.nonePin : await localizeFromEnglish(`No confirmed session was found for pincode ${pincode}. Please ask your local ASHA worker or check U-WIN.`, lang);
  return {
    responseText: `${noneText}\n${UWIN_URL}`,
    responseSpoken: noneText,
    interactiveAction: 'main_menu'
  };
}

async function vaccinationScheduleNode(state) {
  const lang = state.targetLang || 'en';
  const copy = PILOT_COPY[lang];
  const spoken = VOICE_PILOT_LANGUAGES.has(lang) && copy
    ? copy.schedule
    : await localizeFromEnglish(PILOT_COPY.en.schedule, lang);
  const text = `${spoken}\n${SCHEDULE_PDF_URL}\n${UWIN_URL}`;
  return { responseText: text, responseSpoken: spoken };
}

async function settingsNode(state) {
  let lang = state.targetLang || 'en';
  const nlu = state.nlu || {};
  const action = nlu.settingsAction || 'open_menu';
  const reqLang = nlu.requestedLanguage || '';
  const user = state.user;

  if (action === 'delete_profile') {
    const ok = await deleteUserByPhone(state.from);
    const enMsg = ok
      ? 'Your SwasthyaSathi profile and saved history have been deleted. Send any message anytime to start fresh.'
      : 'No saved profile was found for this number, or storage is offline. Send any message to explore SwasthyaSathi.';
    const text = await localizeFromEnglish(enMsg, lang);
    return { responseText: text, responseSpoken: buildSpokenSummary(text) };
  }

  if (action === 'change_language') {
    if (reqLang && Object.hasOwn(LANGUAGE_NAMES, reqLang)) {
      if (user) {
        await updateUserByPhone(state.from, {
          native_language: reqLang,
          onboarding_step: user.verified ? 'done' : (user.onboarding_step || 'done')
        });
      }
      lang = reqLang;
      const langName = LANGUAGE_NAMES[reqLang];
      const text = await localizeFromEnglish(
        `✅ Language updated to ${langName}. From now on, I will reply to you in ${langName} by text and voice.`,
        lang
      );
      return {
        targetLang: lang,
        responseText: text,
        responseSpoken: buildSpokenSummary(text)
      };
    }

    if (user) {
      await updateUserByPhone(state.from, { onboarding_step: 'settings_language' });
    }
    const text = await localizeFromEnglish('Please select your preferred language from the list below:', lang);
    return {
      responseText: text,
      responseSpoken: buildSpokenSummary(text),
      interactiveAction: 'language_list'
    };
  }

  if (action === 'update_location') {
    if (nlu.pincode && user) {
      await updateUserByPhone(state.from, {
        pincode: nlu.pincode,
        district: null,
        state: null,
        onboarding_step: user.verified ? 'done' : (user.onboarding_step || 'done')
      });
      const text = await localizeFromEnglish(
        `📍 Saved your pincode as ${nlu.pincode}. You can now ask for nearby hospitals or local vaccination centers anytime.`,
        lang
      );
      return { responseText: text, responseSpoken: buildSpokenSummary(text) };
    }

    if (user) {
      await updateUserByPhone(state.from, { onboarding_step: 'settings_location' });
    }
    const text = await localizeFromEnglish(
      'Tap the button below to share your WhatsApp location, or send your 6-digit pincode.',
      lang
    );
    return {
      responseText: text,
      responseSpoken: buildSpokenSummary(text),
      interactiveAction: 'location_request'
    };
  }

  if (action === 'toggle_alerts') {
    const raw = (state.rawText || nlu.query || '').toLowerCase();
    const wantsOff = /\b(off|stop|disable|unsubscribe|pause|cancel)\b/.test(raw);
    if (wantsOff) {
      if (user) await updateUserByPhone(state.from, { health_alerts_opt_in: false });
      const text = await localizeFromEnglish('🔕 Local health and outbreak alerts are now turned off. Send "alerts on" anytime to re-enable.', lang);
      return { responseText: text, responseSpoken: buildSpokenSummary(text) };
    }

    const pin = nlu.pincode || user?.pincode || '';
    const hasArea = Boolean(pin || (user?.district && user?.state));
    if (hasArea) {
      if (user) {
        const updates = { health_alerts_opt_in: true };
        if (pin && pin !== user.pincode) Object.assign(updates, { pincode: pin, district: null, state: null });
        await updateUserByPhone(state.from, updates);
      }
      const text = await localizeFromEnglish(
        `🔔 Subscribed to local vaccination and outbreak alerts${pin ? ` for pincode ${pin}` : ''}. Send "alerts off" anytime to stop.`,
        lang
      );
      return { responseText: text, responseSpoken: buildSpokenSummary(text) };
    }

    const text = await localizeFromEnglish(
      'To subscribe to local alerts, share your WhatsApp location below or send "alerts" followed by your 6-digit pincode (for example: alerts 751001).',
      lang
    );
    return {
      responseText: text,
      responseSpoken: buildSpokenSummary(text),
      interactiveAction: 'location_request'
    };
  }

  if (action === 'restart_onboarding') {
    if (user) {
      await updateUserByPhone(state.from, { onboarding_step: 'language', verified: false });
    }
    const text = await localizeFromEnglish('🔄 Restarting your SwasthyaSathi profile setup. Please choose your preferred language:', lang);
    return {
      responseText: text,
      responseSpoken: buildSpokenSummary(text),
      interactiveAction: 'language_list'
    };
  }

  // Default: open interactive Settings & Menu
  const menuIntro = await localizeFromEnglish(
    '⚙️ Here are your SwasthyaSathi settings. Tap an option below to change language, update location, manage alerts, or edit your profile:',
    lang
  );
  return {
    responseText: menuIntro,
    responseSpoken: buildSpokenSummary(menuIntro),
    interactiveAction: 'settings_menu'
  };
}

async function ashaHandoffNode(state) {
  const lang = state.targetLang || 'en';
  if (process.env.ASHA_PORTAL_ENABLED === 'true') {
    const ashaText = await localizeFromEnglish(
      '👩‍⚕️ To connect with your local ASHA health worker queue, reply *ASHA YES*. Send *BOT* anytime to return to AI guidance.',
      lang
    );
    return { responseText: ashaText, responseSpoken: buildSpokenSummary(ashaText) };
  }

  const loc = extractUserLocationInputs(state);
  let hospitals = [];
  if (loc.hasArea) {
    const res = await findNearbyHospitals(loc.queryArgs);
    hospitals = res.hospitals || [];
  }

  const baseEn =
    '📞 Direct helpline support:\n• Medical Advice Helpline: *104*\n• Emergency Ambulance: *108* / *112*\n' +
    'You can also visit your nearest Primary Health Centre (PHC) or Community Health Centre (CHC).';
  let text = await localizeFromEnglish(baseEn, lang);
  let spoken = buildSpokenSummary(text);
  let interactiveAction = null;

  if (hospitals.length > 0) {
    const formatted = await formatHospitalsReply(hospitals.slice(0, 3), lang);
    text = `${text}\n\n${formatted.text}`;
    spoken = `${spoken} ${formatted.spoken}`;
  } else {
    if (state.user) {
      await updateUserByPhone(state.from, { onboarding_step: 'awaiting_hospital_location' });
    }
    interactiveAction = 'location_request';
  }

  return { responseText: text, responseSpoken: spoken, interactiveAction, hospitals };
}

async function greetingNode(state) {
  const lang = state.targetLang || 'en';
  const msg = await localizeFromEnglish(
    'Namaste! 🙏 Welcome to SwasthyaSathi. Send a health question, prescription photo, hospital search, or vaccination query — or tap an option below:',
    lang
  );
  return {
    responseText: msg,
    responseSpoken: buildSpokenSummary(msg),
    interactiveAction: 'main_menu'
  };
}

async function medicalQueryNode(state) {
  const lang = state.targetLang || 'en';
  const label = state.rawInputLabel || state.nlu?.query || state.rawText || '';
  const englishQuery = state.nlu?.query || (label ? await translateText(label, lang, 'en') : 'General health guidance');
  const englishAnalysis = await getGeminiAnalysis(englishQuery, state.user || {}, state.imageBase64 || null);
  const localizedAnalysis = lang === 'en' ? englishAnalysis : await translateText(englishAnalysis, 'en', lang);
  return {
    responseText: localizedAnalysis,
    responseSpoken: buildSpokenSummary(localizedAnalysis),
    shouldLogChat: true
  };
}

async function fallbackRecoveryNode(state) {
  const lang = state.targetLang || 'en';
  const guidance = await localizeFromEnglish(
    'I want to make sure I route you correctly. You can ask a symptom or medicine question, send a prescription photo, find hospitals near you, check vaccination drives, or open settings below:',
    lang
  );
  return {
    responseText: guidance,
    responseSpoken: buildSpokenSummary(guidance),
    interactiveAction: 'main_menu'
  };
}

async function deliverNode(state) {
  const lang = state.targetLang || 'en';
  if (state.responseText) {
    await sendText(state.from, state.responseText);
  }

  if (state.sendAudioReply && state.responseSpoken) {
    try {
      await sendVoice(state.from, state.responseSpoken, lang);
    } catch {
      console.warn('Voice reply unavailable; text reply sent.');
    }
  }

  switch (state.interactiveAction) {
    case 'main_menu':
      await sendMainMenu(state.from, lang);
      break;
    case 'settings_menu':
      await sendSettingsMenu(state.from, lang);
      break;
    case 'language_list':
      await sendLanguageListPage1(state.from);
      break;
    case 'location_request':
      await sendLocationRequest(state.from, lang);
      break;
    default:
      break;
  }

  if (state.shouldLogChat && state.user?.id && state.user?.consent !== false) {
    await saveChatLog(
      state.user.id,
      state.rawInputLabel || state.nlu?.query || state.rawText || '[Query]',
      state.responseText
    );
  }

  return { delivered: true };
}

export function buildSwasthyaGraph() {
  const graph = new StateGraph(SwasthyaState)
    .addNode('classifyNode', classifyNode)
    .addNode('emergencyNode', emergencyNode)
    .addNode('prescriptionNode', prescriptionNode)
    .addNode('hospitalsNode', hospitalsNode)
    .addNode('vaccinationSessionNode', vaccinationSessionNode)
    .addNode('vaccinationScheduleNode', vaccinationScheduleNode)
    .addNode('settingsNode', settingsNode)
    .addNode('ashaHandoffNode', ashaHandoffNode)
    .addNode('greetingNode', greetingNode)
    .addNode('medicalQueryNode', medicalQueryNode)
    .addNode('fallbackRecoveryNode', fallbackRecoveryNode)
    .addNode('deliverNode', deliverNode)
    .addEdge(START, 'classifyNode')
    .addConditionalEdges('classifyNode', selectRoute, {
      emergencyNode: 'emergencyNode',
      prescriptionNode: 'prescriptionNode',
      hospitalsNode: 'hospitalsNode',
      vaccinationSessionNode: 'vaccinationSessionNode',
      vaccinationScheduleNode: 'vaccinationScheduleNode',
      settingsNode: 'settingsNode',
      ashaHandoffNode: 'ashaHandoffNode',
      greetingNode: 'greetingNode',
      medicalQueryNode: 'medicalQueryNode',
      fallbackRecoveryNode: 'fallbackRecoveryNode'
    });

  for (const nodeName of new Set(Object.values(WORKFLOW_ROUTES))) {
    graph.addEdge(nodeName, 'deliverNode');
  }
  graph.addEdge('deliverNode', END);
  return graph.compile();
}

export const swasthyaGraph = buildSwasthyaGraph();

/**
 * Executes the LangGraph intent-classification and zero-dead-end workflow pipeline.
 */
export async function runWorkflowPipeline({
  from,
  text = '',
  audioDataUri = null,
  imageBase64 = null,
  hasImage = false,
  user = null,
  defaultLang = 'en',
  targetLang = '',
  nluResult = null,
  sendAudioReply = true,
  rawInputLabel = ''
}) {
  const finalState = await swasthyaGraph.invoke({
    from,
    rawText: text,
    audioDataUri,
    imageBase64,
    hasImage: Boolean(imageBase64 || hasImage),
    user,
    defaultLang,
    targetLang,
    nlu: nluResult,
    sendAudioReply,
    rawInputLabel
  });

  return {
    text: finalState.responseText || '',
    spoken: finalState.responseSpoken || '',
    nlu: finalState.nlu,
    route: finalState.route,
    interactiveAction: finalState.interactiveAction || null,
    hospitals: finalState.hospitals || [],
    targetLang: finalState.targetLang || targetLang || 'en'
  };
}
