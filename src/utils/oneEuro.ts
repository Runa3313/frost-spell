/**
 * One Euro Filter (Casiez et al. 2012).
 *
 * An adaptive low-pass filter: when the signal moves slowly the cutoff is low
 * (strong smoothing → no jitter when the hand is still), when it moves fast the
 * cutoff rises (low latency → effects keep up with quick gestures).
 */
class LowPass {
  private y = 0;
  private init = false;
  filter(x: number, alpha: number) {
    if (!this.init) {
      this.y = x;
      this.init = true;
    } else {
      this.y = alpha * x + (1 - alpha) * this.y;
    }
    return this.y;
  }
  last() {
    return this.y;
  }
  reset() {
    this.init = false;
  }
}

const alphaFor = (cutoff: number, dt: number) => {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
};

export class OneEuroFilter {
  private x = new LowPass();
  private dx = new LowPass();
  private lastTime = -1;

  constructor(
    public minCutoff = 1.4,
    public beta = 0.012,
    public dCutoff = 1.0,
  ) {}

  filter(value: number, timeSec: number) {
    const first = this.lastTime < 0;
    const dt = first ? 1 / 60 : Math.max(1e-3, timeSec - this.lastTime);
    this.lastTime = timeSec;
    const rawDx = first ? 0 : (value - this.x.last()) / dt;
    const edx = this.dx.filter(rawDx, alphaFor(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    return this.x.filter(value, alphaFor(cutoff, dt));
  }

  reset() {
    this.x.reset();
    this.dx.reset();
    this.lastTime = -1;
  }
}

/** Convenience wrapper that filters a list of 3D points. */
export class PointSetFilter {
  private filters: OneEuroFilter[] = [];
  constructor(
    private size: number,
    minCutoff = 1.4,
    beta = 0.012,
  ) {
    for (let i = 0; i < size * 3; i++) this.filters.push(new OneEuroFilter(minCutoff, beta));
  }
  filter(points: { x: number; y: number; z: number }[], timeSec: number, out: { x: number; y: number; z: number }[]) {
    for (let i = 0; i < this.size; i++) {
      const p = points[i];
      const o = out[i];
      o.x = this.filters[i * 3].filter(p.x, timeSec);
      o.y = this.filters[i * 3 + 1].filter(p.y, timeSec);
      o.z = this.filters[i * 3 + 2].filter(p.z, timeSec);
    }
  }
  reset() {
    this.filters.forEach((f) => f.reset());
  }
}
