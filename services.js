// services.js
import 'dotenv/config';
import { translate } from '@vitalets/google-translate-api';
import axios from 'axios';

const GRAPH_VERSION = 'v23.0';
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const TRANSLATION_CACHE_MAX = 500;
const translationCache = new Map();

export const LANGUAGE_NAMES = {
  en: 'English',
  hi: 'Hindi',
  or: 'Odia',
  bn: 'Bengali',
  te: 'Telugu',
  ta: 'Tamil',
  gu: 'Gujarati',
  mr: 'Marathi',
  pa: 'Punjabi',
  ur: 'Urdu',
  kn: 'Kannada',
  ml: 'Malayalam',
  as: 'Assamese',
  ne: 'Nepali',
  sd: 'Sindhi',
  sa: 'Sanskrit',
  gom: 'Konkani',
  mai: 'Maithili',
  doi: 'Dogri',
  sat: 'Santali',
  mni: 'Manipuri',
  ks: 'Kashmiri',
  brx: 'Bodo'
};

/**
 * Strips URLs, markdown symbols, and excess whitespace to produce a clean spoken TTS script.
 */
export function buildSpokenSummary(text, maxChars = 340) {
  if (!text) return '';
  const cleaned = String(text)
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/[*_`~#]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{20E3}]/gu, ' ')
    .replace(/Disclaimer:.*$/is, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxChars) return cleaned;
  const slice = cleaned.slice(0, maxChars);
  const lastStop = Math.max(slice.lastIndexOf('.'), slice.lastIndexOf('।'), slice.lastIndexOf('!'));
  return (lastStop > maxChars * 0.4 ? slice.slice(0, lastStop + 1) : slice.trim()).trim();
}

// Map internal ISO codes from onboarding lists to Google Translate supported codes
const GOOGLE_LANG_MAP = {
  mni: 'mni-Mtei'
};

// Languages known to be unsupported by the unofficial Google Translate endpoint
const GOOGLE_UNSUPPORTED_LANGS = new Set(['ks', 'brx']);

export function mapLanguageCode(langCode) {
  return GOOGLE_LANG_MAP[langCode] || langCode;
}

/**
 * Parses a Base64 Data URI (e.g. "data:image/jpeg;base64,...") into { mimeType, data }.
 * @param {string} dataUri
 * @returns {{mimeType: string, data: string}|null}
 */
export function parseDataUri(dataUri) {
  if (typeof dataUri !== 'string') return null;
  const match = dataUri.match(/^data:([^;]+);base64,(.+)$/s);
  if (!match) return null;
  return {
    mimeType: match[1].trim(),
    data: match[2].trim()
  };
}

function setCachedTranslation(key, value) {
  if (translationCache.size >= TRANSLATION_CACHE_MAX) {
    const oldestKey = translationCache.keys().next().value;
    translationCache.delete(oldestKey);
  }
  translationCache.set(key, value);
}

function getGeminiEndpoint() {
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  return {
    model,
    url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
  };
}

function extractGeminiText(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .map(p => p?.text)
    .filter(Boolean)
    .join('')
    .trim();
}

/**
 * Translates text using Google Translate with in-memory caching, Gemini API fallback,
 * and MyMemory fallback if Google Translate is rate-limited or lacks language coverage.
 * @param {string} text The text to translate.
 * @param {string} sourceLang The source language code (e.g., 'hi', 'en').
 * @param {string} targetLang The target language code (e.g., 'en', 'hi').
 * @returns {Promise<string>} The translated text.
 */
export async function translateText(text, sourceLang, targetLang) {
  if (!text || !sourceLang || !targetLang || sourceLang === targetLang) {
    return text;
  }

  const fromLang = mapLanguageCode(sourceLang);
  const toLang = mapLanguageCode(targetLang);
  const cacheKey = `${fromLang}=>${toLang}:${text}`;

  if (translationCache.has(cacheKey)) {
    return translationCache.get(cacheKey);
  }

  if (!GOOGLE_UNSUPPORTED_LANGS.has(fromLang) && !GOOGLE_UNSUPPORTED_LANGS.has(toLang)) {
    try {
      console.log(`Translating from ${fromLang} to ${toLang} using Google Translate...`);
      const result = await translate(text, { from: fromLang, to: toLang });
      if (result?.text) {
        setCachedTranslation(cacheKey, result.text);
        return result.text;
      }
    } catch (error) {
      console.error('Google Translate error:', error?.message || error);
    }
  }

  // Fallback 1: Gemini API translation if GEMINI_API_KEY is configured
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    try {
      const { url } = getGeminiEndpoint();
      const response = await axios.post(
        url,
        {
          systemInstruction: {
            parts: [
              {
                text: `You are a precise medical translator. Translate the user's text from language code "${sourceLang}" to language code "${targetLang}". Preserve WhatsApp markdown formatting (*bold*) and emojis. Return ONLY the translated text with no extra commentary.`
              }
            ]
          },
          contents: [{ role: 'user', parts: [{ text }] }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 1024
          }
        },
        {
          headers: {
            'x-goog-api-key': geminiKey,
            'Content-Type': 'application/json'
          },
          timeout: 15000
        }
      );
      const fallbackText = extractGeminiText(response.data);
      if (fallbackText) {
        setCachedTranslation(cacheKey, fallbackText);
        return fallbackText;
      }
    } catch (fallbackErr) {
      console.error('Gemini translation fallback error:', fallbackErr?.response?.data || fallbackErr.message);
    }
  }

  // Fallback 2: MyMemory public REST API (supports <=500 chars per request; chunk by lines if longer)
  if (!GOOGLE_UNSUPPORTED_LANGS.has(fromLang) && !GOOGLE_UNSUPPORTED_LANGS.has(toLang)) {
    try {
      const chunks = splitTextForMyMemory(text, 450);
      const translatedChunks = [];
      for (const chunk of chunks) {
        const res = await axios.get('https://api.mymemory.translated.net/get', {
          params: { q: chunk, langpair: `${fromLang}|${toLang}` },
          timeout: 8000
        });
        const piece = res.data?.responseData?.translatedText;
        if (!piece || res.data?.responseStatus >= 400) {
          throw new Error(res.data?.responseDetails || 'MyMemory translation failed');
        }
        translatedChunks.push(piece);
      }
      const combined = translatedChunks.join('\n');
      if (combined) {
        setCachedTranslation(cacheKey, combined);
        return combined;
      }
    } catch (mmErr) {
      console.error('MyMemory translation fallback error:', mmErr?.message || mmErr);
    }
  }

  // On error, return original text to prevent the app from crashing
  return text;
}

