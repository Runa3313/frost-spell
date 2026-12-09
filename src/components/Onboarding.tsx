import { useState } from 'react';
import { SPELLS } from './spellInfo';

/** Short 4-step onboarding shown the first time the experience starts. */
export function Onboarding({ demo, onClose }: { demo: boolean; onClose: () => void }) {
  const [i, setI] = useState(0);
  const s = SPELLS[i];
  const last = i === SPELLS.length - 1;
  const tips: Record<string, string> = {
    crystal: 'Hold your finger still and the crystal keeps growing. Move it to leave a trail of ice.',
    snowman: 'Draw one or two big circles with both hands, about the size of a dinner plate.',
    blizzard: 'Palms almost touching until the orb glows, then throw your hands wide, fast!',
    frost: 'Breathe a long “haaa” towards the microphone, like on a cold window. Then pinch your thumb and index finger together and trace to wipe the frost and draw. No mic? Hold the button or the Space key.',
  };
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="onboarding glass fade-up" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="How to cast spells">
        <p className="eyebrow">
          Spell {i + 1} of {SPELLS.length}
        </p>
        <div className="ob-visual">
          <span className="ob-gesture">{s.gestureIcon(64)}</span>
          <span className="ob-arrow">→</span>
          <span className="ob-spell">{s.icon(64)}</span>
        </div>
        <h2>{s.name}</h2>
        <p className="ob-instr">{demo ? s.demoInstruction : s.instruction}</p>
        {!demo && <p className="ob-tip">{tips[s.id]}</p>}
        <div className="dots">
          {SPELLS.map((x, k) => (
            <button key={x.id} className={k === i ? 'on' : ''} onClick={() => setI(k)} aria-label={x.name} />
          ))}
        </div>
        <div className="row gap center">
          <button className="btn btn-ghost" onClick={onClose}>
            Skip
          </button>
          <button className="btn btn-primary" onClick={() => (last ? onClose() : setI(i + 1))}>
            {last ? 'Start casting ✨' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
}
