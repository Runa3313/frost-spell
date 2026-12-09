import { useEffect, useRef, type MutableRefObject } from 'react';
import { MagicEngine } from '../engine/MagicEngine';
import type { BreathReading, EngineStatus, RawHandFrame, SpellEvent, SpellId } from '../types';

interface Props {
  video: HTMLVideoElement | null;
  handFrameRef: MutableRefObject<RawHandFrame> | null;
  selected: SpellId | null;
  breathRef: MutableRefObject<BreathReading | null>;
  engineRef: MutableRefObject<MagicEngine | null>;
  onSpell: (e: SpellEvent) => void;
  onStatus: (s: EngineStatus) => void;
}

/**
 * Hosts the WebGL canvas where the mirrored camera feed and every effect are
 * composited. The engine lives outside React's render cycle.
 */
export function CameraView({ video, handFrameRef, selected, breathRef, engineRef, onSpell, onStatus }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const cb = useRef({ onSpell, onStatus });
  cb.current = { onSpell, onStatus };

  useEffect(() => {
    const engine = new MagicEngine(host.current!, {
      onSpell: (e) => cb.current.onSpell(e),
      onStatus: (s) => cb.current.onStatus(s),
    });
    engineRef.current = engine;
    engine.start();
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [engineRef]);

  useEffect(() => {
    engineRef.current?.setVideo(video);
  }, [video, engineRef]);

  useEffect(() => {
    engineRef.current?.setHandSource(handFrameRef ? () => handFrameRef.current : null);
  }, [handFrameRef, engineRef]);

  useEffect(() => {
    engineRef.current?.setBreathSource(() => breathRef.current);
  }, [breathRef, engineRef]);

  useEffect(() => {
    engineRef.current?.setSelected(selected);
  }, [selected, engineRef]);

  return <div ref={host} className="camera-view" />;
}
