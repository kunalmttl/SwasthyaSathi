import 'dotenv/config';
import { getUserByPhone, createUserForOnboarding, updateUserByPhone } from './db.js';
import {
  handleChatInteractiveReply,
  handleChatLocationReply,
  processChatMessage
} from './chat.js';
import { classifyDeterministicRules, classifyMessageIntent } from './nlu.js';
import { getAddressFromCoords } from './services.js';
import { runWorkflowPipeline } from './workflow.js';
import {
  getTranslatedText,
  sendConsentButtons,
  sendGenderButtons,
  sendLanguageListPage1,
  sendLanguageListPage2,
  sendLanguageListPage3,
  sendLocationRequest,
  sendMainMenu,
  sendStartButtons,
  sendText
} from './whatsapp.js';

export * from './whatsapp.js';

const POST_ONBOARDING_STEPS = new Set([
  'done',
  'awaiting_prescription',
  'awaiting_hospital_location',
  'awaiting_vaccine_location',
  'settings_language',
  'settings_location'
]);

const ONBOARDING_MENU_IDS = new Set([
  'menu_medical',
  'menu_prescription',
  'menu_hospitals',
  'menu_vaccine_session',
  'menu_vaccine_schedule',
  'menu_asha',
  'menu_settings',
  'settings_change_language',
  'settings_update_location',
  'settings_toggle_alerts',
  'settings_restart_onboarding',
  'settings_delete_profile'
]);

export async function processOnboardingMessage(rawMessage) {
  const from = rawMessage?.from;
  if (!from) return;

  let user = await getUserByPhone(from);
  const msgType = rawMessage.type;

  // Handle brand-new users intelligently without dead-ending actionable queries, images, locations, or menus
  if (!user) {
    user = await createUserForOnboarding(from);
    if (!user) {
      console.error(`Failed to initialize user record for ${from}; database may be unavailable.`);
      return;
    }

    if (msgType === 'location' && rawMessage.location) {
      await handleChatLocationReply(user, from, rawMessage.location);
      return;
    }
    if (msgType === 'interactive') {
      const id = rawMessage.interactive?.list_reply?.id || rawMessage.interactive?.button_reply?.id;
      if (ONBOARDING_MENU_IDS.has(id)) {
        await handleChatInteractiveReply(user, from, rawMessage.interactive);
        return;
      }
    }
    if (msgType === 'image') {
      await handleImageMessage(user, from, rawMessage.image);
      return;
    }
    if (msgType === 'text') {
      const firstText = rawMessage.text?.body?.trim() || '';
      const fast = classifyDeterministicRules({ text: firstText, defaultLanguage: 'en' });
      const nlu = fast || await classifyMessageIntent({ text: firstText, defaultLanguage: 'en' });
      if (nlu.intent !== 'greeting' && nlu.intent !== 'unknown') {
        const quickUser = (await updateUserByPhone(from, {
          native_language: nlu.language || 'en',
          onboarding_step: 'done',
          verified: true
        })) || { ...user, native_language: nlu.language || 'en', onboarding_step: 'done', verified: true };
        await runWorkflowPipeline({
          from,
          user: quickUser,
          text: firstText,
          nluResult: nlu,
          targetLang: quickUser.native_language || nlu.language || 'en',
          sendAudioReply: true,
          rawInputLabel: firstText
        });
        return;
      }
    }

    await sendStartButtons(from);
    return;
  }

  // Already onboarded or in a post-onboarding follow-up sub-state
  if (POST_ONBOARDING_STEPS.has(user.onboarding_step) || user.verified) {
    if (msgType === 'image') {
      const caption = rawMessage.image?.caption?.trim() || '';
      if (caption || user.onboarding_step === 'awaiting_prescription') {
        await processChatMessage({
          ...rawMessage,
          text: { body: caption },
          _directImageMediaId: rawMessage.image.id
        });
        return;
      }
      await handleImageMessage(user, from, rawMessage.image);
      return;
    }
    await processChatMessage(rawMessage);
    return;
  }

  if (msgType === 'image') {
    await handleImageMessage(user, from, rawMessage.image);
    return;
  }

  try {
    if (msgType === 'interactive') {
      const interactive = rawMessage.interactive;
      const listId = interactive?.list_reply?.id;
      const btnId = interactive?.button_reply?.id;
      if (ONBOARDING_MENU_IDS.has(listId) || ONBOARDING_MENU_IDS.has(btnId)) {
        await handleChatInteractiveReply(user, from, interactive);
        return;
      }
      if (interactive.type === 'button_reply') {
        await handleButtonReply(user, from, interactive.button_reply.id);
      } else if (interactive.type === 'list_reply') {
        await handleListReply(user, from, interactive.list_reply.id);
      } else {
        await sendText(from, getTranslatedText(user.native_language, 'gotIt'));
      }
    } else if (msgType === 'text') {
      const text = rawMessage.text?.body?.trim() || '';
      await handleTextReply(user, from, text);
    } else if (msgType === 'location' && rawMessage.location) {
      await handleLocationReply(user, from, rawMessage.location.latitude, rawMessage.location.longitude);
    } else {
      await sendText(from, getTranslatedText(user.native_language, 'messageNotSupported'));
      await sendMainMenu(from, user.native_language || 'en');
    }
  } catch (err) {
    console.error('processOnboardingMessage error', err);
  }
}

