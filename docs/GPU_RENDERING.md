# B-004 — GPU layers in the ordinary horizon view

The user approved this bounded integration with “Kör” after the Android/Brave prototype report and the **Sol High** recommendation. The horizon view now uses the shared GPU star/Milky Way layers when WebGL2 is available and suitable. The all-sky map keeps its existing Canvas rendering. B-004 remains open for physical full-app feedback; B-001 direction drift stays paused and its sensor mathematics/reference rules are unchanged.

## Rendering and ownership

`src/gpuSky.ts` contains the shared WebGL2 layer implementation; the diagnostic lab re-exports it. The ordinary app does not import lab code or the lab controller. `src/horizonGpu.ts` owns a detached context, uploads/recovery and the bounded Canvas fallback. `HorizonView` calls it only from its existing `SkyFrames` renderer. There is no added rendering RAF, sensor queue, polling loop, user permission or stored preference.

The opaque 2D scene still owns background, grid, IAU boundaries, figures/labels, star names, cardinal directions and ground, in their existing order. The Milky Way and star layers each snapshot into that scene at their original positions. Two GPU-to-Canvas copies remain in combined mode; an all-GPU composition is outside this step. Scene stars upload only when their time/location array changes, not during camera movement. The source Milky Way texture uploads only when its reference changes. Its J2000 basis/key follows time and location; shader rays, horizon mask, 240-long-axis raster and zoom use the original projection. The Milky Way toggle does not disable GPU stars.

Object/selection/Finder overlays still use the shared CPU projection and are committed with camera state before drawing. Existing layer defaults, camera/zoom ranges, pinch/tap distinction, animations, reduced motion, daylight/lower-sky visibility and `MotionResolution` are retained.

## Star coverage refinement

