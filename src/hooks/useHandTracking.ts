import { useCallback, useEffect, useRef, useState } from 'react';
import type { FaceLandmarker as FaceLandmarkerType, HandLandmarker as HandLandmarkerType } from '@mediapipe/tasks-vision';
import type { RawHandFrame, TrackerStatus } from '../types';

const VERSION = '1.3.0';
const BASE = import.meta.env.BASE_URL;
const LOCAL_WASM = `${BASE}mediapipe/wasm`;
const CDN_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`;
const LOCAL_MODEL = `${BASE}models/hand_landmarker.task`;
const REMOTE_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const LOCAL_FACE = `${BASE}models/face_landmarker.task`;
const REMOTE_FACE = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

const ramp = (v: number, lo: number, hi: number) => Math.min(1, Math.max(0, (v - lo) / (hi - lo)));

/** Check that a static file really exists (dev servers answer unknown paths with index.html). */
async function exists(url: string) {
  try {
    const r = await fetch(url, { method: 'HEAD' });
    const type = r.headers.get('content-type') ?? '';
    return r.ok && !type.includes('text/html');
  } catch {
    return false;
  }
}

/**
 * MediaPipe Hand Landmarker running in VIDEO mode on every new camera frame.
 * Results are written into a ref (not React state) so the 30–60 Hz data never
 * causes React re-renders; the engine reads it in its own frame loop.
 */
export function useHandTracking() {
  const [status, setStatus] = useState<TrackerStatus>('idle');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const landmarker = useRef<HandLandmarkerType | null>(null);
  const faceDetector = useRef<FaceLandmarkerType | null>(null);
  const frameRef = useRef<RawHandFrame>({ hands: [], time: 0, frameId: 0, mouth: null, mouthTime: 0, mouthBlow: 0 });
  const raf = useRef(0);
  const running = useRef(false);

  const load = useCallback(async () => {
    if (landmarker.current) {
      setStatus('ready');
      return true;
    }
    setStatus('loading');
    setError('');
    try {
      setProgress('Loading the hand tracking engine…');
      const vision = await import('@mediapipe/tasks-vision');
      const wasmPath = (await exists(`${LOCAL_WASM}/vision_wasm_internal.js`)) ? LOCAL_WASM : CDN_WASM;
      const fileset = await vision.FilesetResolver.forVisionTasks(wasmPath);
      setProgress('Loading the hand model…');
      const modelPath = (await exists(LOCAL_MODEL)) ? LOCAL_MODEL : REMOTE_MODEL;
      const make = (delegate: 'GPU' | 'CPU') =>
        vision.HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: modelPath, delegate },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      try {
        landmarker.current = await make('GPU');
      } catch (gpuErr) {
        console.warn('[FrostSpell] GPU delegate failed, falling back to CPU', gpuErr);
        landmarker.current = await make('CPU');
      }
      // Face landmarker (≈3.7 MB): finds the mouth AND reads its shape (blendshapes),
      // so an open "haa" or pursed "fuu" mouth can frost the screen even when the
      // microphone hears very little. Optional: without it, breath uses the mic only.
      try {
        setProgress('Loading the face model…');
        const facePath = (await exists(LOCAL_FACE)) ? LOCAL_FACE : REMOTE_FACE;
        faceDetector.current = await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: facePath, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
        });
      } catch (faceErr) {
        console.warn('[FrostSpell] Face detector unavailable, using a default mouth position', faceErr);
      }
      setStatus('ready');
      setProgress('');
      return true;
    } catch (e) {
      console.error('[FrostSpell] Hand tracking failed to load', e);
      setStatus('error');
      setError('Hand tracking could not be loaded (check your internet connection for the first load).');
      setProgress('');
      return false;
    }
  }, []);

  const start = useCallback((video: HTMLVideoElement) => {
    if (!landmarker.current || running.current) return;
    running.current = true;
    let lastVideoTime = -1;
    let n = 0;
    const loop = () => {
      if (!running.current) return;
      raf.current = requestAnimationFrame(loop);
      const lm = landmarker.current;
      if (!lm || video.readyState < 2) return;
      // Only run detection on new camera frames.
      if (video.currentTime === lastVideoTime) return;
      lastVideoTime = video.currentTime;
      const now = performance.now();
      try {
        const res = lm.detectForVideo(video, now);
        const hands = res.landmarks.map((l, i) => ({
          label: res.handedness?.[i]?.[0]?.categoryName ?? `Hand${i}`,
          score: res.handedness?.[i]?.[0]?.score ?? 1,
          landmarks: l.map((p) => ({ x: p.x, y: p.y, z: p.z })),
        }));
        let { mouth, mouthTime, mouthBlow } = frameRef.current;
        // Face every 2nd frame: mouth position + how "blowing" the mouth looks.
        if (faceDetector.current && n++ % 2 === 0) {
          const fr = faceDetector.current.detectForVideo(video, now + 0.01);
          const lm = fr.faceLandmarks[0];
          if (lm) {
            // 13 / 14 = inner upper / lower lip
            mouth = { x: (lm[13].x + lm[14].x) / 2, y: (lm[13].y + lm[14].y) / 2 };
            mouthTime = now;
            const bs = fr.faceBlendshapes[0]?.categories ?? [];
            const get = (name: string) => bs.find((c) => c.categoryName === name)?.score ?? 0;
            mouthBlow = Math.max(
              ramp(get('jawOpen'), 0.22, 0.55), // "haaa"
              ramp(get('mouthFunnel'), 0.18, 0.5), // "fuuu" (rounded lips)
              ramp(get('mouthPucker'), 0.35, 0.75), // pursed lips
            );
          } else {
            mouthBlow = 0;
          }
        }
        frameRef.current = { hands, time: now, frameId: frameRef.current.frameId + 1, mouth, mouthTime, mouthBlow };
      } catch (e) {
        console.warn('[FrostSpell] detectForVideo error', e);
      }
    };
    raf.current = requestAnimationFrame(loop);
  }, []);

  const stop = useCallback(() => {
    running.current = false;
    cancelAnimationFrame(raf.current);
    frameRef.current = { hands: [], time: 0, frameId: frameRef.current.frameId + 1, mouth: null, mouthTime: 0, mouthBlow: 0 };
  }, []);

  useEffect(
    () => () => {
      running.current = false;
      cancelAnimationFrame(raf.current);
      landmarker.current?.close();
      landmarker.current = null;
      faceDetector.current?.close();
      faceDetector.current = null;
    },
    [],
  );

  return { status, error, progress, load, start, stop, frameRef, setStatus };
}
