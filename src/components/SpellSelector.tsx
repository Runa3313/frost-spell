import type { SpellId } from '../types';
import { SparkleIcon } from './Icons';
import { SPELLS } from './spellInfo';

interface Props {
  selected: SpellId | null;
  demo: boolean;
  /** 0..1 progress per spell for gesture feedback rings. */
  progress: Partial<Record<SpellId, number>>;
  flash: SpellId | null;
  onSelect: (id: SpellId | null) => void;
  onCast: (id: SpellId) => void;
  /** Frost Mirror: hold the button to breathe. */
  onHoldBreath: (on: boolean) => void;
  micAvailable: boolean;
}

const R = 33;
const C = 2 * Math.PI * R;

/** Floating spell selector with instruction bubble and manual "Cast" fallback. */
export function SpellSelector({ selected, demo, progress, flash, onSelect, onCast, onHoldBreath, micAvailable }: Props) {
  const info = SPELLS.find((s) => s.id === selected);
  let instruction = info ? (demo ? info.demoInstruction : info.instruction) : demo ? 'Press & drag to make ice, or pick a spell.' : 'All spells are listening. Try any gesture!';
  if (info?.id === 'frost' && !demo && !micAvailable) instruction = 'Microphone is off. Hold the button to frost the screen.';

  return (
    <div className="spell-dock">
      <div className="instruction glass" key={selected ?? 'auto'}>
        <span className="instr-text">
          {info && <span className="instr-icon">{info.gestureIcon(20)}</span>}
          {instruction}
        </span>
        {info &&
          (info.id === 'frost' ? (
            <button
              className="btn btn-cast"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                onHoldBreath(true);
              }}
              onPointerUp={() => onHoldBreath(false)}
              onPointerCancel={() => onHoldBreath(false)}
              onContextMenu={(e) => e.preventDefault()}
            >
              <SparkleIcon size={16} /> Hold to breathe
            </button>
          ) : (
            <button className="btn btn-cast" onClick={() => onCast(info.id)}>
              <SparkleIcon size={16} /> Cast
            </button>
          )
        )}
        {!info && <span className="auto-chip">Auto</span>}
      </div>
      <div className="spells" role="radiogroup" aria-label="Spells">
        {SPELLS.map((s) => {
          const active = selected === s.id;
          const p = Math.max(0, Math.min(1, progress[s.id] ?? 0));
          return (
            <button
              key={s.id}
              role="radio"
              aria-checked={active}
              className={`spell ${s.id} ${active ? 'active' : ''} ${flash === s.id ? 'flash' : ''}`}
              onClick={() => onSelect(active ? null : s.id)}
              title={active ? 'Click again for Auto mode' : `Select ${s.name}`}
            >
              <span className="orb">
                <svg className="progress" viewBox="0 0 76 76" aria-hidden>
                  <circle cx="38" cy="38" r={R} className="track" />
                  <circle cx="38" cy="38" r={R} className="bar" strokeDasharray={C} strokeDashoffset={C * (1 - p)} />
                </svg>
                {s.icon(34)}
              </span>
              <span className="label">{s.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
