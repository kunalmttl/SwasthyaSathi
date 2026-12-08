import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import axios from 'axios';
import {
  NLU_INTENTS,
  classifyMessageIntent,
  extractPincode,
  parseNluResponse,
} from '../nlu.js';
import {
  LANGUAGE_NAMES,
  buildSpokenSummary,
  findNearbyHospitals,
  haversineKm,
} from '../services.js';
import { executeIntentPipeline } from '../public-health.js';
import { runAnalysisPipeline } from '../chat.js';

const ORIGINAL_ENV = { ...process.env };
const ORIGINAL_FETCH = globalThis.fetch;

afterEach(() => {
  mock.restoreAll();
  globalThis.fetch = ORIGINAL_FETCH;
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL_ENV)) {
      delete process.env[key];
    }
  }
  Object.assign(process.env, ORIGINAL_ENV);
});

describe('NLU Intent Parsing & Classification', () => {
  it('exposes the full set of supported intents and extracts 6-digit Indian pincodes', () => {
    assert.deepEqual(
      [...NLU_INTENTS].sort(),
      [
        'asha_handoff',
        'emergency',
        'greeting',
        'medical_query',
        'nearby_hospitals',
        'onboarding_settings',
        'prescription_analysis',
        'unknown',
        'vaccination_schedule',
        'vaccination_session',
      ]
    );
    assert.equal(extractPincode('Need vaccine centers in 751001 Odisha'), '751001');
    assert.equal(extractPincode('Pin 11001 and 1234567 are not valid 6-digit pins'), '');
    assert.equal(extractPincode('No numbers here'), '');
  });

  it('parseNluResponse handles fenced JSON, all intents, and legacy {topic} format', () => {
    const fenced = '```json\n{"intent":"nearby_hospitals","language":"hi","pincode":"400001","location_query":"Colaba Mumbai","query":"nearest hospital"}\n```';
    const parsed = parseNluResponse(fenced, 'en', 'fallback');
    assert.equal(parsed.intent, 'nearby_hospitals');
    assert.equal(parsed.language, 'hi');
    assert.equal(parsed.pincode, '400001');
    assert.equal(parsed.locationQuery, 'Colaba Mumbai');
    assert.equal(parsed.query, 'nearest hospital');

    const legacy = parseNluResponse('{"language":"or","topic":"schedule","pincode":"751002"}', 'en', 'voice');
    assert.equal(legacy.intent, 'vaccination_schedule');
    assert.equal(legacy.language, 'or');
    assert.equal(legacy.pincode, '751002');

    assert.throws(() => parseNluResponse('not-valid-json', 'bn', 'amar jwar hoyeche'), SyntaxError);
  });

  it('classifyMessageIntent falls back cleanly without GEMINI_API_KEY and classifies via Gemini when mocked', async () => {
    delete process.env.GEMINI_API_KEY;
    const noKeyResult = await classifyMessageIntent({
      text: 'I have mild fever and headache near 560001',
      defaultLanguage: 'hi',
    });
    assert.equal(noKeyResult.intent, 'medical_query');
    assert.equal(noKeyResult.language, 'hi');
    assert.equal(noKeyResult.pincode, '560001');

    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const geminiCalls = [];
    mock.method(axios, 'post', async (url, body) => {
      geminiCalls.push({ url, body });
      return {
        data: {
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      intent: 'emergency',
                      language: 'ta',
                      pincode: '600001',
                      location_query: 'Chennai',
                      query: 'severe chest pain',
                    }),
                  },
                ],
              },
            },
          ],
        },
      };
    });

    const mockedResult = await classifyMessageIntent({
      audioDataUri: 'data:audio/ogg;base64,T2dnUw==',
      defaultLanguage: 'en',
    });
    assert.equal(geminiCalls.length, 1);
    assert.equal(mockedResult.intent, 'emergency');
    assert.equal(mockedResult.language, 'ta');
    assert.equal(mockedResult.pincode, '600001');
    assert.equal(mockedResult.locationQuery, 'Chennai');
  });
});

