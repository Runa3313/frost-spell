# FROST SPELL ❄️

**You are the magic ✨**

FROST SPELL is a browser experience that turns your webcam into a winter spellbook. Your hands and your breath control ice crystals, a snowman, a blizzard and a frosted mirror. The magic is drawn live over your mirrored camera image.

It runs entirely in the browser. There is no backend, no account and no API key. Camera and microphone data never leave your device.

| Spell | Gesture | What happens |
|---|---|---|
| **Ice Crystal** | Point your index finger | Ice particles gather at your fingertip, then a procedural six-armed crystal grows outward from it. Hold still and it keeps growing. Move and it leaves a trail of small crystals. When you let go it hangs in the air, then shatters into glitter. |
| **Snowman** | Move both hands in circles | Snow swirls into a vortex between your hands. The vortex splits into three snowballs that fade in as particles settle onto their surfaces. The balls roll and hop into a stack beside you, then eyes, a carrot nose, a smile, buttons, twig arms, a scarf and a knit hat pop on. He sways, tilts his head and waves. |
| **Blizzard** | Hands together, then spread them apart fast | An energy orb charges between your palms and pulls snow in. When you spread your hands it detonates: a flash, a shockwave ring, an explosion of thousands of flakes and mist rolling across the screen. Frost creeps in from the edges, and the flakes slowly settle into snowfall. |
| **Frost Mirror** | Breathe “haaa” towards the microphone (or hold the **Hold to breathe** button / Space key) | Like breathing on a cold window, in the spirit of the Christmas Wish Mirror: a soft white breath cloud comes out of your mouth and the mirror frosts over from there, so the camera image goes milky with delicate ice feathers and glints. The longer you breathe, the further it spreads. **Pinch your thumb and index finger and trace to wipe the frost** (with Frost Mirror selected, a pointing finger works too; mouse/touch: drag), and drops form under your strokes and run down. About 2.5 s after your last breath or stroke it slowly melts, edges first, breaking into patches. |

---

## Quick start

Requirements: **Node.js 20.19+ or 22.12+** and a recent desktop Chrome, Edge, Firefox or Safari.

```bash
npm install      # also copies the MediaPipe WASM runtime into public/mediapipe/wasm
npm run dev      # → http://localhost:5173
```

Production build:

```bash
npm run build    # type-checks, then bundles into dist/
npm run preview  # serves dist/ at http://localhost:4173
```

Open the page, press **Enter the Magic** and allow the camera and the microphone.

> The hand-tracking model (`hand_landmarker.task`, about 7.5 MB) and the face model (`face_landmarker.task`, about 3.7 MB) download from Google's MediaPipe storage the first time, so the first start needs internet. To run fully offline, see "Offline use" below.

---

## Camera and microphone permissions

* Browsers only allow the camera and microphone on **`https://` or `http://localhost`**. Opening `dist/index.html` straight from disk (`file://`) won't work. Use `npm run dev` or `npm run preview`.
* The app asks for the **camera** first, then the **microphone**. They are separate. If you deny one, the rest still works:
  * **Camera denied:** a friendly screen explains how to re-allow it, with a **Try again** button and a **demo mode** that uses the mouse or touch.
  * **Microphone denied:** the Frost Mirror still works with the **Breathe** button. The microphone is used only for breath detection, unless you turn on "Mic audio" for a recording.
* To change a decision later, click the camera/lock icon in the address bar, set Camera and Microphone to **Allow**, then reload.
* macOS: *System Settings → Privacy & Security → Camera / Microphone* must allow your browser.
* Windows: *Settings → Privacy & security → Camera / Microphone* must allow desktop apps and your browser.
* Testing from a phone on your network: `npm run dev` prints a network URL, but phones block the camera on plain `http://` unless it's localhost. Use an HTTPS tunnel (for example `npx localtunnel --port 5173` or `cloudflared tunnel`) or deploy the `dist/` folder to any static HTTPS host.

---

## Using the experience

