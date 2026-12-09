/**
 * MagicEngine — owns the WebGL canvas and the frame loop.
 *
 * Everything (mirrored webcam, breath frost, particles, crystals, snowman, mist,
 * title) is rendered into ONE canvas, so screenshots and recordings capture the
 * camera and the magic together.
 *
 * Coordinate system: orthographic camera in CSS pixels, origin at the screen
 * centre, y up. MediaPipe's normalized landmarks are mapped through the same
 * "cover" transform used to draw the video, so effects line up with the hands.
 */
import * as THREE from 'three';
import { createBackgroundMaterial, createSpriteMaterial } from '../effects/FrostShader';
import { ParticleSystem, SHAPE_DOT, SHAPE_SPARKLE } from '../effects/ParticleSystem';
import { Snowfall } from '../effects/SnowParticles';
import { BreathWind } from '../effects/BreathWind';
import { FrostMirror } from '../effects/FrostMirror';
import { BlizzardBlastSpell } from '../spells/BlizzardBlast';
import { IceCrystalSpell } from '../spells/IceCrystal';
import { SnowmanSummonSpell } from '../spells/SnowmanSummon';
import { handsCenter, type PointerInfo, type SpellContext } from '../spells/types';
import type { BreathReading, EngineStatus, RawHandFrame, SpellEvent, SpellId, Vec2, Vec3 } from '../types';
import { GestureDetector, type GestureFrame, type HandInput } from '../utils/gestureDetection';
import { clamp, damp, frostColor, PALETTE, rand } from '../utils/math';
import { PointSetFilter } from '../utils/oneEuro';

interface HandSlot {
  filter: PointSetFilter;
  norm: Vec3[];
  pose: Vec3[];
  screen: Vec2[];
  lastSeen: number;
}

const EMPTY_GESTURES: GestureFrame = {
  hands: 0, pointers: [], tips: [], palms: [], circleProgress: 0, circleCenter: null,
  snowmanTrigger: null, blizzardCharge: 0, blizzardCenter: null, blizzardTrigger: null,
};

export interface EngineOptions {
  onSpell?: (e: SpellEvent) => void;
  onStatus?: (s: EngineStatus) => void;
}

export class MagicEngine {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.OrthographicCamera;
  private bgMat = createBackgroundMaterial();
  private bg: THREE.Mesh;
  private videoTex: THREE.VideoTexture | null = null;
  private video: HTMLVideoElement | null = null;
  private title: THREE.Mesh;
  private titleMat: THREE.ShaderMaterial;
  private titleTex: THREE.CanvasTexture;
  private titleCanvas = document.createElement('canvas');

  readonly ps: ParticleSystem;
  private snowfall: Snowfall;
  private breathWind: BreathWind;
  private breathSource: (() => BreathReading | null) | null = null;
  private gust = 0;
  /** Synthetic breath for the Summon button / demo (seconds left). */
  private fakeBreath = 0;
  private mouth: Vec2 = { x: 0, y: 0 };
  private mouthSeen = -10;
  readonly crystal: IceCrystalSpell;
  readonly snowman: SnowmanSummonSpell;
  readonly blizzard: BlizzardBlastSpell;
  readonly frostMirror: FrostMirror;
  /** Where breath comes from when it isn't the real mouth (tap & hold, manual cast). */
  private breathAt: Vec2 | null = null;
  private wasForming = false;
  private gestures = new GestureDetector();
  private lastGestures: GestureFrame = EMPTY_GESTURES;

