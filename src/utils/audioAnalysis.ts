/**
 * Breath detection with the Web Audio API.
 *
 * Blowing / exhaling produces *turbulent, noise-like* sound. Speech and music
 * are mostly *harmonic* (energy concentrated in pitch harmonics). We combine
 * several cheap features per animation frame:
 *
 *  - RMS level, relative to a calibrated ambient noise floor
 *  - Spectral flatness (geometric mean / arithmetic mean of power) in 150 Hz–6 kHz:
 *    close to 1 for noise, low for voiced speech
 *  - Low-frequency ratio (< 500 Hz): air hitting the microphone membrane makes
 *    strong low "rumble", a very reliable blow signature
 *  - Tonal energy ratio in 80 Hz–4 kHz: share of energy sitting in narrow
 *    spectral peaks that stand >10 dB above their neighbourhood. Voice, singing,
 *    music and beeps are dominated by such harmonic peaks; turbulent air is not
 *  - Spectral centroid: "sss" / "shh" fricatives are noisy too, but much brighter
 *
 * A breath score (0..1) is built from these, and it must stay high for a
 * minimum duration before a breath event fires. A cooldown prevents repeats.
 */

export interface BreathFeatures {
  rms: number;
  /** rms divided by the dynamic threshold (≥1 means loud enough). */
  level: number;
  flatness: number;
  lowRatio: number;
  /** 0..1 share of energy in harmonic peaks (high = voice / music / tones). */
  tonal: number;
  centroid: number;
  score: number;
  /** 0..1 how close we are to triggering (score held over time). */
  hold: number;
  calibrating: boolean;
}

export interface BreathOptions {
  /** 0 (strict) .. 1 (very sensitive). */
  sensitivity: number;
  minDuration: number;
  cooldown: number;
}

export class BreathAnalyzer {
  private freq: Float32Array<ArrayBuffer>;
  private time: Float32Array<ArrayBuffer>;
  private binHz: number;
  private noiseSamples: number[] = [];
  private calibrateUntil = 0;
  noiseFloor = 0.006;
  private heldTime = 0;
  private cooldownUntil = 0;
  private smoothScore = 0;
  features: BreathFeatures = {
    rms: 0, level: 0, flatness: 0, lowRatio: 0, tonal: 0, centroid: 0, score: 0, hold: 0, calibrating: false,
  };

  constructor(
    private analyser: AnalyserNode,
    public options: BreathOptions = { sensitivity: 0.55, minDuration: 0.28, cooldown: 2.2 },
  ) {
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.35;
    this.freq = new Float32Array(analyser.frequencyBinCount);
    this.time = new Float32Array(analyser.fftSize);
    this.binHz = analyser.context.sampleRate / analyser.fftSize;
  }

  /** Measure ambient noise for `seconds` and use its level as the floor. */
  calibrate(now: number, seconds = 1.6) {
    this.noiseSamples = [];
    this.calibrateUntil = now + seconds;
  }

  /** Threshold multiplier over the noise floor: strict 7×, sensitive 2×. */
  private threshold() {
    const mult = 5 - this.options.sensitivity * 3.5;
    const absMin = 0.008 - this.options.sensitivity * 0.0055;
    return Math.max(absMin, this.noiseFloor * mult);
  }

