/**
 * GLSL shaders used across the experience. All effect colours are written as
 * raw sRGB values (renderer output is left un-converted for ShaderMaterials),
 * so the palette hex codes map 1:1 to what's on screen.
 */
import * as THREE from 'three';

const NOISE = /* glsl */ `
float hash21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  float a = hash21(i), b = hash21(i+vec2(1,0)), c = hash21(i+vec2(0,1)), d = hash21(i+vec2(1,1));
  vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(a,b,u.x), mix(c,d,u.x), u.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for(int i=0;i<5;i++){ v += a*vnoise(p); p = p*2.03 + 17.1; a *= 0.5; }
  return v;
}
`;

/* ------------------------------------------------------------------ */
/* Background: mirrored webcam with a cool winter grade + frost edges  */
/* ------------------------------------------------------------------ */
export function createBackgroundMaterial() {
  return new THREE.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uVideo: { value: null as THREE.Texture | null },
      uHasVideo: { value: 0 },
      uCover: { value: new THREE.Vector2(1, 1) },
      uRes: { value: new THREE.Vector2(1, 1) },
      uTime: { value: 0 },
      uFrost: { value: 0 },
      uGrade: { value: 1 },
      uFog: { value: null as THREE.Texture | null },
      uHasFog: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D uVideo, uFog;
      uniform float uHasVideo, uTime, uFrost, uGrade, uHasFog;
      uniform vec2 uCover, uRes;
      ${NOISE}

      // Dreamy fallback stage used in demo mode (no camera).
      vec3 demoStage(vec2 uv){
        vec2 p = (uv - 0.5) * vec2(uRes.x/uRes.y, 1.0);
        vec3 top = vec3(0.07,0.11,0.24);
        vec3 mid = vec3(0.30,0.33,0.62);
        vec3 bot = vec3(0.70,0.72,0.95);
        vec3 col = mix(bot, mid, smoothstep(0.0,0.55,uv.y));
        col = mix(col, top, smoothstep(0.5,1.0,uv.y));
        // aurora ribbons
        float a = fbm(vec2(p.x*1.4 + uTime*0.03, p.y*3.0 - uTime*0.02));
        float band = smoothstep(0.25,0.0,abs(p.y - 0.18 - 0.18*sin(p.x*2.0+uTime*0.1) - (a-0.5)*0.3));
        col += band * vec3(0.45,0.55,0.95) * 0.35;
        // icy spires silhouette
        float spires = 0.0;
        for(int i=0;i<7;i++){
          float fi = float(i);
          float x = -0.9 + fi*0.3 + 0.07*sin(fi*3.1);
          float h = 0.22 + 0.25*fract(sin(fi*91.7)*43.1);
          float w = 0.03 + 0.03*fract(sin(fi*17.3)*13.7);
          float d = abs(p.x - x) - w*(1.0-(p.y+0.5)/h);
          spires = max(spires, smoothstep(0.01,0.0,d) * step(p.y, -0.5+h));
        }
        col = mix(col, vec3(0.62,0.74,0.98), spires*0.35);
        // bokeh
        for(int i=0;i<14;i++){
          float fi = float(i);
          vec2 c = vec2(fract(sin(fi*12.9)*437.5)-0.5, fract(sin(fi*78.2)*91.3)-0.5) * vec2(uRes.x/uRes.y, 1.0);
          c.y += 0.02*sin(uTime*0.3+fi);
          float r = 0.02 + 0.05*fract(fi*0.37);
          col += vec3(0.7,0.8,1.0) * smoothstep(r, r*0.6, length(p-c)) * 0.08;
        }
        return col;
      }

      vec3 camAt(vec2 vuv){ return texture2D(uVideo, vuv).rgb; }

      void main(){
        vec2 uv = vUv;
        vec3 col;
        float fog = uHasFog > 0.5 ? texture2D(uFog, uv).r : 0.0;
        if (uHasVideo > 0.5) {
          vec2 vuv = (uv - 0.5) * uCover + 0.5;
          vuv.x = 1.0 - vuv.x; // selfie mirror
          vec3 cam = camAt(vuv);
          // Frosted glass: blur the camera image where it's frozen. All taps are
          // sampled unconditionally (sampling inside a dynamic branch returned
          // black on some Apple GPUs).
          float r = 0.004 + fog * 0.018;
          vec2 ax = vec2(r, 0.0);
          vec2 ay = vec2(0.0, r * uRes.x / uRes.y);
          vec3 blur = cam * 0.2
            + (camAt(vuv + ax) + camAt(vuv - ax) + camAt(vuv + ay) + camAt(vuv - ay)) * 0.125
            + (camAt(vuv + (ax + ay) * 1.6) + camAt(vuv - (ax + ay) * 1.6) + camAt(vuv + (ax - ay) * 1.6) + camAt(vuv - (ax - ay) * 1.6)) * 0.075;
          cam = mix(cam, blur, smoothstep(0.0, 0.35, fog));
          float l = dot(cam, vec3(0.299,0.587,0.114));
          // Cool winter grade: navy shadows, ice-white highlights, gentle lavender mids
          vec3 graded = mix(vec3(0.07,0.10,0.24), vec3(0.97,0.99,1.03), smoothstep(0.0,1.0,l));
          graded = mix(graded, vec3(0.78,0.74,1.0)*l*1.15, 0.12);
          cam = mix(cam, graded, 0.30 * uGrade);
          cam = cam * vec3(0.96, 0.99, 1.06) + vec3(0.015, 0.02, 0.05);
          // soft glow on highlights
          cam += smoothstep(0.65, 1.0, l) * vec3(0.06,0.08,0.12);
          col = cam;
        } else {
          col = demoStage(uv);
        }

        // Frost Mirror: whitened, icy glass with feathery crystals and glints.
        {
          vec2 fa = vec2(uRes.x/uRes.y, 1.0);
          float body = smoothstep(0.0, 0.85, fog);
          // soft milky haze, like breath on a cold mirror
          float haze = fbm(uv * fa * 3.0 + uTime * 0.01);
          col = mix(col, vec3(0.86,0.93,1.0), body * (0.32 + 0.12 * haze));
          // delicate ice feathers only where the frost is thick
          float f1 = 1.0 - abs(fbm(uv * fa * 9.0 + 1.7) * 2.0 - 1.0);
          float f2 = 1.0 - abs(fbm(uv * fa * 22.0 + 9.3) * 2.0 - 1.0);
          float feathers = pow(f1, 16.0) * 0.6 + pow(f2, 20.0) * 0.8;
          col += feathers * smoothstep(0.45, 0.92, fog) * vec3(0.9,0.97,1.0) * 0.14;
          // bright thawing edge
          float rim = smoothstep(0.05, 0.25, fog) * (1.0 - smoothstep(0.25, 0.5, fog));
          col += rim * vec3(0.8,0.92,1.0) * 0.1;
          // tiny round ice glints that twinkle (one candidate per small cell)
          vec2 gc = uv * fa * 140.0;
          vec2 gi = floor(gc);
          float gh = hash21(gi + 0.37);
          float tw = 0.5 + 0.5 * sin(uTime * 3.0 + gh * 40.0);
          float gd = length(fract(gc) - 0.5);
          float g = step(0.985, gh) * smoothstep(0.22, 0.0, gd) * tw;
          col += g * body * 0.9;
        }

        // Vignette tinted towards deep navy + lavender glow
        vec2 q = uv - 0.5;
        q.x *= uRes.x / uRes.y;
        float v = smoothstep(0.35, 1.05, length(q));
        col = mix(col, vec3(0.07,0.11,0.24), v * 0.55);
        col += vec3(0.55,0.45,0.95) * v * 0.06;

        // Frost creeping in from the edges (intensifies after a blizzard).
        // Rounded-rectangle distance + ridged noise gives feathery ice veins.
        vec2 asp = vec2(uRes.x/uRes.y, 1.0);
        vec2 e = abs(uv - 0.5) * 2.0;
        float edge = pow(pow(e.x, 6.0) + pow(e.y, 6.0), 1.0/6.0);
        float n = fbm(uv * asp * 4.0 + 3.1);
        float reach = 0.9 - uFrost * 0.26;
        float frost = smoothstep(reach, reach + 0.32, edge + (n - 0.5) * 0.35);
        float ridge = 1.0 - abs(fbm(uv * asp * 11.0) * 2.0 - 1.0);
        float ridge2 = 1.0 - abs(fbm(uv * asp * 23.0 + 7.0) * 2.0 - 1.0);
        float feather = (pow(ridge, 7.0) + pow(ridge2, 9.0) * 0.7) * frost;
        col = mix(col, vec3(0.86,0.94,1.0), frost * (0.10 + 0.40*uFrost));
        col += feather * vec3(0.86,0.95,1.0) * (0.22 + 0.55*uFrost);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/* ------------------------------------------------------------------ */
/* Particles                                                           */
/* ------------------------------------------------------------------ */
export function createParticleMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uPixelRatio: { value: 1 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aColor;
      attribute float aSize;
      attribute float aShape;
      attribute float aSeed;
      uniform float uPixelRatio, uTime;
      varying vec4 vColor;
      varying float vShape;
      varying float vRot;
      void main(){
        vColor = aColor;
        vShape = aShape;
        vRot = aShape > 2.5 ? aSeed : aSeed * 6.2831 + uTime * (fract(aSeed*7.3)-0.5) * 1.6;
        gl_PointSize = aSize * uPixelRatio;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec4 vColor;
      varying float vShape;
      varying float vRot;
      void main(){
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float a;
        if (vShape < 0.5) {
          // soft glowing dot
          a = exp(-r*r*5.0) + 0.6*exp(-r*r*28.0);
        } else if (vShape < 1.5) {
          // four-point sparkle
          float cs = cos(vRot*0.25), sn = sin(vRot*0.25);
          vec2 q = mat2(cs,-sn,sn,cs) * p;
          float star = exp(-abs(q.x)*16.0)*exp(-abs(q.y)*2.6) + exp(-abs(q.y)*16.0)*exp(-abs(q.x)*2.6);
          a = star + exp(-r*r*18.0);
        } else if (vShape > 2.5) {
          // wind streak: thin bright line along the direction of travel, fading tail
          float cs = cos(-vRot), sn = sin(-vRot);
          vec2 q = vec2(p.x*cs - p.y*sn, p.x*sn + p.y*cs);
          q.y = -q.y; // gl_PointCoord y points down
          float along = smoothstep(-1.0, 0.6, q.x) * smoothstep(1.0, 0.75, q.x);
          a = exp(-q.y*q.y*260.0) * along + exp(-dot(q-vec2(0.75,0.0),q-vec2(0.75,0.0))*60.0)*0.5;
        } else {
          // tiny six-armed snowflake
          float cs = cos(vRot), sn = sin(vRot);
          vec2 q = mat2(cs,-sn,sn,cs) * p;
          float ang = atan(q.y, q.x);
          float arm = abs(sin(ang*3.0)) * r;
          float flake = exp(-arm*arm*260.0) * smoothstep(1.0, 0.55, r);
          float side = abs(sin(ang*3.0 + 1.5708)) ;
          flake += exp(-pow(abs(r-0.55),2.0)*300.0) * exp(-pow(abs(sin(ang*6.0))*0.9,2.0)*40.0) * 0.5;
          a = flake + exp(-r*r*30.0)*0.7 + side*0.0;
        }
        a *= vColor.a;
        if (a < 0.003) discard;
        gl_FragColor = vec4(vColor.rgb * a, a);
      }
    `,
  });
}

/* ------------------------------------------------------------------ */
/* Ice crystal ribbons                                                 */
/* ------------------------------------------------------------------ */
export function createCrystalMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uGrow: { value: 0 },
      uAlpha: { value: 1 },
      uTime: { value: 0 },
      uShimmer: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute float aT;
      attribute float aAcross;
      attribute float aCore;
      varying float vT;
      varying float vAcross;
      varying float vCore;
      varying vec2 vLocal;
      void main(){
        vT = aT; vAcross = aAcross; vCore = aCore; vLocal = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vT;
      varying float vAcross;
      varying float vCore;
      varying vec2 vLocal;
      uniform float uGrow, uAlpha, uTime, uShimmer;
      void main(){
        float ahead = vT - uGrow;
        if (ahead > 0.0) discard;
        float d = abs(vAcross);
        float core = smoothstep(vCore, vCore*0.25, d);
        float glow = exp(-d*d*7.0);
        // bright frost front where the crystal is currently growing
        float front = exp(-ahead*ahead*900.0);
        // facet shimmer travelling along the arms
        float sh = 0.75 + 0.25*sin(vT*40.0 - uTime*3.0 + length(vLocal)*0.05) * uShimmer;
        vec3 ice = vec3(0.51,0.81,1.0);
        vec3 white = vec3(0.97,0.99,1.0);
        vec3 lav = vec3(0.79,0.72,1.0);
        vec3 col = mix(ice, white, core);
        col = mix(col, lav, smoothstep(0.55,1.0,vT)*0.35*(1.0-core));
        col += front * vec3(0.9,0.95,1.0) * 1.4;
        float a = (core*0.95 + glow*0.42) * sh + front*glow*0.8;
        a *= uAlpha;
        gl_FragColor = vec4(col * a, a);
      }
    `,
  });
}

/** Translucent faceted hexagonal plate in the crystal's centre. */
export function createPlateMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uGrow: { value: 0 },
      uAlpha: { value: 1 },
      uTime: { value: 0 },
      uRot: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){ vUv = uv*2.0-1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float uGrow, uAlpha, uTime;
      // distance to a regular hexagon (pointy along x)
      float hexDist(vec2 p){
        p = abs(p);
        return max(p.y*0.8660254 + p.x*0.5, p.x);
      }
      void main(){
        vec2 p = vUv;
        float r = clamp(uGrow*3.0, 0.0, 1.0) * 0.32;
        float h = hexDist(vec2(p.y, p.x));
        float inside = smoothstep(r, r-0.02, h);
        float rim = exp(-pow((h - r)/0.012, 2.0)) * step(0.001, r);
        float inner = exp(-pow((h - r*0.55)/0.01, 2.0)) * step(0.001, r) * 0.6;
        float ang = atan(p.y, p.x);
        float facets = pow(abs(cos(ang*3.0)), 18.0) * inside * 0.55;
        float grad = 0.18 + 0.25*(1.0 - h/(r+1e-3));
        float glow = exp(-dot(p,p)*14.0) * clamp(uGrow*2.0,0.0,1.0);
        float twinkle = 0.85 + 0.15*sin(uTime*2.3 + ang*6.0);
        vec3 col = vec3(0.74,0.92,1.0) * (inside*grad + facets) + vec3(0.97,0.99,1.0)*(rim + inner) + vec3(0.6,0.8,1.0)*glow*0.7;
        float a = (inside*grad + facets + rim + inner + glow*0.6) * uAlpha * twinkle;
        gl_FragColor = vec4(col * uAlpha * twinkle, a);
      }
    `,
  });
}

/** Soft radial glow + light rays sprite. Used for crystals, orbs, flashes. */
export function createGlowMaterial(rays = 0, color = new THREE.Vector3(0.74, 0.92, 1.0)) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uAlpha: { value: 1 },
      uTime: { value: 0 },
      uRays: { value: rays },
      uColor: { value: color },
      uCore: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){ vUv = uv*2.0-1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float uAlpha, uTime, uRays, uCore;
      uniform vec3 uColor;
      void main(){
        float r = length(vUv);
        if (r > 1.0) discard;
        float ang = atan(vUv.y, vUv.x);
        float glow = exp(-r*r*6.0)*0.55 + exp(-r*r*40.0)*0.9*uCore;
        float rays = 0.0;
        if (uRays > 0.0) {
          rays = pow(abs(cos(ang*3.0 + uTime*0.25)), 40.0) + 0.6*pow(abs(cos(ang*6.0 - uTime*0.17)), 60.0);
          rays *= smoothstep(1.0, 0.1, r) * uRays;
        }
        float a = (glow + rays*0.55) * uAlpha * smoothstep(1.0, 0.85, r);
        vec3 col = mix(uColor, vec3(1.0), exp(-r*r*30.0));
        gl_FragColor = vec4(col * a, a);
      }
    `,
  });
}

