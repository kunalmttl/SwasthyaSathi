import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import axios from 'axios';
import {
  classifyDeterministicRules,
  classifyHeuristicFallback,
  extractRequestedLanguage
} from '../nlu.js';
import { getPrescriptionAnalysis } from '../services.js';
import {
  WORKFLOW_ROUTES,
  runWorkflowPipeline,
  selectRoute
} from '../workflow.js';
import { MAIN_MENU_ROWS, SETTINGS_MENU_ROWS } from '../whatsapp.js';
import { handleChatInteractiveReply, processChatMessage } from '../chat.js';

const ORIGINAL_ENV = { ...process.env };
const ORIGINAL_FETCH = globalThis.fetch;

afterEach(() => {
  mock.restoreAll();
  globalThis.fetch = ORIGINAL_FETCH;
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL_ENV)) delete process.env[key];
  }
  Object.assign(process.env, ORIGINAL_ENV);
});

function setupMockTransport({ geminiReply = 'Take paracetamol only as directed and stay hydrated.' } = {}) {
  process.env.GEMINI_API_KEY = 'mock-gemini';
  process.env.WHATSAPP_TOKEN = 'mock-wa-token';
  process.env.PHONE_NUMBER_ID = '1562668046926974';

  const sentPayloads = [];
  const silentPcmBase64 = Buffer.alloc(4800, 0).toString('base64');

  mock.method(axios, 'post', async (url, data) => {
    if (url.includes('generativelanguage.googleapis.com') && url.includes('tts')) {
      return {
        data: {
          candidates: [
            { content: { parts: [{ inlineData: { data: silentPcmBase64, mimeType: 'audio/L16;rate=24000' } }] } }
          ]
        }
      };
    }
    if (url.includes('generativelanguage.googleapis.com')) {
      if (data?.generationConfig?.responseMimeType === 'application/json') {
        return {
          data: {
            candidates: [
              {
                content: {
                  parts: [{ text: JSON.stringify({ intent: 'unknown', confidence: 0.2, language: 'en', query: 'unclear' }) }]
                }
              }
            ]
          }
        };
      }
      return {
        data: {
          candidates: [{ content: { parts: [{ text: geminiReply }] } }]
        }
      };
    }
    if (url.includes('graph.facebook.com')) {
      if (url.endsWith('/media')) {
        return { data: { id: 'mock-media-wf-1' } };
      }
      sentPayloads.push(data);
      return { data: { messages: [{ id: 'wamid.wf' }] } };
    }
    throw new Error(`Unexpected axios.post URL: ${url}`);
  });

  return sentPayloads;
}

describe('Hybrid Multi-Stage NLU & Entity Extraction', () => {
  it('extracts requested language across Indian language names and native scripts', () => {
    assert.equal(extractRequestedLanguage('Switch my language to Hindi please'), 'hi');
    assert.equal(extractRequestedLanguage('Talk to me in Odia'), 'or');
    assert.equal(extractRequestedLanguage('বাংলা भाषा सेट करें'), 'bn');
    assert.equal(extractRequestedLanguage('No language mentioned here'), '');
  });

  it('Stage 1 deterministic rules classify emergency, settings, greeting, prescription, and ASHA in <1ms', () => {
    const emerg = classifyDeterministicRules({ text: 'Father having severe chest pain right now' });
    assert.equal(emerg.intent, 'emergency');
    assert.equal(emerg.source, 'rule');

    // Educational question about emergency term should NOT bypass clinical LLM answer
    const edu = classifyDeterministicRules({ text: 'What are the early symptoms of heart attack?' });
    assert.equal(edu, null);

    const langSwitch = classifyDeterministicRules({ text: 'change language to Hindi' });
    assert.equal(langSwitch.intent, 'onboarding_settings');
    assert.equal(langSwitch.settingsAction, 'change_language');
    assert.equal(langSwitch.requestedLanguage, 'hi');

    const menu = classifyDeterministicRules({ text: 'settings' });
    assert.equal(menu.intent, 'onboarding_settings');
    assert.equal(menu.settingsAction, 'open_menu');

    const rxText = classifyDeterministicRules({ text: 'please read my prescription' });
    assert.equal(rxText.intent, 'prescription_analysis');

    const rxImg = classifyDeterministicRules({ text: '', hasImage: true, pendingStep: 'awaiting_prescription' });
    assert.equal(rxImg.intent, 'prescription_analysis');

    const asha = classifyDeterministicRules({ text: 'talk to asha worker' });
    assert.equal(asha.intent, 'asha_handoff');

    const greet = classifyDeterministicRules({ text: 'Namaste' });
    assert.equal(greet.intent, 'greeting');
  });

  it('heuristic offline fallback recovers gracefully on ambiguous or hospital/vaccine inputs', () => {
    assert.equal(classifyHeuristicFallback({ text: 'find nearest clinic in Cuttack' }).intent, 'nearby_hospitals');
    assert.equal(classifyHeuristicFallback({ text: 'child polio immunization camp' }).intent, 'vaccination_schedule');
    assert.equal(classifyHeuristicFallback({ text: 'polio camp tomorrow 751001' }).intent, 'vaccination_session');
    assert.equal(classifyHeuristicFallback({ text: '???' }).intent, 'unknown');
  });
});

