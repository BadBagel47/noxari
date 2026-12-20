/**
 * F-079 step 2c: the sky background from the sky-brightness model (src/skyBrightness.ts), as one
 * low-resolution picture that both drawing paths use (the GPU path and the Canvas fallback paint
 * the background on the same 2D canvas, so they match by construction).
 *
 * Two steps, so panning stays cheap on phones:
 * 1. A table of colours over altitude and azimuth, computed once per time and place (the model costs
 *    a few exponentials per direction; the table is a few thousand directions).
 * 2. Per frame, a coarse screen grid (about 64 cells across) looks each cell's direction up in the
 *    table; the browser scales the small picture up with smoothing.
 * Below the horizon the horizon's colour is used (the ground covers it; the below-horizon simulation
 * paints its own dark sky on top).
 */
import {DISPLAY, SkyModel, nlToCandela, skyColour, type SkyLights} from './skyBrightness';
import {perspectiveFocal, type ViewDirection} from './skyProjection';

const RAD = Math.PI / 180;
/** Table steps: 3° in altitude (0–90), 5° in azimuth (0–360, wrapping); the description's grid is about 7°. */
export const ALT_STEP = 3, AZ_STEP = 5;
const ALT_N = 90 / ALT_STEP + 1, AZ_N = 360 / AZ_STEP;

export type SkyTable = {
  rgb: Float32Array;
  /** Brightness over the dark sky (B / B_dark) per entry, for adaptation and the Milky Way. */
  ratio: Float32Array;
};

export function buildSkyTable(lights: SkyLights): SkyTable {
  const model = new SkyModel(lights), dark = model.darkZenith;
  const rgb = new Float32Array(ALT_N * AZ_N * 3), ratio = new Float32Array(ALT_N * AZ_N), nl = new Float32Array(ALT_N * AZ_N);
  // Pass 1: brightness everywhere; the eye adapts to the brightest part of the sky (the table is
  // view-independent, so it can be cached by time and place).
  let brightest = 0;
  for (let i = 0; i < ALT_N; i++) for (let j = 0; j < AZ_N; j++) {
    const k = i * AZ_N + j, value = model.sample(i * ALT_STEP, j * AZ_STEP).total;
    nl[k] = value; ratio[k] = value / dark; if (value > brightest) brightest = value;
  }
  const adaptation = nlToCandela(brightest) * DISPLAY.scale;
  // Pass 2: colours.
  for (let i = 0; i < ALT_N; i++) for (let j = 0; j < AZ_N; j++) {
    const k = i * AZ_N + j, colour = skyColour(model, i * ALT_STEP, j * AZ_STEP, nl[k], adaptation);
    rgb[k * 3] = colour[0]; rgb[k * 3 + 1] = colour[1]; rgb[k * 3 + 2] = colour[2];
  }
  return {rgb, ratio};
}

/**
 * Rebuilds only when the lights have moved enough to show (about 0.25° of solar altitude), so time
 * glides and live time do not rebuild the table on every frame.
 */
export class SkyTableCache {
  private key = '';
  private table: SkyTable | null = null;
  get(lights: SkyLights) {
    const q = (value: number, step: number) => Math.round(value / step);
    const key = [q(lights.sun.altitude, .25), q(lights.sun.azimuth, 1), q(lights.moon.altitude, .5), q(lights.moon.azimuth, 1), q(lights.moonMagnitude, .05), q(lights.latitude, 1), lights.month, lights.year].join('|');
    if (key !== this.key || !this.table) { this.key = key; this.table = buildSkyTable(lights); }
    return this.table;
  }
}

