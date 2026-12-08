import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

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
