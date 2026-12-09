/**
 * Gesture detection — pure logic, no rendering.
 *
 * Input: smoothed hand landmarks every frame.
 * Output: a GestureFrame describing continuous states (who is pointing, how far
 * a circle has progressed, how charged the blizzard orb is) and one-shot
 * triggers (snowman / blizzard).
 *
 * Landmark indices (MediaPipe): 0 wrist, 4 thumb tip, 5/6/7/8 index MCP/PIP/DIP/TIP,
 * 9..12 middle, 13..16 ring, 17..20 pinky.
 */
import type { SpellId, Vec2, Vec3 } from '../types';
import { clamp, wrapAngle } from './math';

export interface HandInput {
  /** Stable id for the hand ('Left' / 'Right'). */
  id: string;
  /** Landmarks in "pose space": video pixels with z scaled like x. Used for shape classification. */
  pose: Vec3[];
  /** Landmarks in world/screen space (pixels, y up, origin at screen centre, mirrored). */
  screen: Vec2[];
}

export interface PointerState {
  id: string;
  tip: Vec2;
  /** Screen-space speed in px/s. */
  speed: number;
}

export interface GestureFrame {
  hands: number;
  pointers: PointerState[];
  /** Index tips of every visible hand. */
  tips: { id: string; tip: Vec2; speed: number; pointing: boolean; pinch: boolean; pinchPoint: Vec2 }[];
  palms: Vec2[];
  circleProgress: number;
  circleCenter: Vec2 | null;
  snowmanTrigger: Vec2 | null;
  blizzardCharge: number;
  blizzardCenter: Vec2 | null;
  blizzardTrigger: { center: Vec2; power: number } | null;
}

const d3 = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

interface FingerShape {
  /** Tip-to-wrist distance divided by palm length. ~2 extended, ~1 curled. */
  reach: number;
  /** Cosine between the proximal and distal segment: 1 = perfectly straight. */
  straight: number;
}

function finger(p: Vec3[], mcp: number, pip: number, tip: number, palm: number): FingerShape {
  const w = p[0];
  const a = p[mcp];
  const b = p[pip];
  const c = p[tip];
  const v1 = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const v2 = { x: c.x - b.x, y: c.y - b.y, z: c.z - b.z };
  const l1 = Math.hypot(v1.x, v1.y, v1.z) || 1;
  const l2 = Math.hypot(v2.x, v2.y, v2.z) || 1;
  return {
    reach: d3(w, c) / palm,
    straight: (v1.x * v2.x + v1.y * v2.y + v1.z * v2.z) / (l1 * l2),
  };
}

export interface HandShape {
  pointingScore: number;
  openScore: number;
}

/**
 * Classifies a single hand's shape. Uses 3D landmarks so a finger pointing
 * towards the camera (strongly foreshortened in 2D) is still read as extended.
 */
export function classifyHand(pose: Vec3[]): HandShape {
  const palm = d3(pose[0], pose[9]) || 1;
  const index = finger(pose, 5, 6, 8, palm);
  const middle = finger(pose, 9, 10, 12, palm);
  const ring = finger(pose, 13, 14, 16, palm);
  const pinky = finger(pose, 17, 18, 20, palm);

  const ext = (f: FingerShape) => clamp((f.reach - 1.25) / 0.45) * clamp((f.straight - 0.35) / 0.45);
  const curl = (f: FingerShape) => clamp((1.55 - f.reach) / 0.35);

  const indexExt = ext(index);
  const othersCurled = (curl(middle) + curl(ring) + curl(pinky)) / 3;
  const minOtherCurl = Math.min(curl(middle), curl(ring), curl(pinky) + 0.25);
  const pointingScore = indexExt * Math.min(othersCurled, minOtherCurl + 0.2);
  const openScore = (ext(index) + ext(middle) + ext(ring) + ext(pinky)) / 4;
  return { pointingScore, openScore };
}

interface HandHistory {
  samples: { t: number; x: number; y: number }[];
  pointFrames: number;
  pinch: boolean;
  pointing: boolean;
  lastTip: Vec2 | null;
  tipSpeed: number;
  lastSeen: number;
}

const CIRCLE_WINDOW = 1.5; // seconds of palm history analysed for circles
const TWO_PI = Math.PI * 2;

export class GestureDetector {
  private hist = new Map<string, HandHistory>();
  private distHist: { t: number; d: number }[] = [];
  private blizzardCharge = 0;
  private closeTime = 0;
  private snowmanCooldownUntil = 0;
  private blizzardCooldownUntil = 0;
  private lockUntil = 0;

