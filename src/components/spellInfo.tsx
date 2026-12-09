import type { ReactNode } from 'react';
import type { SpellId } from '../types';
import { BlizzardIcon, BreathIcon, CircleHandsIcon, CrystalIcon, FrostMirrorIcon, PointIcon, SnowmanIcon, SpreadHandsIcon } from './Icons';

export interface SpellInfo {
  id: SpellId;
  name: string;
  short: string;
  instruction: string;
  demoInstruction: string;
  icon: (size?: number) => ReactNode;
  gestureIcon: (size?: number) => ReactNode;
  toast: string;
}

export const SPELLS: SpellInfo[] = [
  {
    id: 'crystal',
    name: 'Ice Crystal',
    short: 'Point',
    instruction: 'Point your index finger to create ice.',
    demoInstruction: 'Press and drag to grow ice crystals. Hold still to make them bigger.',
    icon: (s) => <CrystalIcon size={s} />,
    gestureIcon: (s) => <PointIcon size={s} />,
    toast: 'Ice Crystal',
  },
  {
    id: 'snowman',
    name: 'Snowman',
    short: 'Rotate',
    instruction: 'Move both hands in circles.',
    demoInstruction: 'Tap anywhere to summon a snowman.',
    icon: (s) => <SnowmanIcon size={s} />,
    gestureIcon: (s) => <CircleHandsIcon size={s} />,
    toast: 'Snowman Summon',
  },
  {
    id: 'blizzard',
    name: 'Blizzard',
    short: 'Open',
    instruction: 'Bring your hands together, then spread them apart.',
    demoInstruction: 'Tap anywhere to unleash a blizzard there.',
    icon: (s) => <BlizzardIcon size={s} />,
    gestureIcon: (s) => <SpreadHandsIcon size={s} />,
    toast: 'Blizzard Blast',
  },
  {
    id: 'frost',
    name: 'Frost Mirror',
    short: 'Blow',
    instruction: 'Breathe “haaa” at the mic to frost the mirror, then pinch and trace to wipe.',
    demoInstruction: 'Hold on clear glass to frost it, then drag across the frost to draw.',
    icon: (s) => <FrostMirrorIcon size={s} />,
    gestureIcon: (s) => <BreathIcon size={s} />,
    toast: 'Frost Mirror',
  },
];

export const spellById = (id: SpellId) => SPELLS.find((s) => s.id === id)!;