describe('Hospital Lookup & Spoken Summary Helpers', () => {
  it('supports all 23 Indian languages and strips URLs/markdown/disclaimers from spoken output', () => {
    assert.equal(Object.keys(LANGUAGE_NAMES).length, 23);
    assert.equal(LANGUAGE_NAMES.or, 'Odia');
    assert.equal(LANGUAGE_NAMES.hi, 'Hindi');
    assert.equal(LANGUAGE_NAMES.bn, 'Bengali');

    const raw =
      '*Nearest Hospitals:*\n1. 🏥 *AIIMS Bhubaneswar* - https://maps.google.com/?q=20.23,85.77\n' +
      'Please visit soon.\n\nDisclaimer: For educational purposes only.';
    const spoken = buildSpokenSummary(raw, 200);
    assert.ok(!spoken.includes('https://'));
    assert.ok(!spoken.includes('*'));
    assert.ok(!spoken.includes('Disclaimer'));
    assert.ok(spoken.length <= 200);

    assert.equal(haversineKm(20.2961, 85.8245, 20.2961, 85.8245), 0);
    const oneDegLat = haversineKm(20, 85, 21, 85);
    assert.ok(oneDegLat > 110 && oneDegLat < 112);
  });

  it('findNearbyHospitals geocodes pincodes, deduplicates, and sorts by haversine distance', async () => {
    const nominatimResponses = [
      // Forward geocode for pincode 751001
      [
        {
          lat: '20.2700',
          lon: '85.8400',
          display_name: 'Bhubaneswar, Khordha, Odisha, 751001, India',
          address: { city: 'Bhubaneswar', state_district: 'Khordha', state: 'Odisha' },
        },
      ],
      // Hospital POI search
      [
        {
          lat: '20.3000',
          lon: '85.8400',
          display_name: 'Kalinga Hospital, Chandrasekharpur, Bhubaneswar',
          name: 'Kalinga Hospital',
        },
        {
          lat: '20.2710',
          lon: '85.8410',
          display_name: 'Capital Hospital, Unit 6, Bhubaneswar',
          name: 'Capital Hospital',
        },
        {
          lat: '20.2710',
          lon: '85.8410',
          display_name: 'Capital Hospital, Unit 6, Bhubaneswar',
          name: 'Capital Hospital',
        },
      ],
    ];

    let idx = 0;
    const fakeAxiosGet = async () => ({ data: nominatimResponses[idx++] || [] });
    mock.method(axios, 'get', fakeAxiosGet);
    globalThis.fetch = async () => ({
      ok: true,
      json: async () => nominatimResponses[idx++] || [],
    });

    const result = await findNearbyHospitals({ pincode: '751001' });
    assert.ok(result.hospitals.length === 2);
    assert.equal(result.hospitals[0].name, 'Capital Hospital');
    assert.equal(result.hospitals[1].name, 'Kalinga Hospital');
    assert.ok(result.hospitals[0].distanceKm <= result.hospitals[1].distanceKm);
    assert.match(result.hospitals[0].mapsUrl || '', /^https:\/\/maps\.google\.com\/\?q=/);
  });
});