  /** Which spells are allowed to fire from gestures (null = all, "auto" mode). */
  selected: SpellId | null = null;

  private enabled(s: SpellId) {
    return this.selected === null || this.selected === s;
  }

  /** Call when any spell fires so gestures don't immediately chain into another spell. */
  lock(seconds: number, now: number) {
    this.lockUntil = Math.max(this.lockUntil, now + seconds);
  }

  reset() {
    this.hist.clear();
    this.distHist = [];
    this.blizzardCharge = 0;
    this.closeTime = 0;
  }

  update(hands: HandInput[], now: number, dt: number, diag: number): GestureFrame {
    const frame: GestureFrame = {
      hands: hands.length,
      pointers: [],
      tips: [],
      palms: [],
      circleProgress: 0,
      circleCenter: null,
      snowmanTrigger: null,
      blizzardCharge: 0,
      blizzardCenter: null,
      blizzardTrigger: null,
    };

    // Forget hands we have not seen for a while.
    for (const [id, h] of this.hist) if (now - h.lastSeen > 0.6) this.hist.delete(id);

    const circleProgress: number[] = [];
    const circleCenters: Vec2[] = [];

    for (const hand of hands) {
      let h = this.hist.get(hand.id);
      if (!h) {
        h = { samples: [], pointFrames: 0, pinch: false, pointing: false, lastTip: null, tipSpeed: 0, lastSeen: now };
        this.hist.set(hand.id, h);
      }
      h.lastSeen = now;

      // Palm centre = average of wrist and the four finger MCP joints.
      const s = hand.screen;
      const palm = {
        x: (s[0].x + s[5].x + s[9].x + s[13].x + s[17].x) / 5,
        y: (s[0].y + s[5].y + s[9].y + s[13].y + s[17].y) / 5,
      };
      frame.palms.push(palm);

      // --- Pointing with hysteresis (needs a few consistent frames to toggle) ---
      const shape = classifyHand(hand.pose);
      if (shape.pointingScore > 0.5) h.pointFrames = Math.min(h.pointFrames + 1, 6);
      else if (shape.pointingScore < 0.3) h.pointFrames = Math.max(h.pointFrames - 1, -6);
      if (!h.pointing && h.pointFrames >= 3) h.pointing = true;
      if (h.pointing && h.pointFrames <= -2) h.pointing = false;

      const tip = s[8];
      if (h.lastTip && dt > 0) {
        const sp = Math.hypot(tip.x - h.lastTip.x, tip.y - h.lastTip.y) / dt;
        h.tipSpeed = h.tipSpeed * 0.7 + sp * 0.3;
      }
      h.lastTip = { x: tip.x, y: tip.y };
      // Pinch (thumb tip touching index tip), with hysteresis so the stroke
      // doesn't break up: on below 0.38 × palm length, off above 0.55.
      const pp = hand.pose;
      const palmLen = Math.hypot(pp[0].x - pp[9].x, pp[0].y - pp[9].y, pp[0].z - pp[9].z) || 1;
      const pinchD = Math.hypot(pp[4].x - pp[8].x, pp[4].y - pp[8].y, pp[4].z - pp[8].z) / palmLen;
      if (!h.pinch && pinchD < 0.38) h.pinch = true;
      else if (h.pinch && pinchD > 0.55) h.pinch = false;
      const pinchPoint = { x: (s[4].x + s[8].x) / 2, y: (s[4].y + s[8].y) / 2 };
      frame.tips.push({ id: hand.id, tip: { x: tip.x, y: tip.y }, speed: h.tipSpeed, pointing: h.pointing, pinch: h.pinch, pinchPoint });
      if (h.pointing && this.enabled('crystal')) {
        frame.pointers.push({ id: hand.id, tip: { x: tip.x, y: tip.y }, speed: h.tipSpeed });
      }

      // --- Circle tracking ---
      h.samples.push({ t: now, x: palm.x, y: palm.y });
      while (h.samples.length && now - h.samples[0].t > CIRCLE_WINDOW) h.samples.shift();
      const c = circleScore(h.samples, diag);
      circleProgress.push(c.progress);
      circleCenters.push(c.center);
    }

    const locked = now < this.lockUntil;

    // --- Snowman: both hands drawing circles ---
    if (hands.length >= 2 && this.enabled('snowman')) {
      // Each hand must complete most of a revolution. min() means both must work.
      const p = Math.min(circleProgress[0], circleProgress[1]);
      frame.circleProgress = p;
      frame.circleCenter = {
        x: (circleCenters[0].x + circleCenters[1].x) / 2,
        y: (circleCenters[0].y + circleCenters[1].y) / 2,
      };
      if (p >= 1 && !locked && now > this.snowmanCooldownUntil) {
        frame.snowmanTrigger = frame.circleCenter;
        this.snowmanCooldownUntil = now + 5;
        this.hist.forEach((hh) => (hh.samples = []));
      }
    }

    // --- Blizzard: hands close together, then rapidly spread apart ---
    if (hands.length >= 2 && this.enabled('blizzard')) {
      const a = frame.palms[0];
      const b = frame.palms[1];
      const d = Math.hypot(a.x - b.x, a.y - b.y) / diag;
      const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      this.distHist.push({ t: now, d });
      while (this.distHist.length && now - this.distHist[0].t > 0.6) this.distHist.shift();

      const circling = frame.circleProgress > 0.45;
      if (d < 0.17 && !circling) {
        this.closeTime += dt;
        if (this.closeTime > 0.12) this.blizzardCharge = Math.min(1, this.blizzardCharge + dt / 0.8);
      } else {
        this.closeTime = 0;
      }

      // Recent minimum distance + current distance + spread speed.
      let minD = Infinity;
      let minT = now;
      for (const s of this.distHist) if (s.d < minD) { minD = s.d; minT = s.t; }
      const spreadSpeed = (d - minD) / Math.max(0.05, now - minT);
      const wasClose = minD < 0.19 && this.blizzardCharge > 0.25;
      if (wasClose && d > 0.32 && spreadSpeed > 0.55 && !locked && now > this.blizzardCooldownUntil) {
        frame.blizzardTrigger = { center, power: clamp(0.6 + this.blizzardCharge * 0.4 + (spreadSpeed - 0.55) * 0.3, 0.6, 1.3) };
        this.blizzardCooldownUntil = now + 2.5;
        this.blizzardCharge = 0;
        this.distHist = [];
      }
      if (d >= 0.17 && !frame.blizzardTrigger) {
        // Charge decays slowly so the spread motion can still read it.
        this.blizzardCharge = Math.max(0, this.blizzardCharge - dt * 0.9);
      }
      frame.blizzardCharge = this.blizzardCharge;
      if (this.blizzardCharge > 0) frame.blizzardCenter = center;
    } else {
      this.blizzardCharge = Math.max(0, this.blizzardCharge - dt * 2);
      this.distHist = [];
      frame.blizzardCharge = this.blizzardCharge;
    }

    // While the orb is charging, pointing is suppressed so the two spells don't mix.
    if (frame.blizzardCharge > 0.2) frame.pointers = [];
    return frame;
  }
}