  private W = 1;
  private H = 1;
  private maxDpr = Math.min(window.devicePixelRatio || 1, 1.75);
  private dpr = this.maxDpr;
  private raf = 0;
  private running = false;
  private lastT = 0;
  private time = 0;
  private shakeAmt = 0;
  private frostLevel = 0;
  private fpsAcc = 0;
  private fpsFrames = 0;
  private fps = 60;
  private slowTime = 0;
  private fastTime = 0;
  private statusAcc = 0;
  private handSource: (() => RawHandFrame | null) | null = null;
  private lastHandFrame = -1;
  private slots = new Map<string, HandSlot>();
  private handInputs: HandInput[] = [];
  private pointer: PointerInfo = { x: 0, y: 0, down: false, idle: 99, speed: 0, inside: false, consumed: false };
  /** What the current mouse/touch press does: grow crystals, wipe frost or breathe frost. */
  private stroke: 'none' | 'wipe' | 'breathe' = 'none';
  private lastWipe: Vec2 | null = null;
  private fingerWipe = new Map<string, Vec2>();
  private mouthBlow = 0;
  private mouthBlowHold = 0;
  /** Use the camera's view of the mouth (open / pursed) as breath too. */
  useMouthShape = false;
  /** Hold-to-breathe button / Space key. */
  holdBreath = false;
  private resizeObs: ResizeObserver;
  private ctx: SpellContext;
  private opts: EngineOptions;
  private spellLockUntil = 0;
  selected: SpellId | null = null;
  showTitle = true;
  showHandGlow = true;

  constructor(private container: HTMLElement, opts: EngineOptions = {}) {
    this.opts = opts;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.setClearColor('#111C3B');
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'magic-canvas';
    container.appendChild(this.canvas);

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 4000);
    this.camera.position.z = 1500;