async function handleLocationReply(user, from, latitude, longitude) {
  const userLang = user.native_language || 'en';
  if (user.onboarding_step === 'location') {
    console.log(`Received location from ${from}: Lat=${latitude}, Long=${longitude}`);
    const locationDetails = await getAddressFromCoords(latitude, longitude);
    const updates = {
      latitude,
      longitude,
      onboarding_step: 'conditions'
    };
    if (locationDetails) {
      updates.pincode = locationDetails.pincode || null;
      updates.district = locationDetails.district || null;
      updates.subdistrict = locationDetails.subdistrict || null;
      updates.city = locationDetails.city || null;
      updates.state = locationDetails.state || null;
    }
    await updateUserByPhone(from, updates);
    await sendText(from, getTranslatedText(userLang, 'conditionsPrompt'));
  } else {
    await handleChatLocationReply(user, from, { latitude, longitude });
  }
}

async function handleButtonReply(user, from, btnId) {
  const userLang = user.native_language;
  switch (btnId) {
    case 'start_setup':
      await updateUserByPhone(from, { onboarding_step: 'language' });
      await sendLanguageListPage1(from);
      break;
    case 'ask_question':
      await updateUserByPhone(from, {
        native_language: userLang || 'en',
        onboarding_step: 'done',
        verified: true
      });
      await sendText(from, getTranslatedText(userLang || 'en', 'skipSetup'));
      await sendMainMenu(from, userLang || 'en');
      break;
    case 'later':
      await updateUserByPhone(from, { onboarding_step: null });
      await sendText(from, getTranslatedText(userLang, 'laterMessage'));
      break;
    case 'gender_m':
    case 'gender_f':
    case 'gender_o': {
      const gender = btnId === 'gender_m' ? 'Male' : (btnId === 'gender_f' ? 'Female' : 'Other');
      await updateUserByPhone(from, { gender, onboarding_step: 'location' });
      await sendLocationRequest(from, userLang);
      break;
    }
    case 'consent_yes':
      await updateUserByPhone(from, { consent: true, onboarding_step: 'done', verified: true });
      await sendText(from, getTranslatedText(userLang, 'setupComplete'));
      await sendMainMenu(from, userLang || 'en');
      break;
    case 'consent_no':
      await updateUserByPhone(from, { consent: false, onboarding_step: 'done', verified: false });
      await sendText(from, getTranslatedText(userLang, 'noConsent'));
      await sendMainMenu(from, userLang || 'en');
      break;
    default:
      await sendText(from, getTranslatedText(userLang, 'nextStep'));
      break;
  }
}

async function handleListReply(user, from, listId) {
  if (user.onboarding_step === 'language') {
    if (listId === 'lang_page_2') {
      await sendLanguageListPage2(from);
      return;
    }
    if (listId === 'lang_page_3') {
      await sendLanguageListPage3(from);
      return;
    }
    await updateUserByPhone(from, { native_language: listId, onboarding_step: 'name' });
    await sendText(from, getTranslatedText(listId, 'namePrompt'));
  } else {
    const userLang = user.native_language || 'en';
    await sendText(from, getTranslatedText(userLang, 'selectionReceived'));
    await sendMainMenu(from, userLang);
  }
}

