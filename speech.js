import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import axios from 'axios';
import { LANGUAGE_NAMES, buildSpokenSummary } from './services.js';

const GRAPH_BASE = 'https://graph.facebook.com/v23.0';

let cachedFfmpegPath = null;

async function getFfmpegPath() {
  if (cachedFfmpegPath) return cachedFfmpegPath;
  const mod = await import('@ffmpeg-installer/ffmpeg');
  let binPath = mod.default?.path || mod.path;
  if (!binPath) throw new Error('ffmpeg binary not available');

  // If npm skipped postinstall chmod on serverless builds, copy to tmp and set +x
  if (process.platform !== 'win32') {
    try {
      fs.accessSync(binPath, fs.constants.X_OK);
    } catch {
      const tmpBin = path.join(os.tmpdir(), 'swasthyasathi-ffmpeg');
      if (!fs.existsSync(tmpBin)) {
        fs.copyFileSync(binPath, tmpBin);
      }
      fs.chmodSync(tmpBin, 0o755);
      binPath = tmpBin;
    }
  }

  cachedFfmpegPath = binPath;
  return cachedFfmpegPath;
}

export async function pcmToOpus(pcm) {
  const ffmpegPath = await getFfmpegPath();
  return new Promise((resolve, reject) => {
    const encoder = spawn(ffmpegPath, ['-loglevel', 'error', '-f', 's16le', '-ar', '24000', '-ac', '1',
      '-i', 'pipe:0', '-c:a', 'libopus', '-b:a', '24k', '-f', 'ogg', 'pipe:1'], { timeout: 5000, windowsHide: true });
    const chunks = [];
    encoder.stdout.on('data', chunk => chunks.push(chunk));
    encoder.stdin.on('error', reject);
    encoder.on('error', reject);
    encoder.on('close', code => code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error('Audio encoding failed')));
    encoder.stdin.end(pcm);
  });
}

/**
 * Synthesizes spoken text in the target Indian language via Gemini TTS, encodes to Ogg Opus,
 * uploads to Meta WhatsApp Media API, and sends an audio reply.
 */
export async function sendVoice(to, spoken, language = 'en') {
  const cleanSpoken = buildSpokenSummary(spoken);
  if (!cleanSpoken) return;
  const ttsModel = process.env.GEMINI_TTS_MODEL || 'gemini-3.1-flash-tts-preview';
  const langName = LANGUAGE_NAMES[language] || 'the same language as the text';
  const { data: geminiData } = await axios.post(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(ttsModel)}:generateContent`,
    {
      contents: [{ parts: [{ text: `Read this text verbatim in ${langName}:\n${cleanSpoken}` }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } }
      }
    },
    { headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY }, timeout: 25000 }
  );

  const parts = geminiData?.candidates?.[0]?.content?.parts ?? [];
  const audio = parts.find(part => part.inlineData?.data)?.inlineData;
  if (!audio) throw new Error('No speech returned');

  const ogg = await pcmToOpus(Buffer.from(audio.data, 'base64'));
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('file', new Blob([ogg], { type: 'audio/ogg' }), 'reply.ogg');

  const phoneId = process.env.PHONE_NUMBER_ID;
  const headers = { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` };
  const { data: media } = await axios.post(`${GRAPH_BASE}/${phoneId}/media`, form, { headers, timeout: 10000 });
  await axios.post(
    `${GRAPH_BASE}/${phoneId}/messages`,
    { messaging_product: 'whatsapp', to, type: 'audio', audio: { id: media.id } },
    { headers, timeout: 10000 }
  );
}