/** Bilinear lookup in the table; writes RGB into `out` and returns the brightness ratio. */
export function lookupSky(table: SkyTable, altitude: number, azimuth: number, out: number[]) {
  const a = Math.max(0, Math.min(90, altitude)) / ALT_STEP, z = (((azimuth % 360) + 360) % 360) / AZ_STEP;
  const i0 = Math.min(ALT_N - 2, Math.floor(a)), ta = a - i0;
  const j0 = Math.floor(z) % AZ_N, j1 = (j0 + 1) % AZ_N, tz = z - Math.floor(z);
  const k00 = i0 * AZ_N + j0, k01 = i0 * AZ_N + j1, k10 = (i0 + 1) * AZ_N + j0, k11 = (i0 + 1) * AZ_N + j1;
  const w00 = (1 - ta) * (1 - tz), w01 = (1 - ta) * tz, w10 = ta * (1 - tz), w11 = ta * tz;
  for (let c = 0; c < 3; c++) out[c] = table.rgb[k00 * 3 + c] * w00 + table.rgb[k01 * 3 + c] * w01 + table.rgb[k10 * 3 + c] * w10 + table.rgb[k11 * 3 + c] * w11;
  return table.ratio[k00] * w00 + table.ratio[k01] * w01 + table.ratio[k10] * w10 + table.ratio[k11] * w11;
}

/** Inverse of the rectilinear eye-level projection (skyProjection.projectPerspective): screen point → altitude/azimuth. */
export function createUnprojector(view: ViewDirection, width: number, height: number, zoom = 1) {
  const heading = view.heading * RAD, pitch = view.pitch * RAD;
  const ch = Math.cos(heading), sh = Math.sin(heading), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const focal = perspectiveFocal(width, height, zoom);
  return (px: number, py: number) => {
    const right = (px - width / 2) / focal, up = (height / 2 - py) / focal;
    // Camera basis in (north, east, up): forward f, right r, up u.
    const n = cp * ch - up * sp * ch - right * sh;
    const e = cp * sh - up * sp * sh + right * ch;
    const u = sp + up * cp;
    const len = Math.hypot(n, e, u);
    return {altitude: Math.asin(u / len) / RAD, azimuth: ((Math.atan2(e, n) / RAD) + 360) % 360};
  };
}

/** Grid cells across the longer screen axis. */
export const SKY_GRID = 64;

export type SkyBackgroundStats = {centre: number; mean: number; max: number};

/**
 * Paints the background into `context` (CSS pixel space) and returns the brightness over the dark
 * sky at the view centre, the mean and the maximum above the horizon (used by the star model's
 * adaptation and the Milky Way).
 */
export class SkyBackground {
  private canvas: HTMLCanvasElement | OffscreenCanvas | null = null;
  private image: ImageData | null = null;
  private scratch = [0, 0, 0];

  paint(context: CanvasRenderingContext2D, table: SkyTable, view: ViewDirection, width: number, height: number, zoom: number): SkyBackgroundStats {
    const across = SKY_GRID, cols = width >= height ? across : Math.max(8, Math.round(across * width / height));
    const rows = width >= height ? Math.max(8, Math.round(across * height / width)) : across;
    if (!this.canvas || this.canvas.width !== cols || this.canvas.height !== rows) {
      this.canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(cols, rows) : Object.assign(document.createElement('canvas'), {width: cols, height: rows});
      this.image = new ImageData(cols, rows);
    }
    const image = this.image!, data = image.data, out = this.scratch;
    const unproject = createUnprojector(view, width, height, zoom);
    let sum = 0, count = 0, max = 0;
    for (let r = 0; r < rows; r++) {
      // Cell centres, so the scaled picture lines up with the screen.
      const py = (r + .5) * height / rows;
      for (let c = 0; c < cols; c++) {
        const {altitude, azimuth} = unproject((c + .5) * width / cols, py);
        const ratio = lookupSky(table, altitude, azimuth, out);
        const k = (r * cols + c) * 4;
        data[k] = out[0]; data[k + 1] = out[1]; data[k + 2] = out[2]; data[k + 3] = 255;
        if (altitude >= 0) { sum += ratio; count++; if (ratio > max) max = ratio; }
      }
    }
    const surface = this.canvas!.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
    surface.putImageData(image, 0, 0);
    context.save();
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    // Stretch so cell centres land on their screen positions (half a cell outside each edge).
    context.drawImage(this.canvas as CanvasImageSource, -width / cols / 2, -height / rows / 2, width + width / cols, height + height / rows);
    context.restore();
    const centre = unproject(width / 2, height / 2);
    return {centre: lookupSky(table, centre.altitude, centre.azimuth, out), mean: count ? sum / count : 1, max: max || 1};
  }
}