describe('Unified Intent Pipeline & Dual Text + Voice Output', () => {
  function setupWhatsAppAndGeminiMocks(analysisText = 'Drink plenty of fluids and consult a doctor if fever persists.') {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    process.env.WHATSAPP_TOKEN = 'test-wa-token';
    process.env.PHONE_NUMBER_ID = '1562668046926974';

    const sentPayloads = [];
    // 16000 samples * 2 bytes = 32000 bytes (1 second of 16kHz mono PCM) for fast ffmpeg Ogg Opus encode
    const silentPcmBase64 = Buffer.alloc(4800, 0).toString('base64');

    mock.method(axios, 'post', async (url, data) => {
      if (url.includes('generativelanguage.googleapis.com') && url.includes('tts')) {
        return {
          data: {
            candidates: [
              {
                content: {
                  parts: [{ inlineData: { data: silentPcmBase64, mimeType: 'audio/L16;rate=24000' } }],
                },
              },
            ],
          },
        };
      }
      if (url.includes('generativelanguage.googleapis.com')) {
        if (data?.generationConfig?.responseMimeType === 'application/json') {
          return {
            data: {
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        text: JSON.stringify({
                          intent: 'medical_query',
                          language: 'en',
                          pincode: '',
                          location_query: '',
                          query: 'What should I do for loose motions?',
                        }),
                      },
                    ],
                  },
                },
              ],
            },
          };
        }
        return {
          data: {
            candidates: [
              {
                content: {
                  parts: [{ text: analysisText }],
                },
              },
            ],
          },
        };
      }
      if (url.includes('graph.facebook.com')) {
        if (url.endsWith('/media')) {
          return { data: { id: 'mock-media-id-1' } };
        }
        sentPayloads.push({ url, data });
        return { data: { messages: [{ id: 'wamid.mock' }] } };
      }
      throw new Error(`Unexpected axios.post URL in test: ${url}`);
    });

    globalThis.fetch = async (url, init = {}) => {
      if (String(url).includes('graph.facebook.com')) {
        if (String(url).endsWith('/media')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ id: 'mock-media-id-1' }),
            text: async () => JSON.stringify({ id: 'mock-media-id-1' }),
          };
        }
        const parsed = init.body ? JSON.parse(init.body) : null;
        if (parsed) sentPayloads.push({ url: String(url), data: parsed });
        return {
          ok: true,
          status: 200,
          json: async () => ({ messages: [{ id: 'wamid.mock' }] }),
          text: async () => JSON.stringify({ messages: [{ id: 'wamid.mock' }] }),
        };
      }
      if (String(url).includes('translate') || String(url).includes('mymemory')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ responseData: { translatedText: analysisText } }),
          text: async () => analysisText,
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ([]),
        text: async () => '',
      };
    };

    return sentPayloads;
  }

  it('executeIntentPipeline routes medical_query to Gemini clinical analysis and sends both text in DB native_language and voice', async () => {
    const sentPayloads = setupWhatsAppAndGeminiMocks('Keep hydrated, rest well, and check temperature.');

    const result = await executeIntentPipeline({
      from: '919876543210',
      user: { phone: '919876543210', native_language: 'hi', consent: false },
      nluResult: {
        intent: 'medical_query',
        language: 'en',
        pincode: '',
        locationQuery: '',
        query: 'I have a fever since morning',
      },
      targetLang: 'hi',
      sendAudioReply: true,
      rawInputLabel: 'fever query',
    });

    assert.ok(result.text.length > 0);
    assert.ok(result.spoken.length > 0);

    const textMsg = sentPayloads.find((p) => typeof p.data?.text?.body === 'string');
    const audioMsg = sentPayloads.find((p) => p.data?.type === 'audio');
    assert.ok(textMsg, 'Expected a WhatsApp text reply');
    assert.ok(textMsg.data.text.body.length > 0);
    assert.ok(audioMsg, 'Expected a WhatsApp audio reply');
    assert.equal(audioMsg.data.audio.id, 'mock-media-id-1');
  });

  it('executeIntentPipeline handles nearby_hospitals with location vs missing location', async () => {
    const sentPayloads = setupWhatsAppAndGeminiMocks();

    mock.method(axios, 'get', async () => ({
      data: [
        {
          lat: '28.6139',
          lon: '77.2090',
          display_name: 'Safdarjung Hospital, New Delhi',
          name: 'Safdarjung Hospital',
        },
      ],
    }));

    // With DB coords -> sends text hospital list + voice
    const withLoc = await executeIntentPipeline({
      from: '919876543210',
      user: { phone: '919876543210', native_language: 'en', latitude: 28.61, longitude: 77.2 },
      nluResult: {
        intent: 'nearby_hospitals',
        language: 'en',
        pincode: '',
        locationQuery: '',
        query: 'hospitals near me',
      },
      targetLang: 'en',
      sendAudioReply: true,
    });
    assert.match(withLoc.text, /Safdarjung Hospital/);
    assert.ok(sentPayloads.some((p) => p.data?.type === 'audio'));

    // Without coords/pincode -> sends interactive location request
    sentPayloads.length = 0;
    await executeIntentPipeline({
      from: '919876543210',
      user: null,
      nluResult: {
        intent: 'nearby_hospitals',
        language: 'en',
        pincode: '',
        locationQuery: '',
        query: 'hospitals near me',
      },
      targetLang: 'en',
      sendAudioReply: false,
    });
    assert.ok(
      sentPayloads.some(
        (p) => p.data?.type === 'interactive' && p.data?.interactive?.type === 'location_request_message'
      )
    );
  });

  it('chat.js runAnalysisPipeline classifies text and replies in user DB native_language with both text and voice', async () => {
    const sentPayloads = setupWhatsAppAndGeminiMocks('Use ORS solution and consult a clinic if dehydration worsens.');

    await runAnalysisPipeline(
      {
        phone_number: '919900112233',
        native_language: 'bn',
        pincode: '700001',
        consent: false,
      },
      'What should I do for loose motions?',
      null
    );

    const textMsg = sentPayloads.find((p) => typeof p.data?.text?.body === 'string');
    const audioMsg = sentPayloads.find((p) => p.data?.type === 'audio');
    assert.ok(textMsg, 'Expected text message from chat.js runAnalysisPipeline');
    assert.equal(textMsg.data.to, '919900112233');
    assert.ok(textMsg.data.text.body.length > 0);
    assert.ok(audioMsg, 'Expected voice audio message from chat.js runAnalysisPipeline');
    assert.equal(audioMsg.data.to, '919900112233');
  });
});
