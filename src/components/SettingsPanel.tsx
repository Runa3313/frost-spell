import { CloseIcon } from './Icons';

interface Props {
  open: boolean;
  onClose: () => void;
  micReady: boolean;
  sensitivity: number;
  onSensitivity: (v: number) => void;
  onCalibrate: () => void;
  showTitle: boolean;
  onShowTitle: (v: boolean) => void;
  showHandGlow: boolean;
  mouthShape: boolean;
  onMouthShape: (v: boolean) => void;
  onShowHandGlow: (v: boolean) => void;
  fps: number;
  quality: number;
  demo: boolean;
  onExit: () => void;
  onEnableMic: () => void;
}

export function SettingsPanel(p: Props) {
  if (!p.open) return null;
  return (
    <div className="settings glass fade-up" role="dialog" aria-label="Settings">
      <div className="settings-head">
        <h3>Magic settings</h3>
        <button className="icon-btn" onClick={p.onClose} aria-label="Close settings">
          <CloseIcon size={18} />
        </button>
      </div>

      {!p.demo && (
        <section>
          <h4>Breath detection</h4>
          {p.micReady ? (
            <>
              <label className="slider">
                <span>Sensitivity</span>
                <input type="range" min={0} max={1} step={0.05} value={p.sensitivity} onChange={(e) => p.onSensitivity(Number(e.target.value))} />
                <span className="val">{Math.round(p.sensitivity * 100)}</span>
              </label>
              <p className="hint">Lower it in noisy rooms. Raise it if gentle breaths aren't noticed.</p>
              <button className="btn btn-ghost small" onClick={p.onCalibrate}>
                Recalibrate (stay quiet for 2 s)
              </button>
            </>
          ) : (
            <>
              <p className="hint">The microphone isn't active. Frost Mirror still works with the Breathe button.</p>
              <button className="btn btn-ghost small" onClick={p.onEnableMic}>
                Try enabling microphone
              </button>
            </>
          )}
        </section>
      )}

      {!p.demo && (
        <section>
          <h4>Frost Mirror</h4>
          <label className="toggle">
            <input type="checkbox" checked={p.mouthShape} onChange={(e) => p.onMouthShape(e.target.checked)} />
            <span>Open / rounded mouth also frosts the screen</span>
          </label>
          <p className="hint">Turn this off if talking or laughing frosts the screen by mistake.</p>
        </section>
      )}

      <section>
        <h4>Display</h4>
        <label className="toggle">
          <input type="checkbox" checked={p.showTitle} onChange={(e) => p.onShowTitle(e.target.checked)} />
          <span>Show “Frost Spell” title in video</span>
        </label>
        <label className="toggle">
          <input type="checkbox" checked={p.showHandGlow} onChange={(e) => p.onShowHandGlow(e.target.checked)} />
          <span>Frost glow on fingertips</span>
        </label>
      </section>

      <section className="perf">
        <span>{p.fps} fps</span>
        <span>quality {Math.round(p.quality * 100)}%</span>
      </section>

      <button className="btn btn-ghost small full" onClick={p.onExit}>
        Back to start screen
      </button>
    </div>
  );
}
