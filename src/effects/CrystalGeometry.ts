/**
 * Procedural dendritic snow-crystal geometry.
 *
 * Real snow crystals grow as six identical arms; each arm sprouts side
 * branches at 60°, mirrored on both sides, and branches sprout sub-branches.
 * We generate one arm as a list of line segments (in arm-local space), mirror
 * the side branches, and rotate it six times.
 *
 * Every vertex stores `aT` = the normalised "path distance" from the centre,
 * i.e. the moment that point is reached by the growth front. The shader reveals
 * fragments where aT < uGrow, so increasing uGrow makes the crystal genuinely
 * grow outward from the centre: spines first, then branches as the spine passes
 * their base, then sub-branches.
 *
 * Each segment becomes a camera-facing quad wide enough for a soft glow halo;
 * `aAcross` (-1..1) + `aCore` let the shader draw a crisp core with glow.
 */
import * as THREE from 'three';
import { mulberry32 } from '../utils/math';

interface Seg {
  ax: number; ay: number; bx: number; by: number;
  /** path distance at start/end (un-normalised) */
  ta: number; tb: number;
  /** core half-width at start/end */
  wa: number; wb: number;
}

export interface CrystalData {
  geometry: THREE.BufferGeometry;
  /** Points on the crystal (arm tips / branch tips) used for sparkles and shattering. */
  tips: { x: number; y: number }[];
  samples: { x: number; y: number }[];
  /** Outer radius (local units) */
  radius: number;
}

export interface CrystalParams {
  seed: number;
  /** Detail level: 1 = full (main crystal), 0 = minimal (trail crystals) */
  detail: number;
}

const DEG60 = Math.PI / 3;

function buildArm(rng: () => number, detail: number): Seg[] {
  const segs: Seg[] = [];
  const L = 1; // arm length in local units
  const spineW = 0.03 + rng() * 0.012;
  // Main spine split into a few pieces so width can taper.
  const spinePieces = 4;
  for (let i = 0; i < spinePieces; i++) {
    const a = (i / spinePieces) * L;
    const b = ((i + 1) / spinePieces) * L;
    segs.push({ ax: a, ay: 0, bx: b, by: 0, ta: a, tb: b, wa: spineW * (1 - (i / spinePieces) * 0.55), wb: spineW * (1 - ((i + 1) / spinePieces) * 0.55) });
  }

  // Side branches: symmetric pairs at ±60°.
  const nBranches = detail > 0.5 ? 3 + Math.floor(rng() * 3) : 2;
  const style = rng(); // varies the overall "personality" of the crystal
  for (let b = 0; b < nBranches; b++) {
    const p = 0.18 + (b / nBranches) * 0.68 + (rng() - 0.5) * 0.08;
    const taper = 1 - p;
    let len = L * taper * (0.35 + rng() * 0.45);
    if (style < 0.3) len *= 0.6; // stubby, plate-like
    const ang = style > 0.75 ? DEG60 * 0.85 : DEG60;
    const bw = spineW * 0.7 * (1 - p * 0.5);
    for (const side of [1, -1]) {
      const dx = Math.cos(ang) * len;
      const dy = Math.sin(ang) * len * side;
      segs.push({ ax: p, ay: 0, bx: p + dx, by: dy, ta: p, tb: p + len, wa: bw, wb: bw * 0.45 });

      // Sub-branches (only for detailed crystals)
      if (detail > 0.5 && len > 0.14) {
        const nSub = 1 + Math.floor(rng() * 2);
        for (let s = 0; s < nSub; s++) {
          const q = 0.3 + (s / nSub) * 0.5 + rng() * 0.1;
          const sx = p + dx * q;
          const sy = dy * q;
          const slen = len * (1 - q) * (0.35 + rng() * 0.35);
          // Sub-branches leave the branch at ±60° relative to it, pointing outward (parallel to the spine).
          const t0 = p + len * q;
          for (const sub of [1, -1]) {
            const baseAng = ang * side;
            const sa = baseAng + sub * DEG60;
            // Skip sub-branches that would fold back into the spine.
            if (Math.abs(sa) > Math.PI * 0.75) continue;
            segs.push({ ax: sx, ay: sy, bx: sx + Math.cos(sa) * slen, by: sy + Math.sin(sa) * slen, ta: t0, tb: t0 + slen, wa: bw * 0.55, wb: bw * 0.25 });
          }
        }
      }
    }
  }

  // Tip ornament: a small arrowhead or plate at the end of the spine.
  if (rng() > 0.35) {
    const tl = 0.12 + rng() * 0.06;
    for (const side of [1, -1]) {
      segs.push({ ax: L * 0.9, ay: 0, bx: L * 0.9 + Math.cos(DEG60) * tl, by: Math.sin(DEG60) * tl * side, ta: L * 0.9, tb: L * 0.9 + tl, wa: spineW * 0.45, wb: spineW * 0.2 });
    }
  }
  return segs;
}

