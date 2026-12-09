import { useCallback, useEffect, useRef, useState } from 'react';
import { CameraView } from './components/CameraView';
import { CaptureModal } from './components/CaptureModal';
import { CameraIcon, RefreshIcon, SettingsIcon } from './components/Icons';
import { MagicGuide } from './components/MagicGuide';
import { Onboarding } from './components/Onboarding';
import { PermissionScreen, type LoadingStep } from './components/PermissionScreen';
import { RecordingControls } from './components/RecordingControls';
import { SettingsPanel } from './components/SettingsPanel';
import { SpellSelector } from './components/SpellSelector';
import { spellById, SPELLS } from './components/spellInfo';
import { StatusPanel } from './components/StatusPanel';
import type { MagicEngine } from './engine/MagicEngine';
import { useBreathDetection } from './hooks/useBreathDetection';
import { useCamera } from './hooks/useCamera';
import { useHandTracking } from './hooks/useHandTracking';
import { useRecording } from './hooks/useRecording';
import type { EngineStatus, SpellEvent, SpellId } from './types';
import { cameraBlockedByHost, prepareSaving } from './utils/host';

type Screen = 'welcome' | 'loading' | 'camera-denied' | 'experience';

interface Toast {
  id: number;
  text: string;
  spell: SpellId;
}

interface Capture {
  kind: 'video' | 'image';
  url: string;
  blob: Blob;
  filename: string;
  note?: string;
}

const ONBOARD_KEY = 'frost-spell-onboarded';
const stamp = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};
const readFlag = () => {
  try {
    return localStorage.getItem(ONBOARD_KEY) === '1';
  } catch {
    return false;
  }
};
const writeFlag = () => {
  try {
    localStorage.setItem(ONBOARD_KEY, '1');
  } catch {
    /* storage unavailable: onboarding just shows again next time */
  }
};