export function splitTextForMyMemory(text, maxLen = 450) {
  if (text.length <= maxLen) return [text];
  const lines = text.split('\n');
  const chunks = [];
  let current = '';
  for (const line of lines) {
    if (line.length > maxLen) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      for (let i = 0; i < line.length; i += maxLen) {
        chunks.push(line.slice(i, i + maxLen));
      }
      continue;
    }
    const candidate = current ? `${current}\n${line}` : line;
    if (candidate.length > maxLen) {
      chunks.push(current);
      current = line;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function formatPatientProfileContext(userProfile = {}) {
  const hasConsent = userProfile?.consent !== false;
  const locationContext = hasConsent
    ? `${userProfile?.city || ''}, ${userProfile?.state || ''}`.replace(/^,\s*|,\s*$/g, '') || 'Not provided'
    : 'Not provided';

  return `**User Profile for Context:**
    - **Name:** ${hasConsent && userProfile?.full_name ? userProfile.full_name : 'Not provided'}
    - **Age:** ${hasConsent && userProfile?.age ? userProfile.age : 'Not provided'}
    - **Gender:** ${hasConsent && userProfile?.gender ? userProfile.gender : 'Not provided'}
    - **Location:** ${locationContext}
    - **Chronic Conditions:** ${hasConsent && userProfile?.chronic_conditions?.length ? userProfile.chronic_conditions.join(', ') : 'None'}`;
}

function buildGeminiUserParts(userQuery, imageBase64 = null) {
  const parts = [{ text: userQuery }];
  if (imageBase64) {
    const parsedImage = parseDataUri(imageBase64);
    if (parsedImage) {
      parts.push({
        inlineData: {
          mimeType: parsedImage.mimeType,
          data: parsedImage.data
        }
      });
    }
  }
  return parts;
}

async function callGeminiClinical({ systemPrompt, userQuery, imageBase64 = null, fallbackMessage }) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.error('Gemini API error: GEMINI_API_KEY is not configured');
    return "I'm sorry, the AI medical analysis service is currently not configured. Please contact an administrator or consult a doctor directly if your condition is serious.";
  }

  const { model, url } = getGeminiEndpoint();
  const payload = {
    systemInstruction: {
      parts: [{ text: systemPrompt }]
    },
    contents: [
      {
        role: 'user',
        parts: buildGeminiUserParts(userQuery, imageBase64)
      }
    ],
    generationConfig: {
      temperature: 0.4,
      maxOutputTokens: 1024
    }
  };

  try {
    console.log(`Querying Gemini API (${model})...`);
    const response = await axios.post(url, payload, {
      headers: {
        'x-goog-api-key': apiKey,
        'Content-Type': 'application/json'
      },
      timeout: 25000
    });
    const analysis = extractGeminiText(response.data);
    if (!analysis) {
      throw new Error('Empty response from Gemini API');
    }
    console.log('Gemini analysis received successfully.');
    return analysis;
  } catch (error) {
    console.error('Gemini API error:', error.response?.data || error.message);
    return fallbackMessage;
  }
}