> **Superseded 2026-12-06 (F-079 step 2A):** the coverage atlas below was replaced by a procedural soft-disc-and-halo profile; see [F-079 step 2A](#f-079-step-2a-soft-star-discs-and-tile-ancestors-2026-12-06) at the end. The text is kept as history.

The prototype's radial-distance sprite produced a brighter tiny star (about +12% integrated opacity in its centered DPR-2 fixture). Stars now use a cached **Canvas circle coverage atlas**: four existing radius bins, 16×16 subpixel phases, 16-pixel tiles. A single `POINTS` draw selects each star's tile, retaining its existing magnitude-dependent opacity. Even integer point sizes and a one-device-pixel-to-one-device-pixel snapshot avoid point-size rounding and whole-surface resampling. Coverage is snapped to the nearest 1/16 device pixel; this is not pixel-identical rendering or a new physical photometry model.

Each atlas is 256×1024 RGBA (1 MiB). At most two DPR atlas textures are resident per renderer (2 MiB total); coverage images are transient CPU upload data. Repeated entry/exit of movement density binds the warmed textures without regenerating coverage or reuploading it. A third DPR evicts/deletes the least recently used texture, removing it from ownership tracking. Previously two CPU images and one GPU texture were retained, and every DPR switch reuploaded the selected image. Textures, VBOs, programs/shaders, framebuffer, atlas cache and owned context are released on map switch/unmount. Partial shader initialization also cleans its resources.

Browser readback checks on Chromium/SwiftShader:

- 32 geometric/masking cases: CPU versus GPU star centroids differ by at most **0.041 CSS px** at DPR 2, including wrap, zoom, ±89.9° pitch, daylight and simulated lower sky.
- Four centered radius bins at DPR 2: integrated-opacity ratios **1.000, 1.0002, 1.000, 1.0053** versus the Canvas fixture. The formerly +12% smallest point is about +0.5% in this fixture.
- 64 phase/magnitude/DPR combinations (1, 1.25, 1.5, 2): ratios **0.9773–1.0688**. This bounded sample is not exhaustive across device rasterizers; minor subpixel/quantization differences remain.
- Ten Milky Way comparisons: alpha RMSE ≤**0.366/255**, maximum individual difference 8/255. CPU and GPU use the same time/place orientation and source texture.

## Fallback and diagnostics

Missing WebGL2, shader/link failure, insufficient point-size limit, scene upload error, failed GPU drawing or context loss use the existing Canvas layers. A context loss invalidates `SkyFrames` once; recovery rebuilds the GPU resources with the latest time/location scene and keeps the latest view. Switching to the map releases the owned context. Known software implementations (SwiftShader, llvmpipe, Software Rasterizer) use Canvas in automatic mode because the measured software path is slower. A privacy-masked renderer string such as “Brave” is not treated as a hardware identifier or a software rejection.

Read-only diagnostic URLs allow reproducible comparisons without adding ordinary UI controls:

- `/noxari/?skyRenderer=canvas` forces Canvas.
- `/noxari/?skyRenderer=gpu` attempts GPU even on software; initialization/drawing failures still fall back.
- `/noxari/` is automatic. Overrides are session URL parameters, not saved settings.

`.horizon-view` exposes `data-sky-renderer` (`gpu`/`canvas`) and `data-sky-renderer-reason` for browser checks. These are diagnostic metadata; the ordinary user flow stays unchanged. The separate `/noxari/labs/gpu-sky/` comparison remains available, now using the shared refined layer code. Historical phone measurements in [GPU_PROTOTYPE.md](GPU_PROTOTYPE.md) used the earlier sprite shader and do **not** establish the final ordinary app's performance.

## Verification and input timing

`tests/horizonGpu.test.ts` covers explicit override policy, software fallback/context release, initialization/drawing/upload failures, newest-scene recovery, shared-queue invalidation and disposed listener cleanup. The existing astronomy, visibility, scheduler, input/sensor and catalog tests remain unchanged.

Optional environment-provided Playwright/Chromium checks, against a production preview on port 4194:

```bash
npm test
npm run build
npm run preview -- --port 4194
# Separate terminal; PLAYWRIGHT_MODULE/CHROMIUM_PATH select supplied installations if necessary:
node scripts/verify_gpu_prototype.mjs
node scripts/verify_gpu_resources.mjs
node scripts/verify_horizon_gpu.mjs
node scripts/benchmark_horizon_input.mjs
```

The shader/image check includes the coverage samples above. Whole-app checks cover coalesced bursts, 8,922 GPU star instances, actual shader pose versus DOM marker/HUD coordinates, changing/restored DPR, pinch and marker taps, idle shutdown, context loss/restoration, three consecutive map/context releases, shader/draw/unavailable failures and default/software/explicit modes. Layout checks use 390×844 (DPR 2), 1280×800 (DPR 1 for forced software GPU), 568×320 (DPR 2). Existing Canvas/default checks also cover desktop DPR 2 and mobile DPR 1.25. Synthetic following across panels/map/Stop and permission cancellation verify integration only; this does not resume B-001 investigation or verify physical compass accuracy. Finder center/offset/zoom/idle checks pass at mobile and desktop DPR 2. A dev StrictMode smoke check with an isolated Vite cache verifies initial context release, one remaining live context, one draw for a coalesced burst and idle shutdown. Keep dev/SSR caches separate to avoid stale optimized dependency 504 responses. All five default toggles remain enabled despite an older stored candidate-off value, and no sensor/GPS permission is requested automatically.

The benchmark uses the actual application and shared frame queue, fixed Stockholm 2026-01-15 22:00 UTC, all layers/88 figures and the existing adaptive DPR policy. It dispatches 90 RAF pointer moves (83 scene draws after gesture threshold), then a separate sweep of trusted browser mouse events. Input-to-draw-end is measured from pointer event handling to the end of the synchronous drawing task via a microtask. It includes the frame wait/React commit/drawing command submission, but **not** physical input hardware, GPU completion, displayed pixels or presented FPS. `BASELINE_URL` may select a previous build; otherwise the comparison reference is forced Canvas in the same build. `APP_URL` and `PERF_OUTPUT` select the preview and optional result file. [Raw input and shader results](measurements/horizon-gpu-integration-2026-11-02.json) record the final renderer working tree/main asset hash. The baseline is the TLS-verified pre-integration published main asset `index-BIU8FzUJ.js` (same main runtime as `ff175bf` / `2d4cf45`), served locally. Runs execute sequentially without another browser workload, in baseline → auto → forced GPU → forced GPU → auto → baseline order.

| Whole-app variant, two runs | RAF p95, ms | >25 ms /90 | Draw median, ms | Synthetic input→draw-end p95, ms | Trusted pointer sweep median / p95, ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Previous production Canvas | 29 / 30 | 6 / 8 | 5 / 6 | 21 / 22 | 9 / 13; 10 / 13 |
| New automatic (Canvas on SwiftShader) | 28 / 27 | 6 / 6 | 5 / 5 | 20 / 20 | 9 / 14; 8 / 13 |
| New forced GPU on SwiftShader | 39 / 42 | 73 / 75 | 20 / 20 | 32 / 34 | 30 / 44; 30 / 41 |

The trusted mouse sweeps contain 21 captured trusted pointer events and 19–21 corresponding draws, not a guaranteed one-draw-per-event policy; coalescing is intentional. The automatic path preserves roughly the previous software-renderer behavior in this small/noisy sample. Forced software GPU is slower and is avoided automatically. These timings do not establish full-app hardware performance; no physical phone input-to-display latency or controlled Stellarium benchmark was measured. The existing Android prototype results remain supporting evidence for testing the new ordinary-app hardware path, not measurements of this build.

## Status

Integration is implemented. The user subsequently reported that ordinary-app smoothness is difficult to distinguish, with at most a small improvement. This does not confirm a substantial physical improvement or establish a regression; B-004 remains open. The active backend on the new ordinary-app test has not been reported. The previous phone prototype supports this direction but is not a performance guarantee for this build or proof of parity with Stellarium. No further development batch is authorized by this completed step.


## Subsequently approved diagnostic step

Collect a bounded local downloadable report from the ordinary app on the phone: build, active GPU/Canvas and fallback reason, active-frame cadence, input handling to drawing-command completion, shared-queue/React commit and layer submission times. Cover actual manual drag and phone-following publication without altering sensor fusion or resuming B-001. Preserve one SkyFrames queue, cleanup and idle behavior; no GPS coordinates are needed. The two GPU→Canvas snapshots, remaining Canvas figures/boundaries/labels and App camera commits are possible costs visible in the code, not proven physical-device causes. Synchronous timings must not be labeled GPU completion or presented-frame latency. The user subsequently approved this measurement-design review and instrumentation with “Kör” (Sol High recommendation). It is implemented as described in [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md). Await a real ordinary-app report before proposing any further renderer change; no additional optimization is approved.

## Deployment evidence

App commit `de4f4b2cb25e276e2c5a18cf024cd8afdd9586c3` passed 140 tests, production/lab builds and Pages via [Actions 41474970062](https://github.com/BadBagel47/noxari/actions/runs/41474970062). Verified-TLS public retrieval matched main/lab HTML and JS, main CSS, Milky Way image and BSD license against local artifacts. Main `index-BTsF-5ed.js`: SHA-256 `574b1096ad030c65f47948bf36e89b0d5057cbaa0a50af64c92c46580ea80b00` (also the measured main artifact); CSS stayed unchanged. The published main URL now exercises the integrated renderer; app sensor behavior/accuracy is not physically revalidated. A subsequent documentation commit may alter the lab asset hash because it embeds the build commit, while main JS and renderer code remain the verified app version.


## Ordinary-app phone follow-up

[Phone analysis](PHONE_PERFORMANCE_ANALYSIS.md) confirms GPU throughout the manual run and identifies a strong transition/renewed-motion stall association (37 DPR switches, 24/25 draws >25 ms at a switch or full-resolution manual draw). The user subsequently approved the bounded resolution/resource batch, implemented below. The report does not isolate GPU synchronization or assess phone-following/compass accuracy. B-004 remains open.

## Approved motion/resource follow-up (2026-11-04)

After the [first ordinary-app phone analysis](PHONE_PERFORMANCE_ANALYSIS.md), the user approved the proposed bounded step with “Kör” following **Sol High** recommendation:

- `MotionResolution` holds moving DPR through **800 ms** of stillness instead of 220 ms. This covers the measured short pauses (up to about 484 ms). It still requires repeated visible movement, ignores sub-threshold jitter, preserves isolated-jump behavior and low-DPR screens, and restores full DPR up to 2. CSS projection, DOM overlays and permanent resting quality are unchanged. No extra RAF or timer is introduced.
- Both usual star-coverage densities remain as GPU textures. The two-entry LRU bounds memory; CPU atlas images are transient. Warm density changes require no atlas upload. Eviction and normal/error/context teardown release the owned textures.
- The Milky Way framebuffer remains attached and validated across pose/DPR changes. It is attached/checked when raster storage dimensions change. Context recovery creates a new renderer and performs fresh checks. The shader, source, raster cap, zoom and ordering of both snapshots are unchanged.

`tests/motionResolution.test.ts` covers repeated short pauses, restored detail after a real stop, jitter that must not defer restoration, isolated jumps, delayed movement, wrap/pinch and low-DPR behavior. The full suite has **155 passing tests**; the complete production/main/lab build passes (existing >500 kB warning remains).

`scripts/verify_gpu_resources.mjs` uses real WebGL: eight repeated warmed density alternations preserve exactly the first combined image at each density, require only two atlas uploads total and one framebuffer attachment/status check; a third density evicts without retaining more than two atlas textures. A changed aspect/raster size triggers a new attachment/check. Disposal deletes every tracked new texture. Existing coverage checks retain 32 geometry cases, 64 DPR/phase/magnitude cases and ten Milky Way comparisons. Whole-app checks retain camera/GPU/DOM alignment, short-pause density, full restoration, idle shutdown, pinch/tap, simulated following, context loss/recovery, map release and failure fallback. These are synthetic correctness checks, not physical compass validation.

For paired short-pause recording use `scripts/benchmark_motion_resources.mjs` with `APP_URL`, `BASELINE_URL`, optional `PERF_OUTPUT`, and environment-provided Playwright. It runs six equal eight-move gestures separated by 400 ms in before/after/after/before order, all five layers and All88, fixed observation time, DPR 2, explicit GPU. It records the ordinary report summary, DPR switches and test-only GL counters. It does not add runtime instrumentation to production. See the measurements below for results; software-GPU timings cannot predict physical-phone gains.

[Paired software-GPU data](measurements/motion-resource-comparison-2026-11-04.json):

| Recorded value per six-gesture run | Before (two runs) | After (two runs) |
| --- | ---: | ---: |
| DPR switches | 12 / 12 | 2 / 2 |
| Atlas uploads during capture | 12 / 12 | 1 / 1 |
| Raster attachments / status checks | 42 / 42 each | 0 / 0 each |
| Command draw median, ms | 26 / 26 | 17 / 17 |
| Command draw p95, ms | 34 / 35 | 25 / 22 |
| Active cadence p95, ms | 48 / 48 | 33 / 34 |
| Latest request → command end p95, ms | 37 / 39 | 33 / 34 |

The initial full-DPR atlas/raster was warmed before recording; after needs one initial moving-DPR upload. A cold renderer still uploads the first two densities when first used. All four runs accepted manual input on 42 draws. The software path remains around a 33 ms median cadence and almost every interval exceeds 25 ms before **and** after; lower submission costs do not establish 60 FPS or physical responsiveness. The longer moving-DPR interval also reduces pixel workload between brief pauses. A phone report with the same layers, gestures and pauses is needed before closing B-004; no Stellarium parity is established. B-001 stays paused, F-020 defaults remain enabled, and no next development batch is approved.

Published app commit: `3b63dfb2fd7c9a34b8419062453160208e0abdea`, [successful tests/build/Pages run](https://github.com/BadBagel47/noxari/actions/runs/41765960003). Verified-TLS main/lab HTML and referenced JS plus main CSS equal the clean local build; local ordinary-report download confirms `build.commit: 3b63dfb2fd7c`, `dirty: false`. Subsequent documentation/build-ID commits can change bundle hashes without changing rendering. Physical phone validation remains pending.

## Surface-capacity follow-up

The next user-approved B-004 step retains GPU capacity across active-density changes on non-software drivers, with cropped 1:1 snapshots/active pixel uniforms and real CSS resize cleanup. Known software renderers retain exact sizing after a measured copy regression; automatic software mode remains Canvas. Grid directions are prepared once, and figure clipping avoids temporary side arrays. [Implementation and validation](SURFACE_REUSE_AND_TEST_DEFAULTS.md) cover fractional-size coverage, hardware-branch correctness and why no phone speedup is inferred from SwiftShader.

## F-079 step 2A: soft star discs and tile ancestors (2026-12-06)

Written in a clean-room session from [docs/research/stellarium-sky.md](research/stellarium-sky.md) (sections 1, 2 point 9 and 5 point 3), Noxari's own code and the IVOA HiPS standard; no Stellarium code was read. Values were set by comparing Noxari screenshots, not copied from the description.

**Stars.** `src/starProfile.ts` defines one profile: a filled disc with a soft edge (from 0.7 r to 1.3 r, at least 0.55 device px each side) plus a faint linear halo (7 % at the centre, reaching 4 r) for stars of radius ≥ 1 CSS px (brighter than V 4). The GPU star shader includes the same function (generated GLSL from the same constants) and shades each point sprite at its exact sub-pixel centre, so the per-DPR coverage atlas, its uploads and its LRU are gone (no star textures at all). The Canvas fallback (eye-level view and map) draws cached sprites rendered from the same function, at half-device-pixel phases on whole device pixels (no resampling). Faint Gaia/binocular stars keep their existing point size and the Canvas 1.6 px squares (no halo). The existing larger glow around V ≤ 3.8 stars is unchanged.

Checks (Chromium, SwiftShader; not phone results): `verify_gpu_prototype.mjs` now uses the app's Canvas sprite as the reference: 64 phase/magnitude/DPR cases give GPU/Canvas integrated-opacity ratios **0.954–1.047**, centroid error ≤ 0.024 CSS px; `verify_gpu_resources.mjs` confirms no texture creation at new densities and identical repeated output; the former atlas-upload failure case was removed from `verify_horizon_gpu.mjs`.

**Sky images.** `HipsTiles` asks for tiles parent first (a tile only after the tile above it is loaded), finer than order 3 only after the area has been wanted for 0.6 s (tried 0.5–1 s), and remembers tiles that no mirror has (403/404/410 on every mirror; S3 answers 403 for missing files) so neither they nor their children are asked for again. Downloads use `fetch` (to see the status) and decode outside drawing. While a tile is missing, both renderers draw its nearest loaded ancestor (GPU: the shader walks from the wanted order down to 3 and crops/enlarges the ancestor's texture; Canvas: the painter does the same per sample), then the all-sky preview. The renderer passes at most 32 drawable tiles (one per wanted tile, the tile itself or its nearest ancestor). The mirrors, the queue, the three-per-mirror limit and the all-sky preview are unchanged; the old "coarse level only while zooming" rule is replaced by the delay.

In a scripted zoom from 1× to 28× on M42 (software GPU and Canvas), the old build showed an empty triangle where a tile was still loading; the new build showed the enlarged parent there and sharpened in steps (order 3 → 4 → 5, sharp after ≈ 1.6–2.2 s against ≈ 0.8–1 s before, with a picture throughout). A moderate pan at 28× made about as many requests as before (tiles stayed in view longer than the delay); only quick sweeps save requests.

**Milky Way in moonlight.** `src/moonlight.ts`: moonlight = (Moon up, smooth from −1° to 10°) × 10^(−0.4 (m − (−12.7))) with the Moon's magnitude from Astronomy Engine; the band's visibility is multiplied by 1 / (1 + 5 · moonlight) in both views and both paths (≈ 0.64 under a high quarter Moon, ≈ 0.17 under a high full Moon). A display estimate only; observing rules are unchanged.

**Panning (software renderers, 390×844 DPR 2, 150 scripted frames, paired old/new/new/old; [measurements](measurements/f079-step2a-pan-2026-12-06.json)):** GPU path median frame interval 46–47 ms in both builds at 1× and 18×; Canvas path median 32–33 ms in both, p95 37–41 ms before and 42–47 ms after (sprites cost a little more than arcs). No long tasks were added. These are not phone measurements.

## F-079 step 2b and B-024: one star model (2026-12-07)

Clean room as step 2A (description sections 2 points 1–8, 1 points 8–9, 4 point 4; Noxari's own code; own tuning by screenshots). `src/starModel.ts` replaces the zoom table (V 6.5 at 1×, 8.5 at 2×, G 11 at 3×, G 12 at 6×) and the separate bright/faint brightness curves:

- **Limit:** reference limit = 6.5 + 5·log10(zoom) − adaptation (an imagined instrument whose light grasp grows with zoom², ≈ 1.5 mag per doubling); stars fade in over 0.35 mag below it; G 12 is the deepest catalogue. With Noxari's own catalogue counts the number of stars per screen area stays within a factor 2.5 from 1× to 12× (the old table gave about 15× more at 3× than at 1×: the "blanket", B-024).
- **Adaptation:** 2.5·log10(1 + 3·moonlight + 6·moonlight·Moon-in-view), with moonlight from `moonlight.ts` (0–1, altitude and magnitude) and Moon-in-view fading out from 0.8 to 1.6 field radii. A high full Moon costs ≈ 1.5 mag, more with the Moon in the field. No temporal adaptation (no extra frames).
- **Look:** opacity and radius depend only on Δ = limit − magnitude, piecewise linear and monotonic; at 1× in a dark sky they reproduce the earlier V-based curves (opacity .34 at V 6.5 … 1 at V 2; radius 0.9 → 3.3 px, now continuous instead of four steps). Zooming in makes a given star brighter and larger. The GLSL twin (`STAR_MODEL_GLSL`) is generated from the same points; the halo now grows in over 0.9–1.3 px radius. Faint-catalogue stars use the same curves (no fixed minimum 0.16 any more) and still step back by up to 70 % where DSS images show.
- **Sky images:** opacity = clamp((limit − 8.9) / 1.5), never below 3× (privacy rule): from 3× to ≈ 6× in a dark sky, later in moonlight. Gaia tiles load when the drawn limit passes 8.5 (≈ 2.5×) and the deep layer past 11 (≈ 8×), so fewer downloads at moderate zoom. Binocular stars now load at 1× (264 kB, V 6.5–6.85 fade-in tail).

Checks (Chromium, software rendering; not phone results): screenshots at 1×–18× before/after (the grey blanket at 3–4× is gone; density about even); full Moon at 1× shows fewer stars. GPU/Canvas parity against the app's Canvas sprite with model opacity: 64 cases 0.947–1.041. Panning (paired, 150 frames): GPU unchanged (median 45–48 ms); Canvas median 32–35 ms, p95 ≈ 42–48 → 48–50 ms, and the first pan after loading can have one long task while star sprites are created (0.1 px / 0.1 B–V steps keep that small). [Measurements](measurements/f079-step2b-2026-12-07.json).

## F-079 step 2c: sky brightness and colour (2026-12-20)

Clean room: built from docs/research/stellarium-sky.md section 3 (steps 1 and 1c) and the published papers; this session read no Stellarium code.

- `src/skyBrightness.ts`: Schaefer (1998) / Krisciunas and Schaefer (1991) brightness per direction (extinction by latitude and month at sea level, 15 °C, 40 %; air masses; scattering function; daylight, twilight with the minimum rule, moonlight with a 0–12° fade-in after moonrise, dark night sky with the solar cycle). Colour: Preetham (1999) chromaticity with turbidity 2.2 and the Sun's zenith distance held at 90° once it sets, own display adjustments (saturation 1.5, orange towards the low Sun, rose opposite, blue hour in the high sky), Jensen et al. (2001) scotopic blue shift, a logarithmic adaptation to the brightest sky with a floor (0.4 cd/m²) and cap (0.22), sRGB. The sky's light adds to Noxari's own navy ground tone, so a dark night looks as before. Unit tests use the control values in section 3.10.
- `src/skyBackground.ts`: a view-independent table (3° in altitude × 5° in azimuth) rebuilt only when the Sun moves ≈ 0.25° or the Moon ≈ 0.5° (≈ 3–7 ms on a desktop CPU), and per frame a coarse screen grid (64 cells on the longer axis) unprojected and looked up, painted as a small image scaled up with smoothing. Both drawing paths paint the background on the same 2D canvas, so GPU and Canvas output are identical (screenshots: equal mean colour in all seven test scenes).
- The Milky Way's strength follows the mean sky brightness in view (`milkyWayInSky`), replacing the solar-altitude ramp and the step 2A moonlight estimate in the eye-level view. The star limit (step 2b) and the sky map are unchanged. Display only: no observing thresholds or suggestions use the sky model.
- Measurements (Chromium software renderer, 390×844, `benchmark_horizon_input.mjs`, draw time median/p95 in ms): Canvas 12–13 / 18–23 before, 13–14 / 20–22 after; GPU 30 / 34–38 before, 31–33 / 37–42 after. Not phone results. `verify_horizon_gpu` and `verify_functional_flows` (15/15) pass; `verify_surface_comparison` fails the same way on the build before this change ("Comparison complete" never shown).
