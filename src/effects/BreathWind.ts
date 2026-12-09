/**
 * Breath made visible.
 *
 * While the user blows, the gust strength (0..~1.3) drives, every frame:
 *  - a cloud of cold "white breath" puffing out of the mouth and swelling as it
 *    drifts towards the camera (soft particles that grow),
 *  - a spray of snowflakes and glitter flying outward from the mouth, also
 *    growing, which reads as wind blowing *at* the viewer,
 *  - a gentle push on every snowflake already on screen,
 *  - a cold glow at the lips.
 * The frozen-glass effect itself lives in FrostMirror.
 */
import * as THREE from 'three';
import { createGlowMaterial } from './FrostShader';
import { SHAPE_DOT, SHAPE_FLAKE, SHAPE_SPARKLE } from './ParticleSystem';
import { clamp, frostColor, PALETTE, rand } from '../utils/math';
import type { SpellContext } from '../spells/types';

export class BreathWind {
  private glow: THREE.Mesh;
  private glowMat = createGlowMaterial(0, new THREE.Vector3(0.74, 0.92, 1.0));
  private fogAcc = 0;
  private snowAcc = 0;
  private shown = 0;

  constructor(scene: THREE.Scene) {
    this.glowMat.uniforms.uCore.value = 0.2;
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.glowMat);
    this.glow.renderOrder = 19;
    this.glow.visible = false;
    scene.add(this.glow);
  }

  update(dt: number, ctx: SpellContext, gust: number) {
    const ps = ctx.ps;
    const m = ctx.mouth;
    const diag = Math.hypot(ctx.W, ctx.H);
    const scale = Math.min(ctx.W, ctx.H) / 700;

    this.shown += (gust - this.shown) * Math.min(1, dt * 10);
    this.glow.visible = this.shown > 0.02;
    if (this.glow.visible) {
      this.glow.position.set(m.x, m.y, 0);
      this.glow.scale.setScalar(Math.min(ctx.W, ctx.H) * (0.18 + this.shown * 0.12));
      this.glowMat.uniforms.uAlpha.value = clamp(this.shown) * 0.55;
    }
    if (gust <= 0.02) return;

    // 1) White breath cloud: big, faint, swelling puffs.
    this.fogAcc += dt * 75 * gust * Math.max(0.6, ps.quality);
    while (this.fogAcc > 1) {
      this.fogAcc -= 1;
      const a = Math.random() * Math.PI * 2;
      const sp = rand(40, 140) * scale * (0.6 + gust * 0.6);
      ps.spawn({
        x: m.x + rand(-8, 8) * scale,
        y: m.y + rand(-6, 6) * scale,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp * 0.75 + 10,
        life: rand(1.0, 1.7),
        size: rand(30, 55) * scale,
        grow: rand(1.0, 1.5),
        color: Math.random() < 0.7 ? PALETTE.frost : PALETTE.ice,
        alpha: rand(0.16, 0.26),
        shape: SHAPE_DOT,
        drag: 1.4,
        fadeIn: 0.15,
      });
    }

    // 2) Snow spray flying out of the mouth towards the camera.
    this.snowAcc += dt * 160 * gust * Math.max(0.6, ps.quality);
    while (this.snowAcc > 1) {
      this.snowAcc -= 1;
      if (ps.available < 300) break;
      const a = Math.random() * Math.PI * 2;
      const sp = rand(160, 720) * scale * (0.5 + gust * 0.6);
      const r = Math.random();
      ps.spawn({
        x: m.x + rand(-10, 10) * scale,
        y: m.y + rand(-8, 8) * scale,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp * 0.8,
        life: rand(0.8, 1.6),
        size: rand(3, 7) * scale,
        grow: rand(0.7, 1.3),
        color: r < 0.15 ? PALETTE.lavender : frostColor(),
        alpha: rand(0.6, 1),
        shape: r < 0.45 ? SHAPE_FLAKE : r < 0.7 ? SHAPE_SPARKLE : SHAPE_DOT,
        drag: 0.9,
        gravity: 20,
        wobble: 40,
        twinkle: 0.4,
      });
    }

    // 3) Blow everything already on screen away from the mouth.
    ps.impulse(m.x, m.y, diag * 0.6, 700 * gust * dt, 0.18);

  }

  dispose() {
    this.glowMat.dispose();
    this.glow.geometry.dispose();
  }
}