/** Hexagon rings connecting the arms (sector plates look). */
function hexRing(r: number, w: number, t: number): Seg[] {
  const segs: Seg[] = [];
  for (let i = 0; i < 6; i++) {
    const a0 = i * DEG60;
    const a1 = (i + 1) * DEG60;
    segs.push({ ax: Math.cos(a0) * r, ay: Math.sin(a0) * r, bx: Math.cos(a1) * r, by: Math.sin(a1) * r, ta: t, tb: t + r * 0.5, wa: w, wb: w });
  }
  return segs;
}

export function generateCrystal({ seed, detail }: CrystalParams): CrystalData {
  const rng = mulberry32(seed);
  const arm = buildArm(rng, detail);
  const all: Seg[] = [];
  const tips: { x: number; y: number }[] = [];

  for (let k = 0; k < 6; k++) {
    const a = k * DEG60;
    const c = Math.cos(a);
    const s = Math.sin(a);
    for (const g of arm) {
      all.push({
        ax: g.ax * c - g.ay * s, ay: g.ax * s + g.ay * c,
        bx: g.bx * c - g.by * s, by: g.bx * s + g.by * c,
        ta: g.ta, tb: g.tb, wa: g.wa, wb: g.wb,
      });
      if (g.wb < g.wa * 0.6 || g.bx >= 0.99) tips.push({ x: g.bx * c - g.by * s, y: g.bx * s + g.by * c });
    }
  }
  if (detail > 0.5) {
    all.push(...hexRing(0.16 + rng() * 0.05, 0.012, 0.16));
    if (rng() > 0.4) all.push(...hexRing(0.34 + rng() * 0.08, 0.008, 0.36));
  } else {
    all.push(...hexRing(0.2, 0.014, 0.2));
  }

  // Normalise path distances so the outermost tip reaches 1.
  let maxT = 0;
  for (const g of all) maxT = Math.max(maxT, g.tb);

  // Build quads. Glow halo is `halo` × core width.
  const halo = 4.0;
  const nQ = all.length;
  const pos = new Float32Array(nQ * 4 * 3);
  const aT = new Float32Array(nQ * 4);
  const aAcross = new Float32Array(nQ * 4);
  const aCore = new Float32Array(nQ * 4);
  const idx = new Uint32Array(nQ * 6);
  const samples: { x: number; y: number }[] = [];

  all.forEach((g, q) => {
    const dx = g.bx - g.ax;
    const dy = g.by - g.ay;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    const ha = g.wa * halo;
    const hb = g.wb * halo;
    // Extend slightly along the segment so joints overlap smoothly.
    const ex = ux * g.wa * 1.2;
    const ey = uy * g.wa * 1.2;
    const verts = [
      [g.ax - ex + nx * ha, g.ay - ey + ny * ha, g.ta, 1, 1 / halo],
      [g.ax - ex - nx * ha, g.ay - ey - ny * ha, g.ta, -1, 1 / halo],
      [g.bx + ex + nx * hb, g.by + ey + ny * hb, g.tb, 1, 1 / halo],
      [g.bx + ex - nx * hb, g.by + ey - ny * hb, g.tb, -1, 1 / halo],
    ];
    verts.forEach((v, j) => {
      const vi = q * 4 + j;
      pos[vi * 3] = v[0];
      pos[vi * 3 + 1] = v[1];
      pos[vi * 3 + 2] = 0;
      aT[vi] = v[2] / maxT;
      aAcross[vi] = v[3];
      aCore[vi] = v[4];
    });
    const b = q * 4;
    idx.set([b, b + 1, b + 2, b + 1, b + 3, b + 2], q * 6);
    for (let s = 0; s < 3; s++) {
      const t = Math.random();
      samples.push({ x: g.ax + dx * t, y: g.ay + dy * t });
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('aT', new THREE.BufferAttribute(aT, 1));
  geometry.setAttribute('aAcross', new THREE.BufferAttribute(aAcross, 1));
  geometry.setAttribute('aCore', new THREE.BufferAttribute(aCore, 1));
  geometry.setIndex(new THREE.BufferAttribute(idx, 1));
  geometry.computeBoundingSphere();
  return { geometry, tips, samples, radius: 1.1 };
}