/**
 * Gets a detailed medical analysis from the Google Gemini API (supports text + Base64 images).
 * @param {string} userQuery The user's health query, translated to English.
 * @param {object} userProfile The user's profile data from Supabase.
 * @param {string|null} imageBase64 Optional Base64 image data URI.
 * @returns {Promise<string>} The AI-generated analysis.
 */
export async function getGeminiAnalysis(userQuery, userProfile = {}, imageBase64 = null) {
  const systemPrompt = `
    You are SwasthyaSathi, an expert AI medical analysis assistant. Your role is to analyze a user's health query based on their provided profile and give a structured, safe, and helpful response.

    ${formatPatientProfileContext(userProfile)}

    **Your Task:**
    Provide a **short, WhatsApp-friendly response** using icons for readability. Keep it concise, with no long paragraphs. Always follow this format:

    *⚠️ Severity:* [Low / Medium / High / Critical]  
    *🩺 Issue:* [1–2 line summary of possible issue]  
    *✅ Next Steps:*  
    1️⃣ [short action step]  
    2️⃣ [short action step]  
    3️⃣ [short action step]  

    *🏠 Remedies:* [very short safe remedies, or say "Consult a doctor for treatment advice"]  

    Always end with this disclaimer exactly:  
    "Disclaimer: This is AI-generated advice and not a substitute for professional medical consultation. Please see a doctor for an accurate diagnosis."
    `;

  return callGeminiClinical({
    systemPrompt,
    userQuery,
    imageBase64,
    fallbackMessage:
      "I'm sorry, I am unable to process your medical query at this moment. Please try again later or consult a doctor directly if your condition is serious."
  });
}

/**
 * Analyzes an uploaded prescription, medicine strip, or diagnostic lab report image.
 * Never invents unreadable handwriting; highlights verification questions for a pharmacist or doctor.
 */
export async function getPrescriptionAnalysis(userQuery, userProfile = {}, imageBase64 = null) {
  const systemPrompt = `
    You are SwasthyaSathi, an AI prescription and medical report assistant. Carefully examine the attached prescription, medicine package, or lab report image alongside the user's question.

    ${formatPatientProfileContext(userProfile)}

    **Safety Rules:**
    - If handwriting or labels are blurry/unreadable, state clearly what is unclear instead of guessing drug names or dosages.
    - Never tell the patient to stop prescribed chronic medication without talking to their doctor.
    - Flag obvious timing/precaution reminders (e.g., check before/after food, alcohol/drowsiness warnings, duplicate ingredients, or allergies relative to chronic conditions).

    **Response Format (WhatsApp-friendly):**
    *💊 Identified Medicines / Tests:* [clear bullet list or note what is illegible]
    *📋 Plain-Language Purpose:* [simple explanation of what these items or lab values generally address]
    *⏰ Safety & Precautions:* [key precautions to confirm]
    *🩺 Ask Your Doctor / Pharmacist:*
    1️⃣ [question 1]
    2️⃣ [question 2]

    Always end with this disclaimer exactly:
    "Disclaimer: This is AI-generated advice and not a substitute for professional medical consultation. Please verify exact dosage with a licensed doctor or pharmacist."
    `;

  return callGeminiClinical({
    systemPrompt,
    userQuery: userQuery || 'Please explain the medicines, dosage, and instructions shown in this medical image.',
    imageBase64,
    fallbackMessage:
      'I could not read that prescription or report clearly. Please share a clearer photo in good lighting or consult a pharmacist or doctor directly.'
  });
}