* **Spell selector (bottom centre):** click a spell to enable only that gesture, and a short instruction appears. Click it again to go back to **Auto**, where every gesture is listening. The **Cast / Breathe** button triggers the selected spell manually, as an accessibility and fallback option.
* **Ring around each spell button:** live gesture feedback. It shows how far a circle has progressed, how charged the orb is and how close your breath is to triggering.
* **Mouse and touch:** press and drag to grow crystals. With Snowman or Blizzard selected, click to cast at that spot. With Frost Mirror selected, press and hold on clear glass to breathe frost there, and drag across frost to wipe/draw on it (in Auto mode, dragging on frost also wipes).
* **Keyboard:** `1`–`4` select a spell, `0` goes back to Auto, `Space` casts the selected spell, `Esc` closes panels.
* **REC (top right):** records the canvas, which already contains the camera image and every effect. Before recording you can switch **Mic audio** on or off; it is **off by default**. A small mic icon shows while audio is being recorded. When you stop, a preview opens with **Save video** and **Record again**. The file is MP4 where the browser supports it (Chrome 126+, Safari) and WebM otherwise.
* **Take a Screenshot:** saves a PNG of the camera and effects together.
* **Try Again:** clears all magic.
* **Settings (sliders icon):** breath sensitivity, microphone recalibration, the in-video title and fingertip glow, the live FPS and quality level, and a way back to the start screen.

### Tips for reliable gestures

* Stand about 0.6–1.5 m from the camera with good, even light. Keep both hands in frame for Snowman and Blizzard.
* **Point:** index finger extended, other fingers curled. It works pointing up or towards the camera.
* **Circles:** one or two big circles, about plate-sized, with both hands at the same time.
* **Blizzard:** keep your palms almost touching until the orb glows (about half a second), then throw your hands wide quickly.
* **Breath:** a long, warm "haaa" towards the screen, like on a cold window.

---

## How it works

```
src/
  App.tsx                    screen flow, HUD, permissions, recording and screenshots
  main.tsx
  types.ts
  engine/MagicEngine.ts      WebGL canvas, frame loop, hand mapping, adaptive quality
  components/                PermissionScreen, CameraView, SpellSelector, MagicGuide,
                             RecordingControls, StatusPanel, SettingsPanel, Onboarding,
                             CaptureModal, Icons, SnowBackdrop, spellInfo
  hooks/                     useCamera, useHandTracking, useBreathDetection, useRecording
  spells/                    IceCrystal, SnowmanSummon, BlizzardBlast (Frost Mirror lives in effects/FrostMirror.ts)
  effects/                   ParticleSystem, CrystalGeometry, SnowParticles, FrostShader, FrostMirror, BreathWind
  utils/                     gestureDetection, audioAnalysis, oneEuro, math
```

* **One canvas for everything.** The webcam is a `VideoTexture` drawn with a cool winter colour grade, a vignette and frost edges. Particles, crystals, the 3D snowman and mist (the breath frost is part of the background, so it blurs the camera) are drawn on top in the same Three.js scene. That is why screenshots and recordings include the camera *and* the magic.
* **Hand tracking.** MediaPipe Hand Landmarker runs in VIDEO mode, on the GPU with a CPU fallback, for up to two hands, and only on new camera frames. Landmarks are smoothed with a **One Euro filter**, so a still hand doesn't jitter and a fast one doesn't lag. They are mapped through the same "cover + mirror" transform used to draw the video, so effects line up with your fingers.
* **Gesture detection** (`utils/gestureDetection.ts`) is pure logic, separate from rendering:
  * *Pointing* uses 3D landmarks: index reach and straightness against the other fingers curled, with frame hysteresis.
  * *Circles* sum the signed angle of each palm around the centroid of its last 1.5 s, with minimum radius and step filters. Both hands must reach about 90% of a full turn.
  * *Blizzard* needs hands close (under 17% of the screen diagonal) for 120 ms, which charges the orb, then a fast increase in distance. It has a cooldown.
  * A global lock prevents two spells firing from one motion.
* **Breath detection** (`utils/audioAnalysis.ts`) uses an FFT `AnalyserNode` with the browser's echo cancellation, noise suppression and auto-gain **turned off**, because they would erase breath noise. Each frame it computes RMS against a **calibrated noise floor**, spectral flatness, the low-frequency "air on mic" ratio, the spectral centroid (to reject "sss"/"shh") and a **tonal-energy ratio**: the share of energy in narrow harmonic peaks, which is high for voice, singing, music and beeps. The resulting score must stay high for about 0.28 s, then a cooldown starts. Sensitivity is adjustable in Settings.
* **Crystals** are generated procedurally (`effects/CrystalGeometry.ts`): six identical dendritic arms, mirrored side branches at 60°, sub-branches and hexagonal plates. Each vertex stores the moment the growth front reaches it, and a shader reveals the crystal outward from the centre with a bright "freezing front".
* **Performance.** All particles share one pooled `Points` system with typed arrays, a free-list and no per-frame allocations. Geometries and materials are reused. The camera is capped at 1280×720. An adaptive governor lowers particle counts and then resolution if FPS drops below about 40, and raises them again when there is headroom.

