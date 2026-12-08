// chat.js
import 'dotenv/config';
import { getUserByPhone, updateUserByPhone } from './db.js';
import {
  LANGUAGE_NAMES,
  getAddressFromCoords,
  getImageAsBase64,
  translateText
} from './services.js';
import { classifyMessageIntent, extractPincode } from './nlu.js';
import { runWorkflowPipeline } from './workflow.js';
import {
  getTranslatedText,
  sendLanguageListPage1,
  sendLanguageListPage2,
  sendLanguageListPage3,
  sendMainMenu,
  sendText
} from './whatsapp.js';

const LONG_RUNNING_INTENTS = new Set([
  'medical_query',
  'prescription_analysis',
  'nearby_hospitals',
  'vaccination_session'
]);

/**
 * Shared handler for post-onboarding & menu/settings interactive replies.
 * Returns true if the interactive ID matched a known action/menu selection.
 */
export async function handleChatInteractiveReply(user, from, interactive) {
  const userLang = user?.native_language || 'en';
  const listReply = interactive?.list_reply;
  const btnReply = interactive?.button_reply;

  if (listReply) {
    const { id, title, description } = listReply;
    if (id?.startsWith('vaccine_center_')) {
      const msg = `💉 *${title}*\n${description || ''}\n\nPlease visit or call this center during the listed hours with a valid photo ID.`.trim();
      await sendText(from, await translateText(msg, 'en', userLang));
      return true;
    }
    if (id?.startsWith('outbreak_alert_')) {
      const msg = `🚨 *${title}*\n${description || ''}\n\nMonitor symptoms closely, stay hydrated, and seek local clinic guidance if you feel unwell.`.trim();
      await sendText(from, await translateText(msg, 'en', userLang));
      return true;
    }
    if (id === 'lang_page_2') {
      await sendLanguageListPage2(from);
      return true;
    }
    if (id === 'lang_page_3') {
      await sendLanguageListPage3(from);
      return true;
    }
    if (user?.onboarding_step === 'settings_language' && Object.hasOwn(LANGUAGE_NAMES, id)) {
      await runWorkflowPipeline({
        from,
        user,
        nluResult: {
          intent: 'onboarding_settings',
          confidence: 1,
          language: id,
          pincode: '',
          locationQuery: '',
          settingsAction: 'change_language',
          requestedLanguage: id,
          query: `change language to ${id}`,
          source: 'interactive'
        },
        targetLang: id,
        sendAudioReply: true
      });
      return true;
    }

    const menuRoutes = {
      menu_medical: async () => {
        const msg = await translateText(
          '🩺 Please type or send a voice note describing your symptoms, duration, or health question.',
          'en',
          userLang
        );
        await sendText(from, msg);
      },
      menu_prescription: async () => runWorkflowPipeline({
        from,
        user,
        nluResult: {
          intent: 'prescription_analysis',
          confidence: 1,
          language: userLang,
          pincode: '',
          locationQuery: '',
          settingsAction: '',
          requestedLanguage: '',
          query: 'analyze prescription',
          source: 'interactive'
        },
        targetLang: userLang,
        sendAudioReply: true
      }),
      menu_hospitals: async () => runWorkflowPipeline({
        from,
        user,
        nluResult: {
          intent: 'nearby_hospitals',
          confidence: 1,
          language: userLang,
          pincode: user?.pincode || '',
          locationQuery: '',
          settingsAction: '',
          requestedLanguage: '',
          query: 'nearby hospitals',
          source: 'interactive'
        },
        targetLang: userLang,
        sendAudioReply: true
      }),
      menu_vaccine_session: async () => runWorkflowPipeline({
        from,
        user,
        nluResult: {
          intent: 'vaccination_session',
          confidence: 1,
          language: userLang,
          pincode: user?.pincode || '',
          locationQuery: '',
          settingsAction: '',
          requestedLanguage: '',
          query: 'vaccination session',
          source: 'interactive'
        },
        targetLang: userLang,
        sendAudioReply: true
      }),
      menu_vaccine_schedule: async () => runWorkflowPipeline({
        from,
        user,
        nluResult: {
          intent: 'vaccination_schedule',
          confidence: 1,
          language: userLang,
          pincode: '',
          locationQuery: '',
          settingsAction: '',
          requestedLanguage: '',
          query: 'vaccination schedule',
          source: 'interactive'
        },
        targetLang: userLang,
        sendAudioReply: true
      }),
      menu_asha: async () => runWorkflowPipeline({
        from,
        user,
        nluResult: {
          intent: 'asha_handoff',
          confidence: 1,
          language: userLang,
          pincode: user?.pincode || '',
          locationQuery: '',
          settingsAction: '',
          requestedLanguage: '',
          query: 'talk to asha worker',
          source: 'interactive'
        },
        targetLang: userLang,
        sendAudioReply: true
      }),
      menu_settings: async () => runWorkflowPipeline({
        from,
        user,
        nluResult: {
          intent: 'onboarding_settings',
          confidence: 1,
          language: userLang,
          pincode: '',
          locationQuery: '',
          settingsAction: 'open_menu',
          requestedLanguage: '',
          query: 'settings',
          source: 'interactive'
        },
        targetLang: userLang,
        sendAudioReply: true
      }),
      settings_change_language: async () => runWorkflowPipeline({
        from,
        user,
        nluResult: {
          intent: 'onboarding_settings',
          confidence: 1,
          language: userLang,
          pincode: '',
          locationQuery: '',
          settingsAction: 'change_language',
          requestedLanguage: '',
          query: 'change language',
          source: 'interactive'
        },
        targetLang: userLang,
        sendAudioReply: false
      }),
      settings_update_location: async () => runWorkflowPipeline({
        from,
        user,
        nluResult: {
          intent: 'onboarding_settings',
          confidence: 1,
          language: userLang,
          pincode: '',
          locationQuery: '',
          settingsAction: 'update_location',
          requestedLanguage: '',
          query: 'update location',
          source: 'interactive'
        },
        targetLang: userLang,
        sendAudioReply: false
      }),
      settings_toggle_alerts: async () => runWorkflowPipeline({
        from,
        user,
        rawText: user?.health_alerts_opt_in ? 'turn off alerts' : 'turn on alerts',
        nluResult: {
          intent: 'onboarding_settings',
          confidence: 1,
          language: userLang,
          pincode: user?.pincode || '',
          locationQuery: '',
          settingsAction: 'toggle_alerts',
          requestedLanguage: '',
          query: user?.health_alerts_opt_in ? 'turn off alerts' : 'turn on alerts',
          source: 'interactive'
        },
        targetLang: userLang,
        sendAudioReply: true
      }),
      settings_restart_onboarding: async () => runWorkflowPipeline({
        from,
        user,
        nluResult: {
          intent: 'onboarding_settings',
          confidence: 1,
          language: userLang,
          pincode: '',
          locationQuery: '',
          settingsAction: 'restart_onboarding',
          requestedLanguage: '',
          query: 'restart onboarding',
          source: 'interactive'
        },
        targetLang: userLang,
        sendAudioReply: false
      }),
      settings_delete_profile: async () => runWorkflowPipeline({
        from,
        user,
        nluResult: {
          intent: 'onboarding_settings',
          confidence: 1,
          language: userLang,
          pincode: '',
          locationQuery: '',
          settingsAction: 'delete_profile',
          requestedLanguage: '',
          query: 'reset profile',
          source: 'interactive'
        },
        targetLang: userLang,
        sendAudioReply: true
      })
    };

    if (menuRoutes[id]) {
      await menuRoutes[id]();
      return true;
    }

    await sendText(from, getTranslatedText(userLang, 'selectionReceived'));
    await sendMainMenu(from, userLang);
    return true;
  }

  if (btnReply) {
    await sendText(from, getTranslatedText(userLang, 'gotIt'));
    await sendMainMenu(from, userLang);
    return true;
  }

  return false;
}

