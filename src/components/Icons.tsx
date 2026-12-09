/** Original line icons for FROST SPELL (stroke = currentColor). */
import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement> & { size?: number };

const base = (size = 24): SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: '0 0 48 48',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2.2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
});

export function CrystalIcon({ size, ...p }: P) {
  const arm = 'M24 24V5M24 11l-4.5-4M24 11l4.5-4M24 17.5l-6-5M24 17.5l6-5';
  return (
    <svg {...base(size)} {...p}>
      {[0, 60, 120, 180, 240, 300].map((r) => (
        <path key={r} d={arm} transform={`rotate(${r} 24 24)`} />
      ))}
      <path d="M24 19.5l3.9 2.25v4.5L24 28.5l-3.9-2.25v-4.5z" fill="currentColor" fillOpacity={0.25} />
    </svg>
  );
}

export function SnowmanIcon({ size, ...p }: P) {
  return (
    <svg {...base(size)} {...p}>
      <circle cx="24" cy="34" r="9.5" />
      <circle cx="24" cy="17.5" r="7" />
      <path d="M17.5 12.5c1.2-5.5 11.8-5.5 13 0" fill="currentColor" fillOpacity={0.25} />
      <path d="M16.5 12.8h15" />
      <circle cx="24" cy="5.5" r="1.8" fill="currentColor" />
      <circle cx="21.5" cy="17" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="26.5" cy="17" r="0.9" fill="currentColor" stroke="none" />
      <path d="M24 19l3.5 1" />
      <path d="M18 24.5c3 1.8 9 1.8 12 0" />
      <path d="M14.8 30l-6-5M33.2 30l6-5M8.8 25l-1.5-3M39.2 25l1.5-3" />
    </svg>
  );
}

export function BlizzardIcon({ size, ...p }: P) {
  return (
    <svg {...base(size)} {...p}>
      <circle cx="24" cy="24" r="4" fill="currentColor" fillOpacity={0.35} />
      {Array.from({ length: 12 }).map((_, i) => {
        const a = (i * Math.PI) / 6;
        const r1 = 8;
        const r2 = i % 2 ? 15 : 20;
        return <path key={i} d={`M${24 + Math.cos(a) * r1} ${24 + Math.sin(a) * r1}L${24 + Math.cos(a) * r2} ${24 + Math.sin(a) * r2}`} />;
      })}
      <circle cx="38" cy="10" r="1.3" fill="currentColor" />
      <circle cx="9" cy="37" r="1.3" fill="currentColor" />
      <circle cx="40" cy="36" r="1" fill="currentColor" />
    </svg>
  );
}

export function FrostMirrorIcon({ size, ...p }: P) {
  return (
    <svg {...base(size)} {...p}>
      <rect x="10" y="6" width="28" height="36" rx="13" />
      <path d="M13 22c4-1 6 2 10 1s6-4 12-2v12c-5-2-8 1-12 0s-6-3-10-1z" fill="currentColor" fillOpacity={0.28} stroke="none" />
      <path d="M17 26l3 3m0-3l-3 3M27 30l2 2m0-2l-2 2M24 14l1.5 1.5m0-1.5L24 15.5" strokeWidth={1.6} />
      <path d="M30 36v3" strokeWidth={1.8} />
      <circle cx="30" cy="40.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function PointIcon({ size, ...p }: P) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M20 26V9.5a2.5 2.5 0 015 0V23" />
      <path d="M25 22.5v-2a2.5 2.5 0 015 0V24M30 22.5a2.5 2.5 0 015 0v8c0 7-4.5 12-11 12-5 0-7.5-2.5-10-7l-3.5-6.5a2.6 2.6 0 014.3-2.9L20 30" />
    </svg>
  );
}

export function CircleHandsIcon({ size, ...p }: P) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M8 24a8 8 0 1113.5 5.8" />
      <path d="M21.5 29.8l.5-4.3 3.8 2" />
      <path d="M40 24a8 8 0 10-13.5 5.8" />
      <path d="M26.5 29.8l-.5-4.3-3.8 2" />
    </svg>
  );
}

export function SpreadHandsIcon({ size, ...p }: P) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M12 34V20m0 0v-8m0 8l-4-6m4 6l4-7M12 34l-5-5" />
      <path d="M36 34V20m0 0v-8m0 8l4-6m-4 6l-4-7M36 34l5-5" />
      <path d="M19 24h-4m14 0h4" strokeDasharray="1 3" />
      <path d="M21 21l-3 3 3 3M27 21l3 3-3 3" />
    </svg>
  );
}

export function BreathIcon({ size, ...p }: P) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M6 18h22a5 5 0 10-5-5" />
      <path d="M6 26h30a5 5 0 11-5 5" />
      <path d="M6 34h12" />
    </svg>
  );
}

export function CameraIcon({ size, ...p }: P) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M8 15h7l3-4h12l3 4h7v22H8z" />
      <circle cx="24" cy="25" r="6.5" />
    </svg>
  );
}

export function RefreshIcon({ size, ...p }: P) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M38 24a14 14 0 11-4.1-9.9" />
      <path d="M38 8v8h-8" />
    </svg>
  );
}

export function HelpIcon({ size, ...p }: P) {
  return (
    <svg {...base(size)} {...p}>
      <circle cx="24" cy="24" r="17" />
      <path d="M19 19a5 5 0 119 3c-2 1.5-4 2.3-4 5" />
      <circle cx="24" cy="33" r="1.4" fill="currentColor" />
    </svg>
  );
}

export function SettingsIcon({ size, ...p }: P) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M8 14h20M36 14h4M8 34h4M20 34h20" />
      <circle cx="32" cy="14" r="4" />
      <circle cx="16" cy="34" r="4" />
    </svg>
  );
}

export function MicIcon({ size, ...p }: P) {
  return (
    <svg {...base(size)} {...p}>
      <rect x="18" y="6" width="12" height="22" rx="6" />
      <path d="M12 23a12 12 0 0024 0M24 35v7" />
    </svg>
  );
}

export function SparkleIcon({ size, ...p }: P) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M24 6c1.4 9 3.6 11.4 12 13-8.4 1.6-10.6 4-12 13-1.4-9-3.6-11.4-12-13 8.4-1.6 10.6-4 12-13z" fill="currentColor" fillOpacity={0.3} />
      <path d="M38 30c.6 3.6 1.4 4.6 5 5.2-3.6.6-4.4 1.6-5 5.2-.6-3.6-1.4-4.6-5-5.2 3.6-.6 4.4-1.6 5-5.2z" />
    </svg>
  );
}

export function CloseIcon({ size, ...p }: P) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M14 14l20 20M34 14L14 34" />
    </svg>
  );
}

export function DownloadIcon({ size, ...p }: P) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M24 8v22M15 21l9 9 9-9M10 38h28" />
    </svg>
  );
}