/**
 * Normalizes Nominatim address JSON into the SwasthyaSathi address shape.
 */
export function parseNominatimResult(data) {
  if (!data || !data.address) return null;
  const addr = data.address;
  return {
    pincode: addr.postcode || null,
    district: addr.state_district || addr.county || addr.district || null,
    subdistrict: addr.suburb || addr.city_district || addr.town || null,
    city: addr.city || addr.town || addr.village || addr.county || null,
    state: addr.state || null,
    country: addr.country || null,
    full_address: data.display_name || null
  };
}

/**
 * Converts latitude and longitude into an address using OpenCage API,
 * automatically falling back to OpenStreetMap Nominatim if OpenCage fails or is unconfigured.
 * @param {number} latitude The latitude.
 * @param {number} longitude The longitude.
 * @returns {Promise<object|null>} An object with address components (pincode, district, etc.) or null.
 */
export async function getAddressFromCoords(latitude, longitude) {
  const apiKey = process.env.OPENCAGEDATA_API?.trim();

  if (apiKey) {
    const apiUrl = `https://api.opencagedata.com/geocode/v1/json?q=${encodeURIComponent(latitude)}+${encodeURIComponent(longitude)}&key=${encodeURIComponent(apiKey)}`;
    try {
      console.log(`Fetching address for ${latitude}, ${longitude} using OpenCage...`);
      const response = await axios.get(apiUrl, { timeout: 10000 });
      const result = response.data?.results?.[0];

      if (result) {
        const components = result.components || {};
        const addressDetails = {
          pincode: components.postcode || null,
          district: components.county || components.state_district || null,
          subdistrict: components.suburb || components.city_district || null,
          city: components.city || components.town || components.village || null,
          state: components.state || null,
          country: components.country || null,
          full_address: result.formatted || null
        };
        console.log('OpenCage reverse geocoding successful:', addressDetails);
        return addressDetails;
      }
    } catch (error) {
      console.error('OpenCage reverse geocoding error (falling back to Nominatim):', error.response?.data || error.message);
    }
  }

  // Automatic free fallback via OpenStreetMap Nominatim
  try {
    console.log(`Fetching address for ${latitude}, ${longitude} using OpenStreetMap Nominatim fallback...`);
    const nomRes = await axios.get('https://nominatim.openstreetmap.org/reverse', {
      params: {
        format: 'jsonv2',
        lat: latitude,
        lon: longitude,
        addressdetails: 1
      },
      headers: {
        'User-Agent': 'SwasthyaSathi/1.0 (https://github.com/kunalmttl/SwasthyaSathi)'
      },
      timeout: 10000
    });
    const addressDetails = parseNominatimResult(nomRes.data);
    if (addressDetails) {
      console.log('Nominatim reverse geocoding successful:', addressDetails);
      return addressDetails;
    }
    return null;
  } catch (nomError) {
    console.error('Nominatim reverse geocoding error:', nomError.response?.data || nomError.message);
    return null;
  }
}

export function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = deg => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/**
 * Resolves an Indian pincode or location string to { lat, lon, displayName } via Nominatim.
 */
export async function geocodeLocationQuery(queryText) {
  if (!queryText) return null;
  const clean = String(queryText).trim();
  if (!clean) return null;
  try {
    const params = /^\d{6}$/.test(clean)
      ? { postalcode: clean, country: 'India', format: 'jsonv2', limit: 1 }
      : { q: `${clean}, India`, format: 'jsonv2', limit: 1 };
    const res = await axios.get('https://nominatim.openstreetmap.org/search', {
      params,
      headers: { 'User-Agent': 'SwasthyaSathi/1.0 (https://github.com/kunalmttl/SwasthyaSathi)' },
      timeout: 8000
    });
    const first = res.data?.[0];
    if (!first?.lat || !first?.lon) return null;
    return {
      lat: Number(first.lat),
      lon: Number(first.lon),
      displayName: first.display_name || clean
    };
  } catch (err) {
    console.error('Forward geocoding error:', err?.message || err);
    return null;
  }
}

/**
 * Finds nearby hospitals/clinics using Nominatim POI search around coordinates or area text.
 */
