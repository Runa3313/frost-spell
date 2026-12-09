// Copies the MediaPipe Tasks Vision WASM runtime into /public so the app can
// run hand tracking without fetching the runtime from a CDN.
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = resolve(root, 'node_modules/@mediapipe/tasks-vision/wasm');
const dest = resolve(root, 'public/mediapipe/wasm');

if (!existsSync(src)) {
  console.warn('[frost-spell] MediaPipe wasm folder not found, the app will fall back to the CDN.');
  process.exit(0);
}
mkdirSync(dest, { recursive: true });
cpSync(src, dest, { recursive: true });
console.log('[frost-spell] Copied MediaPipe wasm runtime to public/mediapipe/wasm');
