import { useCallback, useEffect, useRef, useState } from 'react';

export interface Recording {
  url: string;
  blob: Blob;
  mimeType: string;
  extension: string;
  duration: number;
}

/** Prefer MP4 (plays everywhere incl. Instagram uploads), fall back to WebM. */
function pickMimeType(withAudio: boolean): { mime: string; ext: string } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = withAudio
    ? ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    : ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  for (const m of candidates) {
    if (MediaRecorder.isTypeSupported(m)) return { mime: m, ext: m.startsWith('video/mp4') ? 'mp4' : 'webm' };
  }
  return { mime: '', ext: 'webm' };
}

/**
 * Records the composited WebGL canvas (camera + magic) with MediaRecorder.
 * Optionally mixes in the microphone track.
 */
export function useRecording(getCanvas: () => HTMLCanvasElement | null, getMicStream: () => MediaStream | null) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Recording | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const timer = useRef(0);
  const streamRef = useRef<MediaStream | null>(null);

  const supported = typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';

  const start = useCallback(
    (includeAudio: boolean) => {
      const canvas = getCanvas();
      if (!canvas || !supported) {
        setError('Recording is not supported in this browser.');
        return false;
      }
      const stream = canvas.captureStream(30);
      const mic = includeAudio ? getMicStream() : null;
      mic?.getAudioTracks().forEach((t) => stream.addTrack(t.clone()));
      const hasAudio = stream.getAudioTracks().length > 0;
      const type = pickMimeType(hasAudio)!;
      let rec: MediaRecorder;
      try {
        rec = new MediaRecorder(stream, { ...(type.mime ? { mimeType: type.mime } : {}), videoBitsPerSecond: 8_000_000 });
      } catch {
        rec = new MediaRecorder(stream);
      }
      chunks.current = [];
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size) chunks.current.push(e.data);
      };
      rec.onstop = () => {
        const mime = rec.mimeType || type.mime || 'video/webm';
        const blob = new Blob(chunks.current, { type: mime });
        const duration = (performance.now() - startedAt.current) / 1000;
        setResult((old) => {
          if (old) URL.revokeObjectURL(old.url);
          return { url: URL.createObjectURL(blob), blob, mimeType: mime, extension: mime.includes('mp4') ? 'mp4' : 'webm', duration };
        });
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      };
      rec.start(250);
      recorder.current = rec;
      streamRef.current = stream;
      startedAt.current = performance.now();
      setElapsed(0);
      setError('');
      setRecording(true);
      timer.current = window.setInterval(() => setElapsed((performance.now() - startedAt.current) / 1000), 250);
      return true;
    },
    [getCanvas, getMicStream, supported],
  );

  const stop = useCallback(() => {
    window.clearInterval(timer.current);
    if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop();
    recorder.current = null;
    setRecording(false);
  }, []);

  const discard = useCallback(() => {
    setResult((old) => {
      if (old) URL.revokeObjectURL(old.url);
      return null;
    });
  }, []);

  useEffect(
    () => () => {
      window.clearInterval(timer.current);
      if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop();
      streamRef.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  return { supported, recording, elapsed, error, result, start, stop, discard };
}