    this.bg = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.bgMat);
    this.bg.renderOrder = -100;
    this.bg.position.z = -1200;
    this.scene.add(this.bg);

    this.titleTex = new THREE.CanvasTexture(this.titleCanvas);
    this.titleMat = createSpriteMaterial(this.titleTex);
    this.title = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.titleMat);
    this.title.renderOrder = 60;
    this.scene.add(this.title);

    this.ps = new ParticleSystem(this.isMobile() ? 6000 : 10000);
    this.scene.add(this.ps.points);
    this.snowfall = new Snowfall(this.ps);
    this.breathWind = new BreathWind(this.scene);
    this.crystal = new IceCrystalSpell(this.scene);
    this.snowman = new SnowmanSummonSpell(this.scene);
    this.blizzard = new BlizzardBlastSpell(this.scene);
    this.frostMirror = new FrostMirror();
    this.bgMat.uniforms.uFog.value = this.frostMirror.texture;
    this.bgMat.uniforms.uHasFog.value = 1;

    this.crystal.onCast = () => this.emit('crystal', 'gesture');
    this.snowman.onCast = () => this.emit('snowman', 'gesture');
    this.blizzard.onCast = () => this.emit('blizzard', 'gesture');

    this.ctx = {
      scene: this.scene,
      ps: this.ps,
      W: 1,
      H: 1,
      time: 0,
      selected: null,
      gestures: EMPTY_GESTURES,
      pointer: this.pointer,
      shake: (a) => (this.shakeAmt = Math.max(this.shakeAmt, a)),
      frost: (a) => (this.frostLevel = Math.max(this.frostLevel, a)),
      snowBoost: (a) => (this.snowfall.boost = Math.max(this.snowfall.boost, a)),
      mouth: this.mouth,
      mouthTracked: false,
      gust: 0,
    };

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();
    this.bindPointer();
    if (document.fonts) document.fonts.ready.then(() => this.drawTitle()).catch(() => undefined);
  }

  private isMobile() {
    return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  }

  private pendingEvent: { spell: SpellId; source: string } | null = null;

  private emit(spell: SpellId, source: string) {
    // Manual casts set a pending source so the UI shows the correct label.
    const src = this.pendingEvent?.spell === spell ? this.pendingEvent.source : source;
    if (this.pendingEvent?.spell === spell) this.pendingEvent = null;
    this.opts.onSpell?.({ spell, source: src });
  }

  /* ---------------------------------------------------------------- */
  /* Inputs                                                           */
  /* ---------------------------------------------------------------- */

  setVideo(video: HTMLVideoElement | null) {
    this.video = video;
    this.videoTex?.dispose();
    this.videoTex = null;
    if (video) {
      this.videoTex = new THREE.VideoTexture(video);
      this.videoTex.minFilter = THREE.LinearFilter;
      this.videoTex.magFilter = THREE.LinearFilter;
      this.videoTex.generateMipmaps = false;
      this.bgMat.uniforms.uVideo.value = this.videoTex;
    }
    this.bgMat.uniforms.uHasVideo.value = video ? 1 : 0;
    this.updateCover();
  }

  setHandSource(fn: (() => RawHandFrame | null) | null) {
    this.handSource = fn;
  }

  /** Live breath reading (polled every frame to drive the visible wind). */
  setBreathSource(fn: (() => BreathReading | null) | null) {
    this.breathSource = fn;
  }

  setSelected(spell: SpellId | null) {
    this.selected = spell;
    this.gestures.selected = spell;
  }

  /** Manual activation from the UI (accessibility / fallback). */
  cast(spell: SpellId, at?: Vec2) {
    const c = this.ctx;
    this.pendingEvent = { spell, source: 'manual' };
    switch (spell) {
      case 'crystal': {
        const tip = c.gestures.tips[0]?.tip;
        const p = at ?? tip ?? { x: -this.W * 0.16, y: this.H * 0.12 };
        this.crystal.castAt(p.x, p.y, c);
        break;
      }
      case 'snowman':
        this.snowman.trigger(at ?? handsCenter(c, { x: 0, y: -this.H * 0.05 }), c);
        break;
      case 'blizzard':
        this.blizzard.castAt(at ?? handsCenter(c, { x: 0, y: 0 }));
        break;
      case 'frost':
        // No microphone needed: play a synthetic breath (from the tapped spot or the mouth).
        this.fakeBreath = 1.8;
        this.breathAt = at ? { ...at } : null;
        break;
    }
  }

  /** Remove every active effect ("Try Again"). */
  clearAll() {
    this.crystal.clear(this.ctx);
    this.snowman.clear(this.ctx);
    this.blizzard.clear();
    this.frostMirror.clear();
    this.ps.clear();
    this.gestures.reset();
    this.frostLevel = 0;
    this.snowfall.boost = 0;
  }

  private bindPointer() {
    const c = this.canvas;
    const toWorld = (e: PointerEvent) => {
      const r = c.getBoundingClientRect();
      return { x: e.clientX - r.left - this.W / 2, y: this.H / 2 - (e.clientY - r.top) };
    };
    let lastMove = performance.now();
    c.addEventListener('pointermove', (e) => {
      const p = toWorld(e);
      const now = performance.now();
      const dt = Math.max(1, now - lastMove) / 1000;
      const sp = Math.hypot(p.x - this.pointer.x, p.y - this.pointer.y) / dt;
      this.pointer.speed = this.pointer.speed * 0.7 + sp * 0.3;
      lastMove = now;
      this.pointer.x = p.x;
      this.pointer.y = p.y;
      this.pointer.idle = 0;
      this.pointer.inside = true;
    });
    c.addEventListener('pointerdown', (e) => {
      const p = toWorld(e);
      this.pointer.x = p.x;
      this.pointer.y = p.y;
      this.pointer.inside = true;
      this.pointer.idle = 0;
      c.setPointerCapture(e.pointerId);
      // With another spell selected, a click casts it at that spot.
      // Frost Mirror: pressing on frost wipes it; pressing on clear glass breathes there.
      // In Auto mode, pressing on frost also wipes (instead of growing a crystal).
      const onFrost = this.frostMirror.densityAt(p.x, p.y, this.W, this.H) > 0.15;
      this.stroke = 'none';
      if (this.selected === 'frost') this.stroke = onFrost ? 'wipe' : 'breathe';
      else if (this.selected === null && onFrost) this.stroke = 'wipe';
      if (this.selected && this.selected !== 'crystal' && this.selected !== 'frost') {
        this.cast(this.selected, p);
        return;
      }
      this.lastWipe = { ...p };
      this.pointer.consumed = this.stroke !== 'none';
      this.pointer.down = true;
    });
    const up = () => {
      this.pointer.down = false;
      this.pointer.consumed = false;
      this.stroke = 'none';
      this.lastWipe = null;
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') this.pointer.inside = false;
    });
    c.addEventListener('pointerup', (e) => {
      // Touch: no hover, so the finger "leaves" when lifted.
      if (e.pointerType !== 'mouse') this.pointer.inside = false;
    });
  }

  /* ---------------------------------------------------------------- */
  /* Layout                                                           */
  /* ---------------------------------------------------------------- */

  private resize() {
    const r = this.container.getBoundingClientRect();
    this.W = Math.max(1, Math.round(r.width));
    this.H = Math.max(1, Math.round(r.height));
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.W, this.H, false);
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    const cam = this.camera;
    cam.left = -this.W / 2;
    cam.right = this.W / 2;
    cam.top = this.H / 2;
    cam.bottom = -this.H / 2;
    cam.updateProjectionMatrix();
    this.bg.scale.set(this.W, this.H, 1);
    this.bgMat.uniforms.uRes.value.set(this.W, this.H);
    this.ps.material.uniforms.uPixelRatio.value = this.dpr;
    this.ctx.W = this.W;
    this.ctx.H = this.H;
    this.updateCover();
    this.drawTitle();
  }

  /** Video "object-fit: cover" scale factors. */
  private coverScale() {
    const vw = this.video?.videoWidth || 1280;
    const vh = this.video?.videoHeight || 720;
    const s = Math.max(this.W / vw, this.H / vh);
    return { vw, vh, s };
  }

  private updateCover() {
    const { vw, vh, s } = this.coverScale();
    this.bgMat.uniforms.uCover.value.set(this.W / (vw * s), this.H / (vh * s));
  }

  private drawTitle() {
    const H = this.H;
    const W = this.W;
    const scale = clamp(Math.min(W / 1280, H / 760), 0.55, 1.3);
    const cw = Math.round(520 * scale);
    const ch = Math.round(190 * scale);
    const pr = this.dpr;
    const cv = this.titleCanvas;
    cv.width = cw * pr;
    cv.height = ch * pr;
    const g = cv.getContext('2d')!;
    g.setTransform(pr, 0, 0, pr, 0, 0);
    g.clearRect(0, 0, cw, ch);
    g.shadowColor = 'rgba(130,207,255,0.9)';
    g.shadowBlur = 18 * scale;
    g.fillStyle = '#F7FCFF';
    g.font = `${Math.round(84 * scale)}px "Great Vibes", "Snell Roundhand", cursive`;
    g.textBaseline = 'alphabetic';
    g.fillText('Frost Spell', 10 * scale, 92 * scale);
    const tw = g.measureText('Frost Spell').width;
    // little snowflake glyph
    const fx = 10 * scale + tw + 26 * scale;
    const fy = 46 * scale;
    g.strokeStyle = '#F7FCFF';
    g.lineWidth = 2.4 * scale;
    g.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const L = 20 * scale;
      g.beginPath();
      g.moveTo(fx, fy);
      g.lineTo(fx + c * L, fy + s * L);
      for (const k of [0.55, 0.8]) {
        const bx = fx + c * L * k;
        const by = fy + s * L * k;
        for (const sd of [1, -1]) {
          const ba = a + (sd * Math.PI) / 4;
          g.moveTo(bx, by);
          g.lineTo(bx + Math.cos(ba) * L * 0.28, by + Math.sin(ba) * L * 0.28);
        }
      }
      g.stroke();
    }
    g.shadowBlur = 10 * scale;
    g.font = `500 ${Math.round(22 * scale)}px "Quicksand", system-ui, sans-serif`;
    g.fillStyle = 'rgba(247,252,255,0.95)';
    g.fillText('You are the magic ✨', 26 * scale, 134 * scale);
    this.titleTex.needsUpdate = true;
    const m = Math.round(22 * scale);
    this.title.scale.set(cw, ch, 1);
    this.title.position.set(-W / 2 + m + cw / 2, H / 2 - m * 0.6 - ch / 2, 10);
  }

  /* ---------------------------------------------------------------- */
  /* Hands                                                            */
  /* ---------------------------------------------------------------- */

  private processHands(now: number) {
    const frame = this.handSource?.();
    const inputs = this.handInputs;
    if (!frame || now - frame.time / 1000 > 0.5) {
      inputs.length = 0;
      return;
    }
    if (frame.mouth && now - frame.mouthTime / 1000 < 1) {
      // Mouth from face detection → world coords (same mirror + cover transform as the hands).
      const { vw, vh, s } = this.coverScale();
      const tx = (0.5 - frame.mouth.x) * vw * s;
      const ty = (0.5 - frame.mouth.y) * vh * s;
      const k = this.mouthSeen < now - 1 ? 1 : 0.35;
      this.mouth.x += (tx - this.mouth.x) * k;
      this.mouth.y += (ty - this.mouth.y) * k;
      this.mouthSeen = now;
    }
    this.mouthBlow = frame.mouth && now - frame.mouthTime / 1000 < 0.6 ? frame.mouthBlow : 0;
    if (frame.frameId === this.lastHandFrame) return; // keep the previous (filtered) state
    this.lastHandFrame = frame.frameId;
    inputs.length = 0;
    const { vw, vh, s } = this.coverScale();
    const seen = new Set<string>();
    frame.hands.forEach((h) => {
      let id = h.label || 'Hand';
      if (seen.has(id)) id = `${id}-2`;
      seen.add(id);
      let slot = this.slots.get(id);
      if (!slot || now - slot.lastSeen > 0.5) {
        slot = {
          filter: new PointSetFilter(21, 1.6, 4),
          norm: Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 })),
          pose: Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 })),
          screen: Array.from({ length: 21 }, () => ({ x: 0, y: 0 })),
          lastSeen: now,
        };
        this.slots.set(id, slot);
      }
      slot.lastSeen = now;
      slot.filter.filter(h.landmarks, frame.time / 1000, slot.norm);
      for (let i = 0; i < 21; i++) {
        const n = slot.norm[i];
        slot.pose[i].x = n.x * vw;
        slot.pose[i].y = n.y * vh;
        slot.pose[i].z = n.z * vw;
        // Mirror (selfie view) + cover transform into world pixels (y up).
        slot.screen[i].x = (0.5 - n.x) * vw * s;
        slot.screen[i].y = (0.5 - n.y) * vh * s;
      }
      inputs.push({ id, pose: slot.pose, screen: slot.screen });
    });
  }

  /* ---------------------------------------------------------------- */
  /* Loop                                                             */
  /* ---------------------------------------------------------------- */

  start() {
    if (this.running) return;
    this.running = true;
    this.lastT = performance.now();
    const loop = () => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      this.frame();
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private frame() {
    const nowMs = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastT) / 1000));
    this.lastT = nowMs;
    this.time += dt;
    const now = nowMs / 1000;
    this.trackPerformance(dt);

    this.pointer.idle += dt;
    if (this.pointer.idle > 0.15) this.pointer.speed *= 0.8;

    // --- Gestures ---
    this.processHands(now);
    const diag = Math.hypot(this.W, this.H);
    const g = this.handInputs.length
      ? this.gestures.update(this.handInputs, now, dt, diag)
      : this.gestures.update([], now, dt, diag);
    this.lastGestures = g;

    // --- Breath → gust strength (fast attack, softer release) ---
    if (now - this.mouthSeen > 1.5) {
      // No face tracked: breath comes from where a face usually is.
      this.mouth.x += (0 - this.mouth.x) * damp(3, dt);
      this.mouth.y += (this.H * 0.12 - this.mouth.y) * damp(3, dt);
    }
    let target = 0;
    let breathFrom: Vec2 | null = null;
    const br = this.breathSource?.();
    const breathAllowed = this.selected === null || this.selected === 'frost';
    if (br && breathAllowed) target = clamp((br.score - 0.3) / 0.35) * clamp(0.6 + br.level * 0.22, 0.6, 1.3);
    // Camera: an open "haa" or pursed "fuu" mouth held for ~0.25 s also counts as
    // breathing. Any breath noise from the mic at the same time makes it stronger.
    if (this.useMouthShape && breathAllowed && this.mouthBlow > 0.3) this.mouthBlowHold += dt;
    else this.mouthBlowHold = Math.max(0, this.mouthBlowHold - dt * 3);
    if (this.mouthBlowHold > 0.25) {
      const micBoost = br ? clamp(br.level / 1.5, 0, 0.5) : 0;
      target = Math.max(target, this.mouthBlow * (0.7 + micBoost));
    }
    if (this.fakeBreath > 0) {
      this.fakeBreath -= dt;
      target = Math.max(target, Math.sin(clamp(1 - this.fakeBreath / 1.8) * Math.PI) * 1.0);
      breathFrom = this.breathAt;
    }
    if (this.holdBreath) target = Math.max(target, 1);
    if (this.pointer.down && this.stroke === 'breathe') {
      // Demo / touch: holding clear glass blows frost at that spot.
      target = Math.max(target, 0.9);
      breathFrom = { x: this.pointer.x, y: this.pointer.y };
    }
    this.gust += (target - this.gust) * damp(target > this.gust ? 14 : 4, dt);

    const c = this.ctx;
    c.time = this.time;
    c.gust = this.gust;
    c.mouth = breathFrom ?? this.mouth;
    c.mouthTracked = now - this.mouthSeen < 1.5;
    c.selected = this.selected;
    c.gestures = g;

    // One-shot gesture triggers, with a short global lock so spells never stack.
    if (g.snowmanTrigger && now > this.spellLockUntil && !this.snowman.busy) {
      this.snowman.trigger(g.snowmanTrigger, c);
      this.spellLockUntil = now + 1.5;
      this.gestures.lock(1.5, now);
    }
    if (g.blizzardTrigger) {
      if (now < this.spellLockUntil) g.blizzardTrigger = null;
      else {
        this.spellLockUntil = now + 1.2;
        this.gestures.lock(1.2, now);
      }
    }

    // --- Wiping the frost: mouse / touch strokes and pointing fingertips ---
    const minDim = Math.min(this.W, this.H);
    if (this.pointer.down && this.stroke === 'wipe' && this.lastWipe) {
      this.frostMirror.wipe(this.lastWipe.x, this.lastWipe.y, this.pointer.x, this.pointer.y, minDim * 0.05, this.W, this.H);
      this.lastWipe = { x: this.pointer.x, y: this.pointer.y };
    }
    const seenTips = new Set<string>();
    for (const t of g.tips) {
      // Like the Christmas mirror: PINCH (thumb + index) and trace to wipe.
      // With Frost Mirror selected, a pointing finger wipes too.
      const tool = t.pinch ? t.pinchPoint : this.selected === 'frost' && t.pointing ? t.tip : null;
      if (!tool) continue;
      const canWipe =
        this.selected === 'frost' ||
        this.fingerWipe.has(t.id) ||
        (this.selected === null && this.frostMirror.coverage > 0.01);
      if (!canWipe) continue;
      seenTips.add(t.id);
      const last = this.fingerWipe.get(t.id) ?? tool;
      this.frostMirror.wipe(last.x, last.y, tool.x, tool.y, minDim * 0.05, this.W, this.H);
      this.fingerWipe.set(t.id, { x: tool.x, y: tool.y });
      // Show where you are wiping.
      this.ps.spawn({ x: tool.x, y: tool.y, life: 0.25, size: minDim * 0.03, color: PALETTE.frost, alpha: 0.35, shape: SHAPE_DOT, drag: 3 });
      // This finger is drawing on the frost, so it doesn't also grow a crystal.
      g.pointers = g.pointers.filter((p) => p.id !== t.id);
    }
    for (const id of [...this.fingerWipe.keys()]) if (!seenTips.has(id)) this.fingerWipe.delete(id);

    // --- Fingertip feedback: soft frost glow following each tracked fingertip ---
    if (this.showHandGlow) {
      for (const t of g.tips) {
        if (Math.random() < (t.pointing ? 0.9 : 0.35) * this.ps.quality) {
          this.ps.spawn({
            x: t.tip.x + rand(-3, 3), y: t.tip.y + rand(-3, 3), vx: rand(-10, 10), vy: rand(-5, 15),
            life: 0.35, size: t.pointing ? rand(8, 14) : rand(5, 9), color: t.pointing ? PALETTE.frost : frostColor(),
            alpha: t.pointing ? 0.9 : 0.5, shape: t.pointing && Math.random() < 0.3 ? SHAPE_SPARKLE : SHAPE_DOT, drag: 3,
          });
        }
      }
    }

    // --- Spells ---
    this.crystal.update(dt, c);
    this.snowman.update(dt, c);
    this.blizzard.update(dt, c);
    this.breathWind.update(dt, c, this.gust);
    this.frostMirror.update(dt, c, this.gust);
    if (this.frostMirror.forming && !this.wasForming) {
      this.emit('frost', this.fakeBreath > 0 || this.pointer.down ? 'manual' : 'breath');
    }
    this.wasForming = this.frostMirror.forming;
    this.snowfall.update(dt, this.W, this.H, 14);
    this.ps.update(dt, this.time, Math.sin(this.time * 0.2) * 6);

    // --- Screen effects ---
    this.frostLevel = Math.max(0, this.frostLevel - dt * 0.12);
    const bu = this.bgMat.uniforms;
    bu.uFrost.value += (this.frostLevel - bu.uFrost.value) * damp(3, dt);
    bu.uTime.value = this.time;
    this.shakeAmt *= Math.exp(-dt * 7);
    this.camera.position.x = (Math.random() - 0.5) * this.shakeAmt;
    this.camera.position.y = (Math.random() - 0.5) * this.shakeAmt;
    this.title.visible = this.showTitle;

    this.renderer.render(this.scene, this.camera);

    // --- Status for the UI (5×/s) ---
    this.statusAcc += dt;
    if (this.statusAcc > 0.2) {
      this.statusAcc = 0;
      this.opts.onStatus?.({
        fps: Math.round(this.fps),
        quality: this.ps.quality,
        handsVisible: g.hands,
        pointing: g.pointers.length > 0 || this.crystal.activeAttachments > 0,
        circleProgress: g.circleProgress,
        blizzardCharge: g.blizzardCharge,
        frostCoverage: this.frostMirror.coverage,
      });
    }
  }

  /** Adaptive quality: lower particle counts / resolution on slow devices, restore when fast. */
  private trackPerformance(dt: number) {
    this.fpsAcc += dt;
    this.fpsFrames++;
    if (this.fpsAcc >= 0.5) {
      this.fps = this.fpsFrames / this.fpsAcc;
      this.fpsAcc = 0;
      this.fpsFrames = 0;
      if (this.fps < 40) {
        this.slowTime += 0.5;
        this.fastTime = 0;
      } else if (this.fps > 56) {
        this.fastTime += 0.5;
        this.slowTime = 0;
      } else {
        this.slowTime = this.fastTime = 0;
      }
      if (this.slowTime >= 2) {
        this.slowTime = 0;
        if (this.ps.quality > 0.45) this.ps.quality = Math.max(0.4, this.ps.quality * 0.8);
        else if (this.dpr > 1) {
          this.dpr = Math.max(1, this.dpr - 0.25);
          this.resize();
        }
      } else if (this.fastTime >= 4) {
        this.fastTime = 0;
        if (this.dpr < this.maxDpr) {
          this.dpr = Math.min(this.maxDpr, this.dpr + 0.25);
          this.resize();
        } else this.ps.quality = Math.min(1, this.ps.quality * 1.1);
      }
    }
  }

  get gestureFrame() {
    return this.lastGestures;
  }

  /** Capture the current frame (camera + effects) as a PNG. */
  screenshot(): Promise<Blob | null> {
    // Render and read back in the same task so the drawing buffer is intact.
    this.renderer.render(this.scene, this.camera);
    return new Promise((resolve) => this.canvas.toBlob((b) => resolve(b), 'image/png'));
  }

  dispose() {
    this.stop();
    this.resizeObs.disconnect();
    this.crystal.dispose();
    this.snowman.dispose();
    this.blizzard.dispose();
    this.frostMirror.dispose();
    this.breathWind.dispose();
    this.ps.dispose();
    this.videoTex?.dispose();
    this.bgMat.dispose();
    this.titleMat.dispose();
    this.titleTex.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}