/**
 * Shared handler when a user shares a WhatsApp GPS location post-onboarding or after a location prompt.
 */
export async function handleChatLocationReply(user, from, location) {
  const userLang = user?.native_language || 'en';
  const previousStep = user?.onboarding_step || 'done';
  const { latitude, longitude } = location;
  const details = await getAddressFromCoords(latitude, longitude);
  const updates = {
    latitude,
    longitude,
    onboarding_step: 'done'
  };
  if (details) {
    updates.pincode = details.pincode || null;
    updates.district = details.district || null;
    updates.subdistrict = details.subdistrict || null;
    updates.city = details.city || null;
    updates.state = details.state || null;
  }
  const updatedUser = (await updateUserByPhone(from, updates)) || { ...user, ...updates };

  if (previousStep === 'awaiting_hospital_location') {
    await runWorkflowPipeline({
      from,
      user: updatedUser,
      nluResult: {
        intent: 'nearby_hospitals',
        confidence: 1,
        language: userLang,
        pincode: updatedUser.pincode || '',
        locationQuery: '',
        settingsAction: '',
        requestedLanguage: '',
        query: 'nearby hospitals',
        source: 'location_followup'
      },
      targetLang: userLang,
      sendAudioReply: true
    });
    return;
  }

  if (previousStep === 'awaiting_vaccine_location' && updatedUser.pincode) {
    await runWorkflowPipeline({
      from,
      user: updatedUser,
      nluResult: {
        intent: 'vaccination_session',
        confidence: 1,
        language: userLang,
        pincode: updatedUser.pincode,
        locationQuery: '',
        settingsAction: '',
        requestedLanguage: '',
        query: `vaccination session in ${updatedUser.pincode}`,
        source: 'location_followup'
      },
      targetLang: userLang,
      sendAudioReply: true
    });
    return;
  }

  const summary = details
    ? `${getTranslatedText(userLang, 'locationReceived')} (${[details.city, details.state, details.pincode].filter(Boolean).join(', ')})`
    : getTranslatedText(userLang, 'locationReceived');
  await sendText(from, summary);
  await sendMainMenu(from, userLang);
}