export default function App() {
  const [screen, setScreen] = useState<Screen>('welcome');
  const [demo, setDemo] = useState(false);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [selected, setSelected] = useState<SpellId | null>(null);
  const [status, setStatus] = useState<EngineStatus | null>(null);
  const [steps, setSteps] = useState<LoadingStep[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [flash, setFlash] = useState<SpellId | null>(null);
  const [onboarding, setOnboarding] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [capture, setCapture] = useState<Capture | null>(null);
  const [includeAudio, setIncludeAudio] = useState(false);
  const [showTitle, setShowTitle] = useState(true);
  const [showHandGlow, setShowHandGlow] = useState(true);
  const [mouthShape, setMouthShape] = useState(false);
  const [breathProgress, setBreathProgress] = useState(0);

  const engineRef = useRef<MagicEngine | null>(null);
  const [cameraBlocked] = useState(cameraBlockedByHost);
  useEffect(() => prepareSaving(), []);
  const lastToast = useRef<Record<string, number>>({});
  const toastId = useRef(0);

  const camera = useCamera();
  const tracker = useHandTracking();
  const breath = useBreathDetection(
    useCallback((intensity: number) => {
      // Breath is drawn continuously by the engine (Frost Mirror); the one-shot
      // "breath held" event is not needed for any spell.
      void intensity;
    }, []),
  );
  const rec = useRecording(
    useCallback(() => engineRef.current?.canvas ?? null, []),
    useCallback(() => breath.streamRef.current, [breath.streamRef]),
  );

  const setStep = (i: number, patch: Partial<LoadingStep>) => setSteps((s) => s.map((x, k) => (k === i ? { ...x, ...patch } : x)));

  /** Camera → microphone → hand tracking. Any failure except the camera keeps the experience going. */
  const enter = useCallback(async () => {
    setDemo(false);
    setScreen('loading');
    setSteps([
      { label: 'Camera', state: 'active' },
      { label: 'Microphone', state: 'pending' },
      { label: 'Hand tracking', state: 'pending' },
    ]);
    const v = await camera.start();
    if (!v) {
      setScreen('camera-denied');
      return;
    }
    setStep(0, { state: 'done' });
    setStep(1, { state: 'active' });
    const micOk = await breath.start();
    setStep(1, micOk ? { state: 'done' } : { state: 'failed', note: 'Frost Mirror will use a button' });
    setStep(2, { state: 'active' });
    const ok = await tracker.load();
    if (ok) {
      tracker.start(v);
      setStep(2, { state: 'done' });
    } else {
      setStep(2, { state: 'failed', note: 'Mouse mode' });
      tracker.setStatus('error');
    }
    await new Promise((r) => setTimeout(r, 350));
    setVideo(v);
    setScreen('experience');
    if (!readFlag()) setOnboarding(true);
  }, [camera, breath, tracker]);

  const startDemo = useCallback(() => {
    camera.stop();
    setDemo(true);
    setVideo(null);
    setScreen('experience');
    if (!readFlag()) setOnboarding(true);
  }, [camera]);

  const exitToStart = useCallback(() => {
    if (rec.recording) rec.stop();
    tracker.stop();
    breath.stop();
    camera.stop();
    setVideo(null);
    setSettingsOpen(false);
    setSelected(null);
    setScreen('welcome');
  }, [rec, tracker, breath, camera]);

  const onSpell = useCallback((e: SpellEvent) => {
    const now = performance.now();
    setFlash(e.spell);
    window.setTimeout(() => setFlash((f) => (f === e.spell ? null : f)), 700);
    if (now - (lastToast.current[e.spell] ?? 0) < 2500) return;
    lastToast.current[e.spell] = now;
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, text: spellById(e.spell).toast, spell: e.spell }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2200);
  }, []);

  const onStatus = useCallback(
    (s: EngineStatus) => {
      setStatus(s);
      setBreathProgress(breath.featuresRef.current?.hold ?? 0);
    },
    [breath.featuresRef],
  );

  // Keep engine flags in sync with the UI toggles.
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.showTitle = showTitle;
      engineRef.current.showHandGlow = showHandGlow;
      engineRef.current.useMouthShape = mouthShape;
    }
  }, [showTitle, showHandGlow, mouthShape, screen]);

  // Recording finished → open the preview.
  useEffect(() => {
    if (rec.result) {
      setCapture({
        kind: 'video',
        url: rec.result.url,
        blob: rec.result.blob,
        filename: `frost-spell-${stamp()}.${rec.result.extension}`,
        note:
          rec.result.extension === 'webm'
            ? 'Saved as WebM (your browser does not record MP4). Most editors and Instagram accept it; convert to MP4 if needed.'
            : undefined,
      });
    }
  }, [rec.result]);

  const takeScreenshot = useCallback(async () => {
    const blob = await engineRef.current?.screenshot();
    if (!blob) return;
    setCapture((old) => {
      if (old?.kind === 'image') URL.revokeObjectURL(old.url);
      return { kind: 'image', url: URL.createObjectURL(blob), blob, filename: `frost-spell-${stamp()}.png` };
    });
  }, []);

  const closeCapture = useCallback(() => {
    setCapture((c) => {
      if (c?.kind === 'image') URL.revokeObjectURL(c.url);
      return null;
    });
    if (capture?.kind === 'video') rec.discard();
  }, [capture, rec]);

  const castManual = useCallback((id: SpellId) => engineRef.current?.cast(id), []);

  // Keyboard shortcuts: 1–4 select spells, 0 = auto, Space = cast, Esc closes panels.
  useEffect(() => {
    if (screen !== 'experience') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'Escape') {
        setSettingsOpen(false);
        setOnboarding(false);
        if (capture) closeCapture();
      } else if (e.key >= '1' && e.key <= '4') {
        setSelected(SPELLS[Number(e.key) - 1].id);
      } else if (e.key === '0') {
        setSelected(null);
      } else if (e.key === ' ' && selected === 'frost') {
        e.preventDefault();
        if (engineRef.current) engineRef.current.holdBreath = true;
      } else if (e.key === ' ' && selected) {
        e.preventDefault();
        castManual(selected);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ' && engineRef.current) engineRef.current.holdBreath = false;
    };
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [screen, selected, capture, closeCapture, castManual]);

  if (screen !== 'experience') {
    return (
      <PermissionScreen
        mode={screen === 'loading' ? 'loading' : screen === 'camera-denied' ? 'camera-denied' : 'welcome'}
        steps={steps}
        cameraError={camera.error}
        cameraBlocked={cameraBlocked}
        onEnter={cameraBlocked ? startDemo : enter}
        onRetry={enter}
        onDemo={startDemo}
      />
    );
  }

  const micReady = breath.status === 'ready';
  const progress: Partial<Record<SpellId, number>> = {
    crystal: status?.pointing ? 1 : 0,
    snowman: status?.circleProgress ?? 0,
    blizzard: status?.blizzardCharge ?? 0,
    frost: Math.max(status?.frostCoverage ?? 0, micReady ? breathProgress : 0),
  };

  return (
    <div className="screen experience fade-in">
      <CameraView
        video={video}
        handFrameRef={demo || tracker.status !== 'ready' ? null : tracker.frameRef}
        selected={selected}
        breathRef={breath.featuresRef}
        engineRef={engineRef}
        onSpell={onSpell}
        onStatus={onStatus}
      />

      <div className="hud">
        <div className="hud-top">
          <div className="hud-left-space" />
          <div className="hud-right">
            <StatusPanel demo={demo} tracker={tracker.status} mic={breath.status} status={status} featuresRef={breath.featuresRef} />
            <RecordingControls
              supported={rec.supported}
              recording={rec.recording}
              elapsed={rec.elapsed}
              includeAudio={includeAudio}
              micAvailable={micReady && !demo}
              onToggleAudio={setIncludeAudio}
              onStart={() => rec.start(includeAudio && micReady)}
              onStop={rec.stop}
            />
            <button className="icon-btn glass" onClick={() => setSettingsOpen((o) => !o)} aria-label="Settings">
              <SettingsIcon size={20} />
            </button>
          </div>
        </div>

        <MagicGuide onHelp={() => setOnboarding(true)} demo={demo} />

        <SettingsPanel
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          micReady={micReady}
          sensitivity={breath.sensitivity}
          onSensitivity={breath.setSensitivity}
          onCalibrate={breath.calibrate}
          showTitle={showTitle}
          onShowTitle={setShowTitle}
          showHandGlow={showHandGlow}
          onShowHandGlow={setShowHandGlow}
          mouthShape={mouthShape}
          onMouthShape={setMouthShape}
          fps={status?.fps ?? 0}
          quality={status?.quality ?? 1}
          demo={demo}
          onExit={exitToStart}
          onEnableMic={() => breath.start()}
        />

        <div className="toasts" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast glass ${t.spell}`}>
              {spellById(t.spell).icon(22)}
              <span>{t.text}!</span>
            </div>
          ))}
        </div>

        <div className="hud-bottom">
          <button className="btn glass pill" onClick={takeScreenshot}>
            <CameraIcon size={20} /> Take a Screenshot
          </button>
          <SpellSelector
            selected={selected}
            demo={demo}
            progress={progress}
            flash={flash}
            onSelect={setSelected}
            onCast={castManual}
            onHoldBreath={(on) => {
              if (engineRef.current) engineRef.current.holdBreath = on;
            }}
            micAvailable={micReady}
          />
          <button className="btn glass pill" onClick={() => engineRef.current?.clearAll()}>
            ✦ Try Again <RefreshIcon size={20} />
          </button>
        </div>

        {rec.error && <div className="error-banner glass">{rec.error}</div>}
        {!demo && tracker.status === 'error' && (
          <div className="error-banner glass">
            {tracker.error} You can still cast with the mouse and the spell buttons.
          </div>
        )}
      </div>

      {onboarding && (
        <Onboarding
          demo={demo}
          onClose={() => {
            setOnboarding(false);
            writeFlag();
          }}
        />
      )}
      {capture && (
        <CaptureModal
          kind={capture.kind}
          url={capture.url}
          blob={capture.blob}
          filename={capture.filename}
          note={capture.note}
          onClose={closeCapture}
          onRetry={() => {
            const wasVideo = capture.kind === 'video';
            closeCapture();
            if (wasVideo) window.setTimeout(() => rec.start(includeAudio && micReady), 200);
          }}
        />
      )}
    </div>
  );
}
