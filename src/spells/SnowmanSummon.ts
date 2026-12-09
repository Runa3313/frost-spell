/**
 * Spell 2 — SNOWMAN SUMMON
 *
 * Both hands circling → a vortex of snow forms between the hands → the vortex
 * splits into three clusters that condense into snowballs (particles flow onto
 * the sphere surfaces as the 3D balls fade in) → the balls roll and hop onto
 * each other beside the user → face, scarf, arms and a knit hat pop on.
 * The finished snowman idles with gentle sway, a head tilt and floating snow.
 */
import * as THREE from 'three';
import { createGlowMaterial, createSpriteMaterial } from '../effects/FrostShader';
import { MODE_ATTRACT, SHAPE_DOT, SHAPE_FLAKE, SHAPE_SPARKLE } from '../effects/ParticleSystem';
import { sparkleBurst, vortex } from '../effects/SnowParticles';
import { clamp, easeInOutCubic, easeOutBack, easeOutCubic, easeOutElastic, frostColor, PALETTE, rand } from '../utils/math';
import type { Vec2 } from '../types';
import type { SpellContext } from './types';

type Phase = 'none' | 'gather' | 'form' | 'stack' | 'decorate' | 'alive' | 'melt';

const T_GATHER = 1.3;
const T_FORM = 1.25;
const T_STACK = 1.5;
const T_DECORATE = 1.5;

interface Follower {
  id: number;
  gen: number;
  ball: number;
  ox: number;
  oy: number;
}

function snowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const img = g.createImageData(128, 128);
  for (let i = 0; i < 128 * 128; i++) {
    const v = 150 + Math.random() * 105;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 3);
  return t;
}

