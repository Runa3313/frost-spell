import { useCallback, useEffect, useRef, useState } from 'react';
import type { MicStatus } from '../types';
import { BreathAnalyzer, type BreathFeatures } from '../utils/audioAnalysis';

/**
 * Microphone + breath detection. The audio is only analysed locally in the
 * browser; nothing is uploaded or stored (unless you choose to include
 * microphone audio in a recording).
 */
export function useBreathDetection(onBreath: (intensity: number) => void) {
  const [status, setStatus] = useState<MicStatus>('idle');
  const [error, setError] = useState('');
  const [sensitivity, setSensitivityState] = useState(0.55);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const analyzerRef = useRef<BreathAnalyzer | null>(null);
  const featuresRef = useRef<BreathFeatures | null>(null);
  const cbRef = useRef(onBreath);
  const raf = useRef(0);
  const enabledRef = useRef(true);
  cbRef.current = onBreath;

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    ctxRef.current?.close().catch(() => undefined);
    ctxRef.current = null;
    analyzerRef.current = null;
    featuresRef.current = null;
  }, []);

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('unsupported');
      setError('Microphone access is not available in this browser.');
      return false;
    }
    stop();
    setStatus('requesting');
    try {
      // Browser voice processing would erase the breath noise we're listening for.
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        video: false,
      });
      streamRef.current = stream;
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AC();
      ctxRef.current = ctx;
      if (ctx.state === 'suspended') await ctx.resume().catch(() => undefined);
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      src.connect(analyser);
      const an = new BreathAnalyzer(analyser);
      an.options.sensitivity = sensitivity;
      an.calibrate(performance.now() / 1000);
      analyzerRef.current = an;
      featuresRef.current = an.features;

      let last = performance.now();
      const loop = () => {
        raf.current = requestAnimationFrame(loop);
        const now = performance.now();
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);
        const hit = an.update(now / 1000, dt);
        if (hit !== null && enabledRef.current) cbRef.current(hit);
      };
      raf.current = requestAnimationFrame(loop);
      setStatus('ready');
      setError('');
      return true;
    } catch (e) {
      const err = e as DOMException;
      if (err.name === 'NotAllowedError' || err.name === 'SecurityError') {
        setStatus('denied');
        setError('Microphone permission was denied. Use the "Breathe" button for Frost Mirror.');
      } else {
        setStatus('error');
        setError('No microphone available. Use the "Breathe" button for Frost Mirror.');
      }
      return false;
    }
    // sensitivity is read once at start; later changes go through setSensitivity
  }, [stop]);

  const setSensitivity = useCallback((v: number) => {
    setSensitivityState(v);
    if (analyzerRef.current) analyzerRef.current.options.sensitivity = v;
  }, []);

  const calibrate = useCallback(() => {
    analyzerRef.current?.calibrate(performance.now() / 1000);
  }, []);

  const setEnabled = useCallback((v: boolean) => {
    enabledRef.current = v;
  }, []);

  useEffect(() => stop, [stop]);

  return { status, error, start, stop, sensitivity, setSensitivity, calibrate, featuresRef, streamRef, setEnabled };
}