  /**
   * Analyse the current audio frame. Returns the breath intensity (0..1) when a
   * breath event fires, otherwise null.
   */
  update(now: number, dt: number): number | null {
    const a = this.analyser;
    a.getFloatTimeDomainData(this.time);
    a.getFloatFrequencyData(this.freq);

    let sum = 0;
    for (let i = 0; i < this.time.length; i++) sum += this.time[i] * this.time[i];
    const rms = Math.sqrt(sum / this.time.length);

    const f = this.features;
    f.rms = rms;

    if (now < this.calibrateUntil) {
      this.noiseSamples.push(rms);
      f.calibrating = true;
      f.level = 0;
      f.score = 0;
      f.hold = 0;
      return null;
    }
    if (f.calibrating) {
      f.calibrating = false;
      const sorted = [...this.noiseSamples].sort((x, y) => x - y);
      const median = sorted[Math.floor(sorted.length * 0.6)] ?? 0.006;
      this.noiseFloor = Math.min(0.05, Math.max(0.002, median));
    }

    // --- Spectral features ---
    const hz = this.binHz;
    const b150 = Math.floor(150 / hz);
    const b6k = Math.min(this.freq.length - 1, Math.floor(6000 / hz));
    const b500 = Math.floor(500 / hz);
    const b80 = Math.max(8, Math.floor(80 / hz));
    const b4k = Math.min(this.freq.length - 8, Math.floor(4000 / hz));
    const b8k = Math.min(this.freq.length - 1, Math.floor(8000 / hz));

    let logSum = 0;
    let linSum = 0;
    let cnt = 0;
    let total = 0;
    let low = 0;
    let centroidNum = 0;
    for (let i = 1; i <= b8k; i++) {
      const p = Math.pow(10, this.freq[i] / 10) + 1e-12; // dB → power
      total += p;
      centroidNum += p * i * hz;
      if (i < b500) low += p;
      if (i >= b150 && i <= b6k) {
        logSum += Math.log(p);
        linSum += p;
        cnt++;
      }
    }
    f.flatness = cnt ? Math.exp(logSum / cnt) / (linSum / cnt) : 0;
    f.lowRatio = total > 0 ? low / total : 0;
    f.centroid = total > 0 ? centroidNum / total : 0;

    // Tonal energy: local maxima >10 dB above the mean (in dB) of their
    // neighbourhood (±3..7 bins). Random noise almost never does that.
    let tonalE = 0;
    let bandE = 0;
    const fr = this.freq;
    for (let i = b80; i <= b4k; i++) {
      const p = Math.pow(10, fr[i] / 10);
      bandE += p;
      if (fr[i] < fr[i - 1] || fr[i] < fr[i + 1]) continue;
      let nb = 0;
      for (let k = 3; k <= 7; k++) nb += fr[i - k] + fr[i + k];
      nb /= 10;
      if (fr[i] - nb > 10) {
        tonalE += p + Math.pow(10, fr[i - 1] / 10) + Math.pow(10, fr[i + 1] / 10);
        i++; // skip the neighbour we just counted
      }
    }
    f.tonal = bandE > 0 ? Math.min(1, tonalE / bandE) : 0;

    // --- Combine into a breath score ---
    const level = rms / this.threshold();
    f.level = level;
    const loud = Math.min(1, Math.max(0, (level - 0.7) / 0.5));
    const noisy = Math.min(1, Math.max(0, (f.flatness - 0.06) / 0.2));
    const rumble = Math.min(1, Math.max(0, (f.lowRatio - 0.35) / 0.35));
    const notTonal = Math.min(1, Math.max(0, (0.4 - f.tonal) / 0.25));
    const notHiss = f.centroid < 4200 ? 1 : Math.max(0, 1 - (f.centroid - 4200) / 1500);
    // Either a broadband noise breath or a low rumble from air on the mic.
    const breathiness = Math.max(noisy * 0.9, rumble) * notTonal;
    const raw = loud * breathiness * notHiss;
    this.smoothScore += (raw - this.smoothScore) * Math.min(1, dt * 14);
    f.score = this.smoothScore;

    // --- Temporal logic: must persist for minDuration ---
    if (f.score > 0.42) this.heldTime += dt;
    else this.heldTime = Math.max(0, this.heldTime - dt * 2.5);
    f.hold = Math.min(1, this.heldTime / this.options.minDuration);

    if (now > this.cooldownUntil && this.heldTime >= this.options.minDuration) {
      this.cooldownUntil = now + this.options.cooldown;
      this.heldTime = 0;
      return Math.min(1.4, 0.6 + level * 0.15);
    }
    return null;
  }
}
