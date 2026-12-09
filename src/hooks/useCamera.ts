import { useCallback, useEffect, useRef, useState } from 'react';
import type { CameraStatus } from '../types';

/**
 * Webcam access. Creates a hidden <video> element that the WebGL engine uses
 * as a texture. Resolution is capped at 1280×720: plenty for hand tracking and
 * much cheaper than full HD.
 */
export function useCamera() {
  const [status, setStatus] = useState<CameraStatus>('idle');
  const [error, setError] = useState('');
  const streamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
      videoRef.current.remove();
      videoRef.current = null;
    }
  }, []);

  const start = useCallback(async (): Promise<HTMLVideoElement | null> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('unsupported');
      setError(window.isSecureContext ? 'This browser does not support camera access.' : 'Camera access needs https:// or http://localhost.');
      return null;
    }
    stop();
    setStatus('requesting');
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 60 } },
        audio: false,
      });
      streamRef.current = stream;
      const video = document.createElement('video');
      video.playsInline = true;
      video.muted = true;
      video.autoplay = true;
      video.setAttribute('playsinline', '');
      video.className = 'hidden-video';
      video.srcObject = stream;
      document.body.appendChild(video);
      videoRef.current = video;
      await video.play().catch(() => undefined);
      // Wait until we know the real frame size.
      if (!video.videoWidth) {
        await new Promise<void>((res) => {
          const done = () => res();
          video.addEventListener('loadedmetadata', done, { once: true });
          setTimeout(done, 3000);
        });
      }
      setStatus('ready');
      return video;
    } catch (e) {
      const err = e as DOMException;
      if (err.name === 'NotAllowedError' || err.name === 'SecurityError') {
        setStatus('denied');
        setError('Camera permission was denied.');
      } else if (err.name === 'NotFoundError' || err.name === 'OverconstrainedError') {
        setStatus('error');
        setError('No camera was found on this device.');
      } else if (err.name === 'NotReadableError') {
        setStatus('error');
        setError('The camera is being used by another app. Close it and try again.');
      } else {
        setStatus('error');
        setError(err.message || 'Could not start the camera.');
      }
      return null;
    }
  }, [stop]);

  useEffect(() => stop, [stop]);

  return { status, error, start, stop, videoRef, streamRef };
}