export async function findNearbyHospitals({
  latitude,
  longitude,
  pincode,
  city,
  district,
  state,
  locationQuery
} = {}) {
  let centerLat = Number(latitude);
  let centerLon = Number(longitude);
  const areaHint = [locationQuery, pincode, city, district, state].filter(Boolean).join(', ');

  if (!Number.isFinite(centerLat) || !Number.isFinite(centerLon)) {
    const targetQuery = locationQuery || pincode || [city, district, state].filter(Boolean).join(', ');
    const resolved = await geocodeLocationQuery(targetQuery);
    if (!resolved) return { resolvedLocation: null, hospitals: [] };
    centerLat = resolved.lat;
    centerLon = resolved.lon;
  }

  try {
    const delta = 0.12; // ~13 km bounding preference box
    const viewbox = `${centerLon - delta},${centerLat + delta},${centerLon + delta},${centerLat - delta}`;
    const res = await axios.get('https://nominatim.openstreetmap.org/search', {
      params: {
        q: 'hospital',
        format: 'jsonv2',
        limit: 10,
        viewbox,
        bounded: 1,
        addressdetails: 1
      },
      headers: { 'User-Agent': 'SwasthyaSathi/1.0 (https://github.com/kunalmttl/SwasthyaSathi)' },
      timeout: 8000
    });

    let items = Array.isArray(res.data) ? res.data : [];
    if (items.length === 0 && areaHint) {
      const fallbackRes = await axios.get('https://nominatim.openstreetmap.org/search', {
        params: {
          q: `hospital near ${areaHint} India`,
          format: 'jsonv2',
          limit: 8,
          addressdetails: 1
        },
        headers: { 'User-Agent': 'SwasthyaSathi/1.0 (https://github.com/kunalmttl/SwasthyaSathi)' },
        timeout: 8000
      });
      items = Array.isArray(fallbackRes.data) ? fallbackRes.data : [];
    }

    const seen = new Set();
    const hospitals = items
      .filter(item => item?.name && item.lat && item.lon)
      .map(item => {
        const lat = Number(item.lat);
        const lon = Number(item.lon);
        const dist = haversineKm(centerLat, centerLon, lat, lon);
        return {
          name: item.name.trim(),
          address: item.display_name || '',
          distanceKm: Number(dist.toFixed(1)),
          lat,
          lon,
          mapsUrl: `https://maps.google.com/?q=${lat},${lon}`
        };
      })
      .filter(h => {
        const key = h.name.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 4);

    return {
      resolvedLocation: { lat: centerLat, lon: centerLon, areaHint },
      hospitals
    };
  } catch (err) {
    console.error('Nearby hospital search error:', err?.message || err);
    return { resolvedLocation: { lat: centerLat, lon: centerLon, areaHint }, hospitals: [] };
  }
}

/**
 * Downloads an image from WhatsApp's servers using a media ID and converts it to a Base64 string.
 * @param {string} mediaId The media ID of the image.
 * @returns {Promise<string|null>} A Base64 data URI (e.g., "data:image/jpeg;base64,...") or null on error.
 */
export async function getImageAsBase64(mediaId) {
  return downloadWhatsAppMedia(mediaId, 'image');
}

export async function downloadWhatsAppMedia(mediaId, kind) {
  const token = process.env.WHATSAPP_TOKEN?.trim();
  if (!token || !/^\d+$/.test(mediaId ?? '')) {
    console.error('getImageAsBase64 error: WHATSAPP_TOKEN is not configured');
    return null;
  }

  try {
    // Step 1: Get the temporary media URL from WhatsApp
    const urlResponse = await axios.get(`https://graph.facebook.com/${GRAPH_VERSION}/${mediaId}`, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 10000
    });

    const mediaUrl = urlResponse.data?.url;
    const rawMime = (urlResponse.data?.mime_type || '').split(';')[0].trim().toLowerCase();
    const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;

    if (!mediaUrl || !mimeType.startsWith(kind + '/')) {
      throw new Error('Media URL not found in WhatsApp API response.');
    }

    // Step 2: Download the actual image data from the temporary URL
    const imageResponse = await axios.get(mediaUrl, {
      headers: { Authorization: `Bearer ${token}` },
      responseType: 'arraybuffer',
      timeout: 15000,
      maxContentLength: 5 * 1024 * 1024
    });

    // Step 3: Convert the binary data to a Base64 string
    const base64Image = Buffer.from(imageResponse.data, 'binary').toString('base64');

    // Step 4: Format as a data URI
    const dataUri = `data:${mimeType};base64,${base64Image}`;
    return dataUri;
  } catch (error) {
    console.error('WhatsApp media download failed:', error.code || error.response?.status || 'invalid media');
    return null;
  }
}