async function handleTextReply(user, from, text) {
  const step = user.onboarding_step;
  const userLang = user.native_language || 'en';

  // Safety & menu escape hatch during onboarding so urgent or settings requests never dead-end
  const rule = classifyDeterministicRules({ text, defaultLanguage: userLang });
  if (rule && (rule.intent === 'emergency' || rule.intent === 'onboarding_settings' || rule.intent === 'asha_handoff')) {
    await runWorkflowPipeline({
      from,
      user,
      text,
      nluResult: rule,
      targetLang: userLang,
      sendAudioReply: true,
      rawInputLabel: text
    });
    return;
  }

  if (!step || step === 'start') {
    const nlu = rule || await classifyMessageIntent({ text, defaultLanguage: userLang });
    if (nlu.intent !== 'greeting' && nlu.intent !== 'unknown') {
      const quickUser = (await updateUserByPhone(from, {
        native_language: user.native_language || nlu.language || 'en',
        onboarding_step: 'done',
        verified: true
      })) || { ...user, native_language: user.native_language || nlu.language || 'en', onboarding_step: 'done', verified: true };
      await runWorkflowPipeline({
        from,
        user: quickUser,
        text,
        nluResult: nlu,
        targetLang: quickUser.native_language,
        sendAudioReply: true,
        rawInputLabel: text
      });
      return;
    }
    await updateUserByPhone(from, { onboarding_step: 'start' });
    await sendStartButtons(from);
    return;
  }

  if (step === 'language') {
    await sendLanguageListPage1(from);
    return;
  }
  if (step === 'name') {
    await updateUserByPhone(from, { full_name: text, onboarding_step: 'age' });
    await sendText(from, getTranslatedText(userLang, 'agePrompt'));
    return;
  }
  if (step === 'age') {
    const age = parseInt(text, 10);
    if (!age || age <= 0 || age > 120) {
      await sendText(from, getTranslatedText(userLang, 'invalidAge'));
      return;
    }
    await updateUserByPhone(from, { age, onboarding_step: 'gender' });
    await sendGenderButtons(from, userLang);
    return;
  }
  if (step === 'gender') {
    await sendGenderButtons(from, userLang);
    return;
  }
  if (step === 'location') {
    let updates = {};
    if (/^\d{6}$/.test(text)) {
      updates = { pincode: text };
    } else {
      const parts = text.split(',').map(s => s.trim());
      updates.city = parts[0] || null;
      updates.state = parts[1] || null;
    }
    updates.onboarding_step = 'conditions';
    await updateUserByPhone(from, updates);
    await sendText(from, getTranslatedText(userLang, 'conditionsPrompt'));
    return;
  }
  if (step === 'conditions') {
    const lowerText = text.toLowerCase();
    const noneKeywords = ['none', 'कोई नहीं', 'কোনোটি নয়', 'ఏవీ లేవు', 'எதுவும் இல்லை', 'કોઈ નહીં', 'कोणतेही नाही', 'ਕੋਈ ਨਹੀਂ', 'کوئی نہیں'];
    const cond = noneKeywords.includes(lowerText) ? [] : text.split(',').map(s => s.trim());
    await updateUserByPhone(from, { chronic_conditions: cond, onboarding_step: 'consent' });
    await sendConsentButtons(from, userLang);
    return;
  }
  if (step === 'consent') {
    await sendConsentButtons(from, userLang);
    return;
  }

  await sendText(from, getTranslatedText(userLang, 'nextStep'));
  await sendMainMenu(from, userLang);
}

/**
 * Handles an incoming image message when no caption or prior prescription prompt is set.
 */
async function handleImageMessage(user, from, imageObject) {
  const mediaId = imageObject?.id;
  const userLang = user.native_language || 'en';

  if (!mediaId) {
    await sendText(from, getTranslatedText(userLang, 'messageNotSupported'));
    return;
  }

  console.log(`Received image from ${from} with Media ID: ${mediaId}`);

  if (imageObject?.caption?.trim() || user.onboarding_step === 'awaiting_prescription') {
    const updated = (await updateUserByPhone(from, {
      native_language: userLang,
      onboarding_step: 'done',
      verified: true
    })) || { ...user, native_language: userLang, onboarding_step: 'done', verified: true };
    await processChatMessage({
      from,
      type: 'image',
      image: imageObject,
      text: { body: imageObject?.caption?.trim() || 'Analyze this uploaded prescription or medical report.' },
      _directImageMediaId: mediaId
    });
    return updated;
  }

  if (user.onboarding_step !== 'done' && !user.verified) {
    await updateUserByPhone(from, {
      native_language: userLang,
      onboarding_step: 'done',
      verified: true,
      pending_media_id: mediaId
    });
  } else {
    await updateUserByPhone(from, { pending_media_id: mediaId });
  }

  const promptText = getTranslatedText(userLang, 'imageDescriptionPrompt');
  await sendText(from, promptText);
}
