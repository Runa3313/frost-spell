import { CameraIcon, CrystalIcon, MicIcon, SparkleIcon } from './Icons';
import { SnowBackdrop } from './SnowBackdrop';

export type StepState = 'pending' | 'active' | 'done' | 'failed' | 'skipped';

export interface LoadingStep {
  label: string;
  state: StepState;
  note?: string;
}

interface Props {
  mode: 'welcome' | 'loading' | 'camera-denied';
  steps: LoadingStep[];
  cameraError?: string;
  /** The host page cannot use the camera at all (e.g. an embedded preview). */
  cameraBlocked?: boolean;
  onEnter: () => void;
  onRetry: () => void;
  onDemo: () => void;
}

/** Welcome, permission explanation, loading and "camera denied" screens. */
export function PermissionScreen({ mode, steps, cameraError, cameraBlocked, onEnter, onRetry, onDemo }: Props) {
  return (
    <div className="screen intro-screen">
      <div className="intro-sky" />
      <SnowBackdrop />
      <div className="intro-flake" aria-hidden>
        <CrystalIcon size={340} />
      </div>

      {mode === 'welcome' && (
        <div className="intro-card fade-up">
          <h1 className="brand">
            Frost Spell <span className="brand-flake">❄️</span>
          </h1>
          <p className="tagline">You are the magic.</p>
          <p className="lede">Ready to create your own winter magic?</p>
          <button className="btn btn-primary btn-large" onClick={onEnter} autoFocus>
            <SparkleIcon size={22} /> Enter the Magic
          </button>
          {cameraBlocked ? (
            <p className="host-note">
              This preview can't use the camera or microphone, so the magic follows your <b>finger or mouse</b>. Open FROST SPELL
              on its own website (https) to cast spells with your hands and breath.
            </p>
          ) : (
          <ul className="permission-list">
            <li>
              <CameraIcon size={20} />
              <span>
                <b>Camera</b> tracks your hands so the magic follows them.
              </span>
            </li>
            <li>
              <MicIcon size={20} />
              <span>
                <b>Microphone</b> listens for your breath to frost the screen.
              </span>
            </li>
          </ul>
          )}
          <p className="privacy">Everything runs in your browser. Nothing is uploaded or stored.</p>
          <p className="version">v1.4 · Frost Mirror (pinch to wipe)</p>
        </div>
      )}

      {mode === 'loading' && (
        <div className="intro-card fade-up">
          <div className="loader" aria-hidden>
            <div className="loader-ring" />
            <div className="loader-ring r2" />
            <CrystalIcon size={56} className="loader-flake" />
          </div>
          <h2 className="loading-title">Gathering the frost…</h2>
          <ul className="steps">
            {steps.map((s) => (
              <li key={s.label} className={`step ${s.state}`}>
                <span className="dot" />
                <span>{s.label}</span>
                {s.note && <em>{s.note}</em>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {mode === 'camera-denied' && (
        <div className="intro-card fade-up">
          <div className="denied-icon">
            <CameraIcon size={44} />
          </div>
          <h2>The magic needs to see your hands</h2>
          <p className="lede small">
            {cameraError || 'Camera access was blocked.'} FROST SPELL uses the camera only to find your hands. The video stays on
            your device.
          </p>
          <ol className="howto">
            <li>Click the camera icon in your browser's address bar.</li>
            <li>Choose <b>Allow</b> for camera (and microphone).</li>
            <li>Press <b>Try again</b>.</li>
          </ol>
          <div className="row gap">
            <button className="btn btn-primary" onClick={onRetry}>
              Try again
            </button>
            <button className="btn btn-ghost" onClick={onDemo}>
              Explore demo mode
            </button>
          </div>
          <p className="privacy">Demo mode works with your mouse or touch, no camera needed.</p>
        </div>
      )}
    </div>
  );
}