/** Swirling energy orb for the blizzard charge. */
export function createOrbMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uAlpha: { value: 0 }, uTime: { value: 0 }, uCharge: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){ vUv = uv*2.0-1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float uAlpha, uTime, uCharge;
      ${NOISE}
      void main(){
        float r = length(vUv);
        if (r > 1.0) discard;
        float ang = atan(vUv.y, vUv.x);
        float swirl = fbm(vec2(ang*1.6 + uTime*1.8 - r*4.0, r*5.0 - uTime*1.2));
        float shell = smoothstep(0.55, 0.3, r) ;
        float core = exp(-r*r*18.0);
        float ring = exp(-pow((r-0.42)/0.06,2.0)) * (0.5 + 0.5*swirl);
        float wisps = smoothstep(0.55, 0.85, swirl) * smoothstep(0.95, 0.3, r);
        float halo = exp(-r*r*4.0)*0.35;
        vec3 col = vec3(0.51,0.81,1.0)*(ring+wisps) + vec3(0.97,0.99,1.0)*core*1.3 + vec3(0.79,0.72,1.0)*halo + vec3(0.74,0.92,1.0)*shell*swirl*0.5;
        float a = (core*1.2 + ring + wisps*0.8 + halo + shell*swirl*0.4) * uAlpha;
        gl_FragColor = vec4(col * uAlpha, a);
      }
    `,
  });
}

/** Expanding shockwave ring. */
export function createRingMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uAlpha: { value: 0 }, uProgress: { value: 0 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){ vUv = uv*2.0-1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float uAlpha, uProgress, uTime;
      ${NOISE}
      void main(){
        float r = length(vUv);
        if (r > 1.0) discard;
        float ang = atan(vUv.y, vUv.x);
        float w = 0.035 + 0.12*uProgress;
        float n = fbm(vec2(ang*3.0, uTime*2.0));
        float rr = uProgress * (0.92 + 0.08*n);
        float ring = exp(-pow((r - rr)/w, 2.0));
        float inner = smoothstep(rr, 0.0, r) * 0.18 * (1.0-uProgress);
        float a = (ring + inner) * uAlpha;
        vec3 col = mix(vec3(0.51,0.81,1.0), vec3(0.97,0.99,1.0), ring);
        gl_FragColor = vec4(col * a, a);
      }
    `,
  });
}

