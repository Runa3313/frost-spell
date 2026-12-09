import { useEffect, useRef, type MutableRefObject } from 'react';
import type { EngineStatus, MicStatus, TrackerStatus } from '../types';
import type { BreathFeatures } from '../utils/audioAnalysis';
import { MicIcon } from './Icons';

interface Props {
  demo: boolean;
  tracker: TrackerStatus;
  mic: MicStatus;
  status: EngineStatus | null;
  featuresRef: MutableRefObject<BreathFeatures | null>;
}

/** Tracking indicator + live breath meter. */
export function StatusPanel({ demo, tracker, mic, status, featuresRef }: Props) {
  const meter = useRef<HTMLDivElement>(null);
  const hold = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);

  // The meter is animated directly (no React state) at display rate.
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const f = featuresRef.current;
      if (!f || !meter.current || !hold.current) return;
      const lvl = Math.min(1, f.level / 2.2);
      meter.current.style.transform = `scaleX(${lvl.toFixed(3)})`;
      hold.current.style.transform = `scaleX(${f.hold.toFixed(3)})`;
      meter.current.classList.toggle('breathy', f.score > 0.42);
      if (label.current) label.current.textContent = f.calibrating ? 'Calibrating… stay quiet' : f.score > 0.42 ? 'Breath detected' : 'Listening';
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [featuresRef]);

  let trackText = 'Demo mode · mouse & touch';
  let trackClass = 'demo';
  if (!demo) {
    if (tracker === 'loading') {
      trackText = 'Waking up hand tracking…';
      trackClass = 'loading';
    } else if (tracker === 'error' || tracker === 'off') {
      trackText = 'Hand tracking off · use mouse';
      trackClass = 'error';
    } else {
      const n = status?.handsVisible ?? 0;
      trackText = n === 0 ? 'Show your hands' : n === 1 ? '1 hand tracked' : '2 hands tracked';
      if (status?.pointing) trackText += ' · pointing';
      trackClass = n ? 'ok' : 'idle';
    }
  }

  return (
    <div className="status-panel">
      <div className={`chip glass track ${trackClass}`} role="status" aria-live="polite">
        <span className="pulse" />
        {trackText}
      </div>
      {!demo && mic === 'ready' && (
        <div className="chip glass mic" title="Breath meter: blow gently to fill the bar">
          <MicIcon size={14} />
          <div className="meter">
            <div ref={meter} className="meter-level" />
            <div ref={hold} className="meter-hold" />
          </div>
          <span ref={label} className="mic-label">Listening</span>
        </div>
      )}
      {!demo && (mic === 'denied' || mic === 'error' || mic === 'unsupported') && (
        <div className="chip glass mic off" title="Use the Breathe button to frost the screen">
          <MicIcon size={14} /> Mic off
        </div>
      )}
    </div>
  );
}