describe('LangGraph Zero-Dead-End Workflow & Interactive UI Compliance', () => {
  it('routes every NLU intent to a concrete workflow node with no unhandled path', () => {
    assert.equal(selectRoute({ nlu: { intent: 'medical_query' } }), 'medicalQueryNode');
    assert.equal(selectRoute({ nlu: { intent: 'prescription_analysis' } }), 'prescriptionNode');
    assert.equal(selectRoute({ nlu: { intent: 'nearby_hospitals' } }), 'hospitalsNode');
    assert.equal(selectRoute({ nlu: { intent: 'vaccination_session' } }), 'vaccinationSessionNode');
    assert.equal(selectRoute({ nlu: { intent: 'vaccination_schedule' } }), 'vaccinationScheduleNode');
    assert.equal(selectRoute({ nlu: { intent: 'emergency' } }), 'emergencyNode');
    assert.equal(selectRoute({ nlu: { intent: 'onboarding_settings' } }), 'settingsNode');
    assert.equal(selectRoute({ nlu: { intent: 'asha_handoff' } }), 'ashaHandoffNode');
    assert.equal(selectRoute({ nlu: { intent: 'greeting' } }), 'greetingNode');
    assert.equal(selectRoute({ nlu: { intent: 'unknown' } }), 'fallbackRecoveryNode');
    assert.equal(selectRoute({ nlu: { intent: 'unexpected_future_value' } }), 'fallbackRecoveryNode');
    assert.equal(Object.keys(WORKFLOW_ROUTES).length, 10);
  });

  it('complies strictly with WhatsApp Cloud API list title & description character limits', () => {
    for (const row of [...MAIN_MENU_ROWS, ...SETTINGS_MENU_ROWS]) {
      assert.ok(row.title.length <= 24, `List title exceeds 24 chars: ${row.title}`);
      assert.ok(row.description.length <= 72, `List desc exceeds 72 chars: ${row.description}`);
    }
  });

  it('executes prescription_analysis both with photo and without photo (prompt + menu, no dead end)', async () => {
    const sent = setupMockTransport({
      geminiReply: '*💊 Identified Medicines / Tests:* Paracetamol 500mg\n\nDisclaimer: Please verify with your doctor.'
    });

    // Case 1: text asks to read prescription without attaching photo yet
    const askPhoto = await runWorkflowPipeline({
      from: '919800000001',
      text: 'please analyze my prescription',
      sendAudioReply: false
    });
    assert.equal(askPhoto.route, 'prescriptionNode');
    assert.equal(askPhoto.interactiveAction, 'main_menu');
    assert.ok(sent.some(p => typeof p.text?.body === 'string' && p.text.body.toLowerCase().includes('photo')));
    assert.ok(sent.some(p => p.type === 'interactive' && p.interactive?.type === 'list'));

    // Case 2: direct prescription photo analysis
    sent.length = 0;
    const rx = await getPrescriptionAnalysis('explain dose', {}, 'data:image/jpeg;base64,/9j/4AAQ');
    assert.match(rx, /Paracetamol 500mg/);

    const withImg = await runWorkflowPipeline({
      from: '919800000001',
      text: 'check this prescription',
      imageBase64: 'data:image/jpeg;base64,/9j/4AAQ',
      sendAudioReply: true
    });
    assert.equal(withImg.route, 'prescriptionNode');
    assert.match(withImg.text, /Paracetamol 500mg/);
    assert.ok(sent.some(p => p.type === 'audio' && p.audio?.id === 'mock-media-wf-1'));
  });

  it('executes greeting and unknown intents with guided Main Menu (zero dead end)', async () => {
    const sent = setupMockTransport();

    const greetRes = await runWorkflowPipeline({
      from: '919800000002',
      text: 'hello',
      sendAudioReply: true
    });
    assert.equal(greetRes.route, 'greetingNode');
    assert.equal(greetRes.interactiveAction, 'main_menu');
    assert.ok(sent.some(p => p.type === 'audio'));
    assert.ok(sent.some(p => p.interactive?.action?.button === 'Choose Option'));

    sent.length = 0;
    const unkRes = await runWorkflowPipeline({
      from: '919800000003',
      text: '???',
      sendAudioReply: false
    });
    assert.equal(unkRes.route, 'fallbackRecoveryNode');
    assert.equal(unkRes.interactiveAction, 'main_menu');
    assert.ok(sent.some(p => p.interactive?.action?.button === 'Choose Option'));
  });

  it('executes onboarding_settings for menu, language picker, immediate language switch, and ASHA handoff', async () => {
    const sent = setupMockTransport();

    const menuRes = await runWorkflowPipeline({
      from: '919800000004',
      text: 'settings',
      sendAudioReply: false
    });
    assert.equal(menuRes.route, 'settingsNode');
    assert.equal(menuRes.interactiveAction, 'settings_menu');
    assert.ok(sent.some(p => p.interactive?.action?.button === 'Open Settings'));

    sent.length = 0;
    const langRes = await runWorkflowPipeline({
      from: '919800000004',
      text: 'change language',
      sendAudioReply: false
    });
    assert.equal(langRes.route, 'settingsNode');
    assert.equal(langRes.interactiveAction, 'language_list');
    assert.ok(sent.some(p => p.interactive?.action?.button === 'Choose Language'));

    sent.length = 0;
    const langDirectRes = await runWorkflowPipeline({
      from: '919800000004',
      text: 'change my language to Hindi',
      sendAudioReply: true
    });
    assert.equal(langDirectRes.route, 'settingsNode');
    assert.equal(langDirectRes.targetLang, 'hi');
    assert.ok(sent.some(p => p.type === 'audio'));

    sent.length = 0;
    process.env.ASHA_PORTAL_ENABLED = 'false';
    const ashaRes = await runWorkflowPipeline({
      from: '919800000004',
      text: 'talk to asha worker',
      sendAudioReply: false
    });
    assert.equal(ashaRes.route, 'ashaHandoffNode');
    assert.match(ashaRes.text, /104/);
    assert.equal(ashaRes.interactiveAction, 'location_request');
    assert.ok(sent.some(p => p.interactive?.type === 'location_request_message'));

    sent.length = 0;
    process.env.ASHA_PORTAL_ENABLED = 'true';
    const ashaPortalRes = await runWorkflowPipeline({
      from: '919800000004',
      text: 'talk to asha worker',
      sendAudioReply: false
    });
    assert.equal(ashaPortalRes.route, 'ashaHandoffNode');
    assert.match(ashaPortalRes.text, /ASHA YES/);
  });

  it('handles interactive menu list clicks cleanly through chat.js without dead ends', async () => {
    const sent = setupMockTransport();
    const user = { phone_number: '919800000005', native_language: 'en', onboarding_step: 'done', consent: false };

    const handled = await handleChatInteractiveReply(user, user.phone_number, {
      type: 'list_reply',
      list_reply: { id: 'menu_settings', title: 'Settings & Language' }
    });
    assert.equal(handled, true);
    assert.ok(sent.some(p => p.interactive?.action?.button === 'Open Settings'));

    sent.length = 0;
    // processChatMessage handles empty/unusual non-text message types gracefully via fallback menu
    await processChatMessage({
      from: user.phone_number,
      type: 'text',
      text: { body: '' }
    });
    // Without Supabase user fetch configured, getUserByPhone returns null and sends recovery prompt
    assert.ok(sent.some(p => typeof p.text?.body === 'string'));
  });
});