function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(17,28,59,0.55)');
  grd.addColorStop(1, 'rgba(17,28,59,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/** Builds the snowman model once; it is reused for every summon. */
class SnowmanModel {
  root = new THREE.Group();
  balls: THREE.Mesh[] = [];
  ballMats: THREE.MeshStandardMaterial[] = [];
  halos: THREE.Mesh[] = [];
  haloMats: THREE.ShaderMaterial[] = [];
  shadow: THREE.Mesh;
  shadowMat: THREE.ShaderMaterial;
  // decorations
  eyes: THREE.Object3D[] = [];
  nose: THREE.Object3D;
  smile: THREE.Object3D[] = [];
  cheeks: THREE.Mesh[] = [];
  buttons: THREE.Object3D[] = [];
  arms: THREE.Group[] = [];
  scarf: THREE.Group;
  hat: THREE.Group;
  pompom: THREE.Mesh;
  private disposables: { dispose(): void }[] = [];

  constructor() {
    const sphere = new THREE.SphereGeometry(1, 48, 32);
    const bump = snowTexture();
    this.disposables.push(sphere, bump);

    for (let i = 0; i < 3; i++) {
      const m = new THREE.MeshStandardMaterial({
        color: '#F7FCFF',
        roughness: 0.75,
        metalness: 0,
        emissive: new THREE.Color('#9fc6ff'),
        emissiveIntensity: 0.08,
        bumpMap: bump,
        bumpScale: 0.6,
        transparent: true,
        opacity: 0,
      });
      const ball = new THREE.Mesh(sphere, m);
      ball.renderOrder = 5;
      this.balls.push(ball);
      this.ballMats.push(m);
      this.root.add(ball);
      this.disposables.push(m);

      const hm = createGlowMaterial(0, new THREE.Vector3(0.74, 0.92, 1.0));
      hm.uniforms.uCore.value = 0;
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), hm);
      halo.renderOrder = 4;
      this.halos.push(halo);
      this.haloMats.push(hm);
      this.root.add(halo);
      this.disposables.push(hm, halo.geometry);
    }

    const sh = shadowTexture();
    this.shadowMat = createSpriteMaterial(sh);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.shadowMat);
    this.shadow.renderOrder = 3;
    this.root.add(this.shadow);
    this.disposables.push(sh, this.shadowMat, this.shadow.geometry);

    const coal = new THREE.MeshStandardMaterial({ color: '#1d2133', roughness: 0.35, metalness: 0.2 });
    const shine = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const carrot = new THREE.MeshStandardMaterial({ color: '#ff9a4d', roughness: 0.5, emissive: '#ff6a1a', emissiveIntensity: 0.15 });
    const twig = new THREE.MeshStandardMaterial({ color: '#6b4a3a', roughness: 0.9 });
    const knit = new THREE.MeshStandardMaterial({ color: '#C9B8FF', roughness: 0.85, emissive: '#7b5cff', emissiveIntensity: 0.08 });
    const knit2 = new THREE.MeshStandardMaterial({ color: '#82CFFF', roughness: 0.85, emissive: '#2f8fe0', emissiveIntensity: 0.1 });
    const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 });
    const smallSphere = new THREE.SphereGeometry(1, 16, 12);
    const cone = new THREE.ConeGeometry(0.17, 1, 18);
    cone.translate(0, 0.5, 0);
    const cyl = new THREE.CylinderGeometry(0.03, 0.045, 1, 8);
    cyl.translate(0, 0.5, 0);
    const dome = new THREE.SphereGeometry(1, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2);
    const torus = new THREE.TorusGeometry(1, 0.2, 14, 48);
    const box = new THREE.BoxGeometry(1, 1, 1);
    this.disposables.push(coal, shine, carrot, twig, knit, knit2, white, smallSphere, cone, cyl, dome, torus, box);

    const head = this.balls[2];
    const mid = this.balls[1];

    // Eyes with tiny highlights
    for (const sx of [-0.33, 0.33]) {
      const eye = new THREE.Group();
      const e = new THREE.Mesh(smallSphere, coal);
      e.scale.set(0.11, 0.13, 0.08);
      const s = new THREE.Mesh(smallSphere, shine);
      s.scale.setScalar(0.035);
      s.position.set(0.035, 0.045, 0.07);
      eye.add(e, s);
      eye.position.set(sx, 0.18, 0.92);
      head.add(eye);
      this.eyes.push(eye);
    }
    // Carrot nose pointing slightly to the side so it reads in a front view
    const nose = new THREE.Mesh(cone, carrot);
    nose.rotation.set(Math.PI / 2, 0, 0);
    const noseGroup = new THREE.Group();
    noseGroup.add(nose);
    noseGroup.rotation.y = -0.75;
    noseGroup.rotation.x = -0.15;
    noseGroup.position.set(0, -0.02, 0.9);
    noseGroup.scale.setScalar(0.62);
    head.add(noseGroup);
    this.nose = noseGroup;
    // Smile of coal dots
    for (let i = 0; i < 5; i++) {
      const a = -0.55 + (i / 4) * 1.1;
      const d = new THREE.Mesh(smallSphere, coal);
      d.scale.setScalar(0.045);
      d.position.set(Math.sin(a) * 0.36, -0.32 - Math.cos(a) * 0.08 + 0.08, 0.92 - Math.abs(a) * 0.1);
      head.add(d);
      this.smile.push(d);
    }
    // Rosy cheeks (soft additive glow)
    for (const sx of [-0.55, 0.55]) {
      const cm = createGlowMaterial(0, new THREE.Vector3(1.0, 0.62, 0.8));
      cm.uniforms.uCore.value = 0;
      cm.uniforms.uAlpha.value = 0;
      const c = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.3), cm);
      c.position.set(sx, -0.15, 1.05);
      c.renderOrder = 6;
      head.add(c);
      this.cheeks.push(c);
      this.disposables.push(cm, c.geometry);
    }
    // Coal buttons on the middle ball
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(smallSphere, coal);
      b.scale.setScalar(0.085);
      b.position.set(0, 0.42 - i * 0.36, 0.93 - Math.abs(i - 1) * 0.05);
      mid.add(b);
      this.buttons.push(b);
    }
    // Twig arms with a little fork
    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      const stick = new THREE.Mesh(cyl, twig);
      stick.scale.set(1, 1.15, 1);
      const fork = new THREE.Mesh(cyl, twig);
      fork.scale.set(0.8, 0.38, 0.8);
      fork.position.set(0, 0.85, 0);
      fork.rotation.z = 0.6 * side;
      const fork2 = new THREE.Mesh(cyl, twig);
      fork2.scale.set(0.7, 0.3, 0.7);
      fork2.position.set(0, 0.62, 0);
      fork2.rotation.z = -0.7 * side;
      arm.add(stick, fork, fork2);
      arm.position.set(0.88 * side, 0.2, 0);
      arm.rotation.z = -side * 1.0;
      mid.add(arm);
      this.arms.push(arm);
    }
    // Scarf around the neck (child of the head, sits at its base)
    this.scarf = new THREE.Group();
    const wrap = new THREE.Mesh(torus, knit);
    wrap.rotation.x = Math.PI / 2;
    wrap.scale.set(0.82, 0.82, 1.4);
    const stripe = new THREE.Mesh(torus, knit2);
    stripe.rotation.x = Math.PI / 2;
    stripe.scale.set(0.84, 0.84, 0.5);
    const tail = new THREE.Mesh(box, knit);
    tail.scale.set(0.26, 0.75, 0.12);
    tail.position.set(0.35, -0.42, 0.78);
    tail.rotation.z = 0.18;
    const tailStripe = new THREE.Mesh(box, knit2);
    tailStripe.scale.set(0.27, 0.1, 0.13);
    tailStripe.position.set(0.39, -0.6, 0.79);
    tailStripe.rotation.z = 0.18;
    this.scarf.add(wrap, stripe, tail, tailStripe);
    this.scarf.position.set(0, -0.86, 0);
    head.add(this.scarf);
    // Knit beanie with a fluffy pompom
    this.hat = new THREE.Group();
    const cap = new THREE.Mesh(dome, knit2);
    cap.scale.set(0.98, 0.85, 0.98);
    const brim = new THREE.Mesh(torus, knit);
    brim.rotation.x = Math.PI / 2;
    brim.scale.set(0.98, 0.98, 1.1);
    this.pompom = new THREE.Mesh(smallSphere, white);
    this.pompom.scale.setScalar(0.28);
    this.pompom.position.set(0, 0.9, 0);
    this.hat.add(cap, brim, this.pompom);
    this.hat.position.set(0, 0.42, 0);
    this.hat.rotation.z = -0.18;
    head.add(this.hat);

    this.resetDecorations();
  }

  resetDecorations() {
    const hide = (o: THREE.Object3D) => o.scale.setScalar(0.0001);
    this.eyes.forEach(hide);
    this.smile.forEach(hide);
    this.buttons.forEach(hide);
    this.arms.forEach(hide);
    hide(this.nose);
    hide(this.scarf);
    hide(this.hat);
    this.cheeks.forEach((c) => ((c.material as THREE.ShaderMaterial).uniforms.uAlpha.value = 0));
  }

  dispose() {
    this.disposables.forEach((d) => d.dispose());
  }
}