/**
 * Estimates how much of a circle a trajectory has drawn.
 *
 * 1. Centroid of the recent samples is taken as the circle centre.
 * 2. Mean radius must be large enough (ignores jitter) and not huge.
 * 3. Signed angle steps around the centre are summed; steps where the hand
 *    barely moved are skipped. Consistent rotation in one direction accumulates,
 *    back-and-forth motion cancels out.
 * progress = |total angle| / (0.9 × 2π) clamped to 1.
 */
function circleScore(samples: { x: number; y: number }[], diag: number): { progress: number; center: Vec2 } {
  const n = samples.length;
  if (n < 8) return { progress: 0, center: samples[n - 1] ?? { x: 0, y: 0 } };
  let cx = 0;
  let cy = 0;
  for (const s of samples) {
    cx += s.x;
    cy += s.y;
  }
  cx /= n;
  cy /= n;
  let r = 0;
  for (const s of samples) r += Math.hypot(s.x - cx, s.y - cy);
  r /= n;
  const center = { x: cx, y: cy };
  if (r < diag * 0.022 || r > diag * 0.32) return { progress: 0, center };

  let total = 0;
  let prevA = Math.atan2(samples[0].y - cy, samples[0].x - cx);
  let prev = samples[0];
  const minStep = diag * 0.004;
  for (let i = 1; i < n; i++) {
    const s = samples[i];
    if (Math.hypot(s.x - prev.x, s.y - prev.y) < minStep) continue;
    const a = Math.atan2(s.y - cy, s.x - cx);
    total += wrapAngle(a - prevA);
    prevA = a;
    prev = s;
  }
  return { progress: clamp(Math.abs(total) / (TWO_PI * 0.9)), center };
}