---

## Publish on Cloudflare (GitHub → Workers, auto-deploy)

The repo already contains `wrangler.jsonc` (serves `dist/` as static assets), `public/_headers` (allows camera + microphone) and `.node-version` (Node 22).

1. Create an empty GitHub repository named `frost-spell` (no README), then in this folder:
   ```bash
   git init && git add -A && git commit -m "FROST SPELL"
   git branch -M main
   git remote add origin https://github.com/<your-name>/frost-spell.git
   git push -u origin main
   ```
2. Cloudflare dashboard → **Workers & Pages → Create → Import a repository** → pick `frost-spell`.
3. Settings: **Build command** `npm run build` · **Deploy command** `npx wrangler deploy`.
4. Deploy → `https://frost-spell.<your-subdomain>.workers.dev` (https, so camera & mic work on phones too).

Later updates: `git add -A && git commit -m "update" && git push` redeploys automatically.

---

## Offline use (optional)

The WASM runtime is bundled automatically. To make the hand and face models local as well:

```bash
mkdir -p public/models
curl -L -o public/models/hand_landmarker.task \
  https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
curl -L -o public/models/face_landmarker.task \
  https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
```

The app uses the files in `public/models/` automatically when they exist.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Black screen, or the camera never starts | Use `localhost` or HTTPS, not `file://`. Close other apps using the camera (Zoom, Teams, OBS). Check OS privacy settings. |
| "Hand tracking could not be loaded" | The first load needs internet to fetch the model. Check firewalls and ad-blockers for `storage.googleapis.com`, or use offline mode above. Mouse and buttons still work. |
| Hands not detected | Improve lighting, avoid a strong backlight (window behind you), move back so your whole hand is in frame. The status chip at the top right shows how many hands are tracked. |
| Crystals appear when you don't mean them to | Select a different spell, so only that gesture listens, or keep your fingers relaxed instead of pointing. |
| Snowman doesn't appear | Use both hands, make bigger and slower circles, and watch the ring around the Snowman button fill. Or click **Cast**. |
| Frost Mirror doesn't react to breath | Check the breath meter at the top right moves when you blow. Raise **Sensitivity** in Settings, or press **Recalibrate** in a quiet moment. Some Bluetooth headsets filter breath noise, so try the built-in mic. **Breathe** always works. |
| The screen frosts when you talk, laugh or music plays | Lower the sensitivity, or switch off “Open / rounded mouth also frosts the screen” in Settings. Voice and music are filtered out, but very noisy rooms can still fool it. |
| Low FPS | Close other GPU-heavy tabs, make sure hardware acceleration is on in the browser settings, and plug in your laptop. The app reduces quality automatically, and you can see it under Settings. |
| Recording downloads as `.webm` | Your browser can't record MP4. WebM plays in Chrome/VLC and most editors accept it. Convert with `ffmpeg -i in.webm -c:v libx264 out.mp4` if you need MP4. |
| No sound in the recording | Mic audio is off by default. Switch on "Mic audio" next to REC before you start recording. |
| `npm install` warns about Node | Use Node 20.19+ or 22.12+ (required by Vite 8). |

---

## What was tested

* `npm run build` passes, including the TypeScript check.
* Automated headless Chrome runs (software WebGL) with Chrome's **fake** camera and microphone covered: the welcome screen, the loading sequence, camera initialisation and the mirrored video texture, the hand-tracking load-failure fallback, mouse-driven crystals and trails, and manual casting of all four spells through each animation phase. They also covered screenshot capture, **canvas recording producing a real MP4 file**, the "camera denied/missing" screen, demo mode, "Try Again" and a phone-sized layout.
* The breath analyser was tested with synthetic audio in the browser. Breath-like noise and blowing on the mic triggered it. A sustained vowel, a loud sung vowel, a 1 kHz tone, an "sss" hiss, a music chord and a quiet room did **not**.

**Not tested on real hardware:** real hand tracking with a physical webcam (the test environment could not download the MediaPipe model and has no camera), breath detection with a real microphone and real breathing, and recording performance on a real GPU. Gesture thresholds are tuned from typical MediaPipe landmark geometry and may need small adjustments for your setup. They are constants at the top of `utils/gestureDetection.ts` and `utils/audioAnalysis.ts`.

---

## Credits and licence notes

* All visuals are original and procedural: shaders, particles, crystals and models. No external images, characters, logos or music are used. Fonts are Great Vibes and Quicksand (SIL Open Font License) via `@fontsource`.
* Hand tracking uses Google MediaPipe Tasks Vision (Apache 2.0).