export class SnowmanSummonSpell {
  private model: SnowmanModel | null = null;
  private phase: Phase = 'none';
  private t = 0;
  private origin: Vec2 = { x: 0, y: 0 };
  private R = [60, 44, 33];
  private formPos: Vec2[] = [];
  private stackPos: Vec2[] = [];
  private followers: Follower[] = [];
  private vortexIds: number[] = [];
  private landed = [false, false, false];
  private floatAcc = 0;
  private scene: THREE.Scene;
  private lights: THREE.Light[] = [];
  private tmp = new THREE.Vector3();
  onCast?: () => void;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    const hemi = new THREE.HemisphereLight('#e8f6ff', '#6d6bb8', 1.5);
    const key = new THREE.DirectionalLight('#ffffff', 2.0);
    key.position.set(-0.6, 0.9, 1);
    const rim = new THREE.DirectionalLight('#82CFFF', 1.4);
    rim.position.set(1, 0.2, -0.6);
    this.lights = [hemi, key, rim];
    this.lights.forEach((l) => scene.add(l));
  }

  get busy() {
    return this.phase !== 'none' && this.phase !== 'alive';
  }

  private ensureModel() {
    if (!this.model) {
      this.model = new SnowmanModel();
      this.scene.add(this.model.root);
    }
    return this.model;
  }

  trigger(origin: Vec2, ctx: SpellContext) {
    if (this.busy) return;
    if (this.phase === 'alive') this.melt(ctx);
    const m = this.ensureModel();
    m.resetDecorations();
    m.root.position.set(0, 0, 0);
    m.root.rotation.set(0, 0, 0);
    m.root.scale.set(1, 1, 1);
    m.root.visible = true;

    const H = ctx.H;
    const W = ctx.W;
    const base = Math.min(H, W * 0.75);
    this.R = [base * 0.1, base * 0.074, base * 0.056];
    const [R1, R2, R3] = this.R;
    this.origin = {
      x: clamp(origin.x, -W / 2 + R1 * 3.5, W / 2 - R1 * 3.5),
      y: clamp(origin.y, -H / 2 + R1 * 2, H / 2 - R1 * 2),
    };

    // Final spot: beside the user, on the side the hands were on, low in the frame.
    const side = this.origin.x < 0 ? -1 : 1;
    let fx = side * Math.min(W * 0.3, W / 2 - R1 * 2.2);
    // Keep clear of the Magic Guide panel on the left (desktop layout).
    if (side < 0 && W > 760) fx = Math.max(fx, -W / 2 + 250 + R1 * 1.7);
    const groundY = -H / 2 + H * 0.12;
    const b1 = { x: fx, y: groundY + R1 };
    const b2 = { x: fx, y: b1.y + R1 * 0.8 + R2 * 0.78 };
    const b3 = { x: fx, y: b2.y + R2 * 0.76 + R3 * 0.82 };
    this.stackPos = [b1, b2, b3];
    // Formation: three snowballs side by side between the hands.
    const sp = R1 * 2.2;
    this.formPos = [
      { x: this.origin.x - sp * side, y: this.origin.y },
      { x: this.origin.x, y: this.origin.y + R1 * 0.2 },
      { x: this.origin.x + sp * side, y: this.origin.y },
    ];
    m.balls.forEach((b, i) => {
      b.position.set(this.formPos[i].x, this.formPos[i].y, 0);
      b.scale.setScalar(0.0001);
      b.rotation.set(0, 0, 0);
      b.userData.lastE = 0;
      m.ballMats[i].opacity = 0;
      m.haloMats[i].uniforms.uAlpha.value = 0;
    });
    m.shadowMat.uniforms.uAlpha.value = 0;
    this.landed = [false, false, false];
    this.followers = [];

    // Phase 1: a swirling vortex between the hands.
    this.vortexIds = vortex(ctx.ps, this.origin.x, this.origin.y, 280, R1 * 0.6, R1 * 3.2, 5.5, 0.25, T_GATHER + T_FORM + 1.5);
    this.phase = 'gather';
    this.t = 0;
    this.onCast?.();
  }

  /** Assign particles to points on the snowball surfaces (offsets in unit-ball space). */
  private formFollowers(ctx: SpellContext) {
    const ps = ctx.ps;
    const weights = this.R.map((r) => r * r);
    const wsum = weights.reduce((a, b) => a + b, 0);
    const pick = () => {
      let r = Math.random() * wsum;
      for (let i = 0; i < 3; i++) {
        r -= weights[i];
        if (r <= 0) return i;
      }
      return 0;
    };
    const assign = (id: number) => {
      const ball = pick();
      // Uniform point in the disc, biased to the rim so the silhouette reads.
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(rand(0.15, 1)) * 0.98;
      ps.mode[id] = MODE_ATTRACT;
      ps.k[id] = rand(16, 30);
      ps.spin[id] = rand(-2, 2);
      ps.life[id] = ps.maxLife[id] = T_FORM + T_STACK + rand(0.6, 1.2);
      this.followers.push({ id, gen: ps.gen[id], ball, ox: Math.cos(a) * r, oy: Math.sin(a) * r });
    };
    // Re-use the vortex particles so the swirl visibly turns into the snowballs.
    for (const id of this.vortexIds) if (ps.alive[id]) assign(id);
    // …and add fresh snow flowing in from the surroundings.
    const extra = Math.round(260 * ps.quality);
    for (let i = 0; i < extra; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = rand(this.R[0] * 2, this.R[0] * 5);
      const id = ps.spawn({
        x: this.origin.x + Math.cos(a) * d,
        y: this.origin.y + Math.sin(a) * d,
        life: 3,
        size: rand(3, 8),
        color: frostColor(),
        shape: Math.random() < 0.2 ? SHAPE_FLAKE : SHAPE_DOT,
        fadeIn: 0.25,
        twinkle: 0.3,
      });
      if (id >= 0) assign(id);
    }
    this.vortexIds = [];
  }

  private updateFollowers(ctx: SpellContext) {
    const ps = ctx.ps;
    const m = this.model!;
    for (const f of this.followers) {
      if (!ps.alive[f.id] || ps.gen[f.id] !== f.gen) continue;
      const b = m.balls[f.ball];
      const s = Math.max(b.scale.x, this.R[f.ball] * 0.35);
      b.getWorldPosition(this.tmp);
      ps.tx[f.id] = this.tmp.x + f.ox * s;
      ps.ty[f.id] = this.tmp.y + f.oy * s;
    }
  }

  private releaseFollowers(ctx: SpellContext) {
    const ps = ctx.ps;
    for (const f of this.followers) {
      if (!ps.alive[f.id] || ps.gen[f.id] !== f.gen) continue;
      ps.release(f.id, f.ox * 40 + rand(-20, 20), f.oy * 40 + rand(0, 40), rand(0.3, 0.9));
      ps.grav[f.id] = 30;
      ps.drag[f.id] = 2;
    }
    this.followers = [];
  }

  private puff(ctx: SpellContext, x: number, y: number, n: number) {
    const ps = ctx.ps;
    for (let i = 0; i < n * ps.quality; i++) {
      const a = rand(0, Math.PI);
      const s = rand(60, 200);
      ps.spawn({
        x: x + rand(-10, 10), y,
        vx: Math.cos(a) * s * 1.6, vy: Math.sin(a) * s * 0.6,
        life: rand(0.5, 1.1), size: rand(4, 10), color: frostColor(), alpha: 0.8,
        shape: SHAPE_DOT, drag: 3, gravity: 40,
      });
    }
  }

  update(dt: number, ctx: SpellContext) {
    if (this.phase === 'none' || !this.model) return;
    const m = this.model;
    this.t += dt;
    const ps = ctx.ps;
    const [R1, R2, R3] = this.R;
    const Rs = this.R;

    if (this.phase === 'gather') {
      // Feed the vortex with snow drawn from each hand.
      for (const p of ctx.gestures.palms) {
        if (Math.random() < 0.7) {
          ps.spawn({
            x: p.x + rand(-20, 20), y: p.y + rand(-20, 20), life: 0.7, size: rand(3, 7), color: frostColor(),
            mode: MODE_ATTRACT, tx: this.origin.x, ty: this.origin.y, k: 12, spin: 8, fadeIn: 0.1,
          });
        }
      }
      if (this.t >= T_GATHER) {
        this.phase = 'form';
        this.t = 0;
        this.formFollowers(ctx);
      }
    } else if (this.phase === 'form') {
      // Snowballs condense: each fades/scales in slightly after the previous one.
      for (let i = 0; i < 3; i++) {
        const k = clamp((this.t - 0.25 - i * 0.18) / 0.8);
        const s = Rs[i] * easeOutBack(k, 1.2);
        m.balls[i].scale.setScalar(Math.max(0.0001, s));
        m.ballMats[i].opacity = clamp(k * 1.4) * 0.97;
        m.balls[i].rotation.y += dt * 2;
        m.halos[i].position.copy(m.balls[i].position);
        m.halos[i].scale.setScalar(Rs[i] * 3.2);
        m.haloMats[i].uniforms.uAlpha.value = k * 0.45;
      }
      this.updateFollowers(ctx);
      if (this.t >= T_FORM) {
        this.phase = 'stack';
        this.t = 0;
      }
    } else if (this.phase === 'stack') {
      // Bottom ball rolls to its spot; the others hop on top in sequence.
      const hops = [
        { start: 0, dur: 0.6, arc: R1 * 0.4 },
        { start: 0.35, dur: 0.6, arc: R1 * 2.2 },
        { start: 0.75, dur: 0.6, arc: R1 * 2.6 },
      ];
      for (let i = 0; i < 3; i++) {
        const h = hops[i];
        const k = clamp((this.t - h.start) / h.dur);
        const e = easeInOutCubic(k);
        const from = this.formPos[i];
        const to = this.stackPos[i];
        const b = m.balls[i];
        b.position.x = from.x + (to.x - from.x) * e;
        b.position.y = from.y + (to.y - from.y) * e + Math.sin(k * Math.PI) * h.arc;
        b.rotation.z -= ((to.x - from.x) / Rs[i]) * (e - (b.userData.lastE ?? 0));
        b.userData.lastE = e;
        // Squash on landing
        const land = clamp((this.t - h.start - h.dur) / 0.35);
        if (k >= 1 && !this.landed[i]) {
          this.landed[i] = true;
          this.puff(ctx, to.x, to.y - Rs[i] * 0.85, i === 0 ? 30 : 18);
          ctx.shake(i === 0 ? 3 : 2);
        }
        const squash = k >= 1 ? 1 - 0.14 * Math.sin(land * Math.PI) * (1 - land) : 1;
        b.scale.set(Rs[i] / squash ** 0.5, Rs[i] * squash, Rs[i]);
        m.halos[i].position.copy(b.position);
      }
      m.shadowMat.uniforms.uAlpha.value = clamp(this.t / 0.6);
      m.shadow.position.set(this.stackPos[0].x, this.stackPos[0].y - R1 * 0.95, -50);
      m.shadow.scale.set(R1 * 3.2, R1 * 0.7, 1);
      this.updateFollowers(ctx);
      if (this.t >= T_STACK) {
        // Re-centre so the whole snowman pivots from its base for idle sway.
        const base = this.stackPos[0];
        const groundY = base.y - R1;
        m.root.position.set(base.x, groundY, 0);
        for (const o of [...m.balls, ...m.halos, m.shadow]) {
          o.position.x -= base.x;
          o.position.y -= groundY;
        }
        m.balls.forEach((b) => (b.rotation.z = 0));
        m.balls.forEach((b) => (b.rotation.y = 0));
        this.releaseFollowers(ctx);
        this.phase = 'decorate';
        this.t = 0;
        sparkleBurst(ps, base.x, groundY + R1 * 3, 50, 320, { size: [5, 14] });
      }
    } else if (this.phase === 'decorate') {
      const pop = (o: THREE.Object3D, delay: number, s: THREE.Vector3 | number) => {
        const k = clamp((this.t - delay) / 0.45);
        const e = Math.max(0.0001, easeOutElastic(k));
        if (typeof s === 'number') o.scale.setScalar(s * e);
        else o.scale.set(s.x * e, s.y * e, s.z * e);
      };
      pop(m.eyes[0], 0.0, 1);
      pop(m.eyes[1], 0.08, 1);
      pop(m.nose, 0.22, 0.62);
      m.smile.forEach((d, i) => pop(d, 0.35 + i * 0.04, 0.045));
      m.buttons.forEach((b, i) => pop(b, 0.4 + i * 0.07, 0.085));
      m.arms.forEach((a, i) => pop(a, 0.55 + i * 0.1, 0.9));
      pop(m.scarf, 0.7, 1);
      // Hat drops in from above with a bounce.
      const hk = clamp((this.t - 0.85) / 0.55);
      m.hat.scale.setScalar(Math.max(0.0001, easeOutCubic(hk * 3)));
      m.hat.position.y = 0.42 + (1 - easeOutBack(hk, 2.2)) * 2.2;
      m.cheeks.forEach((c) => ((c.material as THREE.ShaderMaterial).uniforms.uAlpha.value = clamp((this.t - 0.4) / 0.6) * 0.55));
      if (this.t > 1.25 && !m.root.userData.sparkled) {
        m.root.userData.sparkled = true;
        m.balls[2].getWorldPosition(this.tmp);
        sparkleBurst(ps, this.tmp.x, this.tmp.y + R3 * 1.2, 40, 260, { size: [5, 13] });
      }
      if (this.t >= T_DECORATE) {
        this.phase = 'alive';
        this.t = 0;
        m.root.userData.sparkled = false;
      }
    }

    if (this.phase === 'alive' || this.phase === 'decorate') {
      const tt = ctx.time;
      // Gentle idle: whole-body sway from the base, breathing, head tilt, waving arms.
      m.root.rotation.z = Math.sin(tt * 1.1) * 0.035;
      const breathe = 1 + Math.sin(tt * 2.0) * 0.012;
      m.balls[1].scale.set(R2 * (2 - breathe), R2 * breathe, R2);
      m.balls[2].rotation.z = Math.sin(tt * 0.9 + 1) * 0.12;
      m.balls[2].rotation.y = Math.sin(tt * 0.6) * 0.15;
      if (this.phase === 'alive') {
        m.arms[0].rotation.z = 1.0 + Math.sin(tt * 2.4) * 0.12;
        m.arms[1].rotation.z = -1.0 - Math.sin(tt * 3.1 + 1) * 0.28; // a little wave
        m.pompom.position.y = 0.9 + Math.abs(Math.sin(tt * 2.2)) * 0.06;
      }
      for (let i = 0; i < 3; i++) {
        m.halos[i].position.copy(m.balls[i].position);
        m.haloMats[i].uniforms.uAlpha.value = 0.3 + 0.08 * Math.sin(tt * 1.7 + i);
        m.haloMats[i].uniforms.uTime.value = tt;
      }
      // Floating snow motes around the snowman.
      this.floatAcc += dt * 10 * ps.quality;
      while (this.floatAcc > 1) {
        this.floatAcc -= 1;
        const bx = m.root.position.x + rand(-R1 * 1.8, R1 * 1.8);
        const by = m.root.position.y + rand(0, R1 * 2 + R2 * 2 + R3 * 2.5);
        ps.spawn({
          x: bx, y: by, vx: rand(-8, 8), vy: rand(10, 30), life: rand(1.5, 3), size: rand(3, 7),
          color: frostColor(), alpha: 0.8, shape: Math.random() < 0.4 ? SHAPE_SPARKLE : SHAPE_DOT,
          drag: 0.5, wobble: 25, twinkle: 0.8, fadeIn: 0.5,
        });
      }
    } else if (this.phase === 'melt') {
      const k = clamp(this.t / 0.7);
      m.root.scale.set(1 + k * 0.1, 1 - k * 0.6, 1);
      m.ballMats.forEach((mat) => (mat.opacity = 1 - k));
      m.haloMats.forEach((mat) => (mat.uniforms.uAlpha.value = 0.3 * (1 - k)));
      m.shadowMat.uniforms.uAlpha.value = 1 - k;
      if (k >= 1) {
        m.root.visible = false;
        this.phase = 'none';
      }
    }
  }

  /** Dissolve the current snowman into a burst of snow. */
  melt(ctx: SpellContext) {
    const m = this.model;
    if (!m || this.phase === 'none' || this.phase === 'melt') return;
    const ps = ctx.ps;
    this.releaseFollowers(ctx);
    for (let i = 0; i < 3; i++) {
      m.balls[i].getWorldPosition(this.tmp);
      const r = Math.max(4, m.balls[i].scale.y);
      for (let j = 0; j < 60 * ps.quality; j++) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * r;
        ps.spawn({
          x: this.tmp.x + Math.cos(a) * d, y: this.tmp.y + Math.sin(a) * d,
          vx: Math.cos(a) * rand(40, 160), vy: Math.sin(a) * rand(40, 160) + 40,
          life: rand(0.8, 1.8), size: rand(3, 9), color: PALETTE.frost,
          shape: Math.random() < 0.3 ? SHAPE_FLAKE : SHAPE_DOT, drag: 2, gravity: 90, wobble: 20,
        });
      }
    }
    this.phase = 'melt';
    this.t = 0;
  }

  clear(ctx?: SpellContext) {
    if (ctx) this.melt(ctx);
    else if (this.model) {
      this.model.root.visible = false;
      this.phase = 'none';
    }
  }

  dispose() {
    if (this.model) {
      this.scene.remove(this.model.root);
      this.model.dispose();
    }
    this.lights.forEach((l) => this.scene.remove(l));
  }
}
