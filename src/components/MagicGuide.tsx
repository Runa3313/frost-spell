import { useState } from 'react';
import { HelpIcon } from './Icons';
import { SPELLS } from './spellInfo';

/** Compact gesture cheat-sheet (left side, collapsible so it never covers the user). */
export function MagicGuide({ onHelp, demo }: { onHelp: () => void; demo: boolean }) {
  const [open, setOpen] = useState(true);
  return (
    <aside className={`magic-guide glass ${open ? 'open' : 'closed'}`}>
      <button className="guide-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span>Magic Guide ✨</span>
        <span className="chev">{open ? '–' : '+'}</span>
      </button>
      {open && (
        <>
          <ul>
            {SPELLS.map((s) => (
              <li key={s.id}>
                <span className="g-icon">{s.gestureIcon(28)}</span>
                <span>
                  {s.name}
                  <small>({demo ? 'Click' : s.short})</small>
                </span>
              </li>
            ))}
          </ul>
          <button className="guide-help" onClick={onHelp}>
            <HelpIcon size={16} /> How to cast
          </button>
        </>
      )}
    </aside>
  );
}