/**
 * Processes messages for users who have completed onboarding (or quick-started).
 * Routes text, interactive menu clicks, locations, and images through unified LangGraph workflows with zero dead ends.
 */
export async function processChatMessage(rawMessage) {
  const from = rawMessage?.from;
  if (!from) return;

  const user = await getUserByPhone(from);
  if (!user) {
    console.error(`Could not find user profile for ${from}`);
    await sendText(from, 'Sorry, I could not find your profile. Please send any message to restart setup.');
    return;
  }

  const userLang = user.native_language || 'en';

  const sentAt = Number(rawMessage.timestamp) * 1000;
  if (user.health_alerts_opt_in && Number.isFinite(sentAt) && sentAt > 0 && sentAt <= Date.now()) {
    const inboundIso = new Date(sentAt).toISOString();
    if (Date.parse(inboundIso) > (Date.parse(user.health_last_inbound_at) || 0)) {
      await updateUserByPhone(from, { health_last_inbound_at: inboundIso });
    }
  }

  if (rawMessage.type === 'location' && rawMessage.location) {
    await handleChatLocationReply(user, from, rawMessage.location);
    return;
  }

  if (rawMessage.type === 'interactive') {
    await handleChatInteractiveReply(user, from, rawMessage.interactive);
    return;
  }

  const userMessage = rawMessage.text?.body?.trim() || '';

  // Support waiting for location/pincode text reply after update_location or hospital prompt
  if (userMessage && (user.onboarding_step === 'settings_location' || user.onboarding_step === 'awaiting_hospital_location')) {
    const pin = extractPincode(userMessage);
    const updates = pin
      ? { pincode: pin, district: null, state: null, onboarding_step: 'done' }
      : { city: userMessage.slice(0, 80), onboarding_step: 'done' };
    const updatedUser = (await updateUserByPhone(from, updates)) || { ...user, ...updates };
    if (user.onboarding_step === 'awaiting_hospital_location') {
      await runWorkflowPipeline({
        from,
        user: updatedUser,
        nluResult: {
          intent: 'nearby_hospitals',
          confidence: 1,
          language: userLang,
          pincode: pin || '',
          locationQuery: pin ? '' : userMessage,
          settingsAction: '',
          requestedLanguage: '',
          query: userMessage,
          source: 'location_followup'
        },
        targetLang: userLang,
        sendAudioReply: true
      });
      return;
    }
    const savedMsg = await translateText(
      `📍 Saved location update (${pin || userMessage}). You can ask for nearby hospitals or health guidance anytime.`,
      'en',
      userLang
    );
    await sendText(from, savedMsg);
    await sendMainMenu(from, userLang);
    return;
  }

  const mediaIdToProcess = rawMessage._directImageMediaId || user.pending_media_id;
  if (mediaIdToProcess && (userMessage || user.onboarding_step === 'awaiting_prescription')) {
    console.log(`Processing image Media ID: ${mediaIdToProcess}`);
    if (user.pending_media_id) {
      await updateUserByPhone(from, { pending_media_id: null });
    }

    const imageBase64 = await getImageAsBase64(mediaIdToProcess);
    if (!imageBase64) {
      const errMsg = await translateText(
        'Sorry, there was an error processing the image you sent. Please try sending it again.',
        'en',
        userLang
      );
      await sendText(from, errMsg);
      return;
    }

    const effectiveText = userMessage || 'Analyze this uploaded medical prescription or report.';
    await runAnalysisPipeline(user, effectiveText, imageBase64);
    return;
  }

  if (!userMessage) {
    const hint = await translateText(
      'I received that message. Please send text, a voice note, an image, or pick an option below:',
      'en',
      userLang
    );
    await sendText(from, hint);
    await sendMainMenu(from, userLang);
    return;
  }

  await runAnalysisPipeline(user, userMessage, null);
}

/**
 * Classifies text/image queries via the hybrid NLU engine and executes the zero-dead-end LangGraph workflow.
 */
export async function runAnalysisPipeline(user, userMessage, imageBase64 = null) {
  const from = user.phone_number;
  const userLang = user.native_language || 'en';
  const hasImage = Boolean(imageBase64);

  try {
    const nluResult = await classifyMessageIntent({
      text: userMessage,
      hasImage,
      defaultLanguage: userLang,
      pendingStep: user.onboarding_step || ''
    });
    console.log(`[User: ${from}] NLU Intent:`, nluResult);

    if (LONG_RUNNING_INTENTS.has(nluResult.intent) || hasImage) {
      await sendText(from, getTranslatedText(userLang, 'analyzingPrompt'));
    }

    await runWorkflowPipeline({
      from,
      user,
      text: userMessage,
      imageBase64,
      hasImage,
      nluResult,
      targetLang: userLang,
      sendAudioReply: true,
      rawInputLabel: userMessage
    });
  } catch (error) {
    console.error(`[${from}] Error in chat processing pipeline:`, error);
    const errMsg = await translateText(
      'Sorry, an unexpected error occurred. Please try asking your question again or choose an option below:',
      'en',
      userLang
    );
    await sendText(from, errMsg);
    await sendMainMenu(from, userLang);
  }
}