/** Procedural frosty mist that spreads radially from a point. Normal blending to whiten the screen. */
export function createMistMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      uAlpha: { value: 0 },
      uTime: { value: 0 },
      uCenter: { value: new THREE.Vector2(0.5, 0.5) },
      uRadius: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uFlash: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float uAlpha, uTime, uRadius, uFlash;
      uniform vec2 uCenter, uRes;
      ${NOISE}
      void main(){
        vec2 asp = vec2(uRes.x/uRes.y, 1.0);
        vec2 p = (vUv - uCenter) * asp;
        float r = length(p);
        vec2 drift = vec2(uTime*0.05, -uTime*0.02);
        float n = fbm(vUv*asp*3.0 + drift + p*0.6);
        float n2 = fbm(vUv*asp*7.0 - drift*2.0);
        float front = smoothstep(uRadius, uRadius - 0.35, r + (n-0.5)*0.4);
        float density = front * (0.35 + 0.65*n) * (0.7 + 0.3*n2);
        float a = density * uAlpha;
        vec3 col = mix(vec3(0.74,0.88,1.0), vec3(0.97,0.99,1.0), n2);
        float flash = uFlash * exp(-r*r*2.0);
        a = clamp(a + flash*0.85, 0.0, 0.92);
        gl_FragColor = vec4(mix(col, vec3(1.0), flash), a);
      }
    `,
  });
}

/** Simple textured quad (title watermark, snowman shadow). */
export function createSpriteMaterial(map: THREE.Texture, additive = false) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uMap: { value: map }, uAlpha: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D uMap;
      uniform float uAlpha;
      void main(){
        vec4 c = texture2D(uMap, vUv);
        gl_FragColor = vec4(c.rgb, c.a * uAlpha);
      }
    `,
  });
}
