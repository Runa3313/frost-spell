import { useEffect, useRef } from 'react';

/** Lightweight 2D snowfall + glints for the welcome / loading screens. */
export function SnowBackdrop() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const g = cv.getContext('2d')!;
    let W = 0;
    let H = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      W = cv.clientWidth;
      H = cv.clientHeight;
      cv.width = W * dpr;
      cv.height = H * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);
    const flakes = Array.from({ length: 160 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: Math.random() * 2.4 + 0.6,
      s: Math.random() * 0.05 + 0.02,
      w: Math.random() * Math.PI * 2,
      a: Math.random() * 0.6 + 0.3,
    }));
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      g.clearRect(0, 0, W, H);
      for (const f of flakes) {
        f.y += f.s * dt * (0.6 + f.r * 0.3);
        f.w += dt;
        f.x += Math.sin(f.w) * 0.0004;
        if (f.y > 1.02) {
          f.y = -0.02;
          f.x = Math.random();
        }
        const tw = 0.7 + 0.3 * Math.sin(now * 0.003 + f.w * 5);
        g.beginPath();
        g.fillStyle = `rgba(247,252,255,${f.a * tw})`;
        g.shadowColor = 'rgba(130,207,255,0.9)';
        g.shadowBlur = f.r * 4;
        g.arc(f.x * W, f.y * H, f.r, 0, Math.PI * 2);
        g.fill();
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);
  return <canvas ref={ref} className="snow-backdrop" aria-hidden />;
}
