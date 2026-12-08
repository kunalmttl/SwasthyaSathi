// chat.js
import 'dotenv/config';
import { getUserByPhone, deleteUserByPhone, updateUserByPhone } from './db.js';
import { translateText, getImageAsBase64, getAddressFromCoords } from './services.js';
import { sendText, getTranslatedText } from './onboarding.js';
import { classifyMessageIntent } from './nlu.js';
import { executeIntentPipeline } from './public-health.js';

/**
 * Processes messages for users who have completed onboarding.
 * Routes text messages through unified NLU intent classification and returns text + voice in the user's DB native language.
 * @param {object} rawMessage The full message object from the webhook.
 */
export async function processChatMessage(rawMessage) {
  const from = rawMessage?.from;
  if (!from) return;

  // 1. Fetch user profile
  const user = await getUserByPhone(from);
  if (!user) {
    console.error(`Could not find user profile for ${from}`);
    await sendText(from, 'Sorry, I could not find your profile. Please send any message to restart setup.');
    return;
  }

  const userLang = user.native_language || 'en';

  // Keep WhatsApp 24h inbound window timestamp fresh if user opted into health alerts
  const sentAt = Number(rawMessage.timestamp) * 1000;
  if (user.health_alerts_opt_in && Number.isFinite(sentAt) && sentAt > 0 && sentAt <= Date.now()) {
    const inboundIso = new Date(sentAt).toISOString();
    if (Date.parse(inboundIso) > (Date.parse(user.health_last_inbound_at) || 0)) {
      await updateUserByPhone(from, { health_last_inbound_at: inboundIso });
    }
  }

  // 2. Handle post-onboarding location updates
  if (rawMessage.type === 'location' && rawMessage.location) {
    const { latitude, longitude } = rawMessage.location;
    const details = await getAddressFromCoords(latitude, longitude);
    const updates = { latitude, longitude };
    if (details) {
      updates.pincode = details.pincode || null;
      updates.district = details.district || null;
      updates.subdistrict = details.subdistrict || null;
      updates.city = details.city || null;
      updates.state = details.state || null;
    }
    await updateUserByPhone(from, updates);
    const summary = details
      ? `${getTranslatedText(userLang, 'locationReceived')} (${[details.city, details.state, details.pincode].filter(Boolean).join(', ')})`
      : getTranslatedText(userLang, 'locationReceived');
    await sendText(from, summary);
    return;
  }

  // 3. Handle interactive replies on alert lists (vaccination drives / outbreaks)
  if (rawMessage.type === 'interactive') {
    const listReply = rawMessage.interactive?.list_reply;
    const btnReply = rawMessage.interactive?.button_reply;
    if (listReply) {
      const { id, title, description } = listReply;
      if (id?.startsWith('vaccine_center_')) {
        const msg = `💉 *${title}*\n${description || ''}\n\nPlease visit or call this center during the listed hours with a valid photo ID.`.trim();
        await sendText(from, await translateText(msg, 'en', userLang));
        return;
      }
      if (id?.startsWith('outbreak_alert_')) {
        const msg = `🚨 *${title}*\n${description || ''}\n\nMonitor symptoms closely, stay hydrated, and seek local clinic guidance if you feel unwell.`.trim();
        await sendText(from, await translateText(msg, 'en', userLang));
        return;
      }
      await sendText(from, getTranslatedText(userLang, 'selectionReceived'));
      return;
    }
    if (btnReply) {
      await sendText(from, getTranslatedText(userLang, 'gotIt'));
      return;
    }
  }

  const userMessage = rawMessage.text?.body?.trim();
  if (!userMessage) {
    return;
  }

  // 4. Check for the reset command
  if (userMessage.toLowerCase() === 'reset profile') {
    console.log(`Received reset command from ${from}. Deleting profile.`);
    const success = await deleteUserByPhone(from);
    if (success) {
      await sendText(from, 'Your profile has been successfully deleted. Send any message to start the setup process again.');
    } else {
      await sendText(from, 'Sorry, there was an error trying to delete your profile.');
    }
    return;
  }

  // 5. Handle image with caption OR pending image description
  const mediaIdToProcess = rawMessage._directImageMediaId || user.pending_media_id;
  if (mediaIdToProcess) {
    console.log(`Processing text as description for Media ID: ${mediaIdToProcess}`);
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

    await runAnalysisPipeline(user, userMessage, imageBase64);
    return;
  }

  // 6. Standard text query -> Unified NLU intent classification + text & voice response pipeline
  await runAnalysisPipeline(user, userMessage, null);
}

/**
 * Runs NLU classification (or direct multimodal Gemini analysis for images)
 * and delivers both localized text (in DB native_language) and voice output.
 * @param {object} user
 * @param {string} userMessage
 * @param {string|null} imageBase64
 */
export async function runAnalysisPipeline(user, userMessage, imageBase64) {
  const from = user.phone_number;
  const userLang = user.native_language || 'en';

  await sendText(from, getTranslatedText(userLang, 'analyzingPrompt'));

  try {
    if (imageBase64) {
      const englishMessage = await translateText(userMessage, userLang, 'en');
      await executeIntentPipeline({
        from,
        user,
        nluResult: {
          intent: 'medical_query',
          language: userLang,
          pincode: user.pincode || '',
          locationQuery: '',
          query: englishMessage
        },
        targetLang: userLang,
        imageBase64,
        sendAudioReply: true,
        rawInputLabel: userMessage
      });
      return;
    }

    const nluResult = await classifyMessageIntent({
      text: userMessage,
      defaultLanguage: userLang
    });
    console.log(`[User: ${from}] NLU Intent:`, nluResult);

    await executeIntentPipeline({
      from,
      user,
      nluResult,
      targetLang: userLang,
      imageBase64: null,
      sendAudioReply: true,
      rawInputLabel: userMessage
    });
  } catch (error) {
    console.error(`[${from}] Error in chat processing pipeline:`, error);
    const errMsg = await translateText(
      'Sorry, an unexpected error occurred. Please try asking your question again.',
      'en',
      userLang
    );
    await sendText(from, errMsg);
  }
}
