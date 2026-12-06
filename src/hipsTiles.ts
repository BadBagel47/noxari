import type {ObservingLocation} from './astronomy';
import {HIPS_TILE, hipsLocateFast, hipsOrderFor} from './hips';
import {milkyWayBasis} from './milkyWay';
import type {ViewDirection} from './skyProjection';

/**
 * F-063: shared loader for DSS2 colour HiPS tiles, used by the GPU renderer and the Canvas painter.
 * - Official mirrors of the same survey (identical files): MAST on AWS, ESA ESASky, IRSA. Each tile
 *   always comes from the same mirror (tile number modulo the list, so browser caching works), and
 *   another mirror is tried if one fails or refuses (HTTP 429).
 * - The all-sky preview (Norder3/Allsky.jpg, one 0.8 MB file) loads first, so something is always
 *   shown while sharper tiles arrive.
 * - Wanted tiles cover the view plus a margin (neighbours are fetched before they come into view),
 *   newest wishes first, a few downloads per mirror at a time; parent first and after a short rest
 *   (F-079, see HipsTiles).
 * Requests only name a sky tile; nothing about the place or time is sent.
 */
export const DSS_MIRRORS = [
  'https://stpubdata.s3.us-east-1.amazonaws.com/mast/skybackgrounds/DSSColor',
  'https://skies.esac.esa.int/DSSColor',
  'https://irsa.ipac.caltech.edu/data/hips/CDS/DSS2/color',
];
export const ALLSKY_COLUMNS = 27, ALLSKY_TILE = 64;

export type TileKey = {order: number; tile: number};
export type LoadedTile = TileKey & {image: HTMLImageElement; pixels: () => Uint8ClampedArray};

/** Coarsest real tile level (the all-sky preview sits below it). Tiles here are asked for at once. */
export const HIPS_BASE_ORDER = 3;
/**
 * F-079 (step 2A, clean room): a finer tile is only asked for once its area has stayed wanted this
 * long, so tiles that are only swept past are never downloaded. Tuned in the browser between 0.5 and
 * 1 s: 0.6 s keeps a resting view sharpening quickly while a pan does not fetch what it crosses.
 */
export const FINE_TILE_DELAY_MS = 600;
const MAX_TILES = 96, PER_MIRROR = 3, MAX_QUEUE = 96;
export const tileId = (order: number, tile: number) => `${order}/${tile}`;
export const mirrorUrl = (mirror: number, order: number, tile: number) =>
  `${DSS_MIRRORS[mirror % DSS_MIRRORS.length]}/Norder${order}/Dir${Math.floor(tile / 10000) * 10000}/Npix${tile}.jpg`;
/** Nested HEALPix numbering: the tile containing `tile` (at `order`) at the coarser `target` order. */
export const ancestorTile = (order: number, tile: number, target: number) => Math.floor(tile / 4 ** (order - target));

function pixelsOf(image: HTMLImageElement) {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d', {willReadFrequently: true})!;
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, canvas.width, canvas.height).data;
}

/** Result of one download: the image, or 'missing' when the mirror says the file does not exist. */
export type TileLoad = (url: string) => Promise<HTMLImageElement | 'missing'>;

/**
 * Default download: fetch (so a missing file is told apart from a refused or failed request), then
 * decode outside the drawing. S3 answers 403 for files that do not exist, so 403/404/410 count as
 * "missing on this mirror"; anything else is an ordinary failure that may be retried later.
 */
export const fetchTile: TileLoad = async url => {
  const response = await fetch(url, {mode: 'cors', credentials: 'omit'});
  if (response.status === 404 || response.status === 403 || response.status === 410) return 'missing';
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const image = new Image();
  image.src = URL.createObjectURL(await response.blob());
  try { await image.decode(); } catch (error) { URL.revokeObjectURL(image.src); throw error; }
  return image;
};

/** Wanted tiles for a view: a sample grid over the view plus a margin, at the order where a tile pixel is about a screen pixel. */
export function wantedTiles(view: ViewDirection, zoom: number, time: Date, location: ObservingLocation, width: number, height: number, margin = 1.35) {
  const basis = milkyWayBasis(time, location);
  const heading = view.heading * Math.PI / 180, pitch = view.pitch * Math.PI / 180;
  const ch = Math.cos(heading), sh = Math.sin(heading), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const focal = Math.max(width, height) / 2 * zoom;
  const order = hipsOrderFor(90 / zoom / Math.max(width, height));
  const found = new Map<number, number>(), out = new Int32Array(1);
  const cols = 16, rows = 12;
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const right = (c / cols - .5) * width * margin / focal, above = (.5 - r / rows) * height * margin / focal;
    const n = cp * ch - right * sh - above * sp * ch, w = -cp * sh - right * ch + above * sp * sh, u = sp + above * cp;
    const x = n * basis[0] + w * basis[3] + u * basis[6], y = n * basis[1] + w * basis[4] + u * basis[7], z = n * basis[2] + w * basis[5] + u * basis[8];
    const ra = (Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI), sinDec = z / Math.sqrt(x * x + y * y + z * z);
    const distance = Math.hypot(c / cols - .5, r / rows - .5);
    const tile = hipsLocateFast(ra, sinDec, order, out), known = found.get(tile);
    if (known === undefined || distance < known) found.set(tile, distance);
  }
  // From the centre outwards.
  const list = [...found.entries()].sort((a, b) => a[1] - b[1]);
  return {order, tiles: list.map(([tile]) => ({order, tile}))};
}

type Pending = TileKey & {id: string; mirror: number; attempt: number; missingOn: number};

/**
 * F-079 step 2A (written in a clean room from docs/research/stellarium-sky.md, section 1 points 2–5,
 * and the IVOA HiPS standard; no Stellarium code read):
 * - parent first: a tile is only requested once the tile above it is loaded, so requests run coarse → fine;
 * - while a tile is missing, the renderers draw its nearest loaded ancestor (`nearest`), cropped and
 *   enlarged, and the all-sky preview below that, so the picture sharpens step by step instead of popping;
 * - finer than the base level only after FINE_TILE_DELAY_MS of being wanted;
 * - tiles that do not exist on any mirror are remembered and never asked for again (nor their children).
 */
export class HipsTiles {
  private loaded = new Map<string, LoadedTile>();
  private used: string[] = [];
  private loading = new Set<string>();
  private queue: Pending[] = [];
  private active = DSS_MIRRORS.map(() => 0);
  private retryAt = new Map<string, number>();
  private missing = new Set<string>();
  private wishedSince = new Map<string, number>();
  private lastWishes: TileKey[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private timerDue = Infinity;
  private allskyImage: HTMLImageElement | null = null;
  private allskyPixels: Uint8ClampedArray | null = null;
  private allskyLoading = false;
  /** Bumped whenever a tile or the preview arrives (renderers re-upload / redraw). */
  version = 0;
  /** Diagnostics for browser checks: downloads started, and tiles found missing. */
  readonly stats = {requested: 0, missing: 0};

  constructor(private onChange: () => void, private load: TileLoad = fetchTile, private delay = FINE_TILE_DELAY_MS) {}

  get allsky() {
    if (!this.allskyImage && !this.allskyLoading && typeof Image !== 'undefined') {
      this.allskyLoading = true;
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = () => { this.allskyImage = image; this.version++; this.onChange(); };
      image.onerror = () => { this.allskyLoading = false; };
      image.src = `${DSS_MIRRORS[0]}/Norder3/Allsky.jpg`;
    }
    return this.allskyImage;
  }

  allskyData() {
    if (!this.allskyPixels && this.allsky) {
      try { this.allskyPixels = pixelsOf(this.allsky); } catch { return null; }
    }
    return this.allskyPixels;
  }

  get(order: number, tile: number) {
    const id = tileId(order, tile), entry = this.loaded.get(id);
    if (entry) {
      const at = this.used.indexOf(id);
      if (at >= 0) this.used.splice(at, 1);
      this.used.push(id);
    }
    return entry ?? null;
  }

  /** The tile itself if loaded, else its nearest loaded ancestor down to the base level (null: use the all-sky preview). */
  nearest(order: number, tile: number) {
    for (let k = order; k >= HIPS_BASE_ORDER; k--) {
      const found = this.get(k, ancestorTile(order, tile, k));
      if (found) return found;
    }
    return null;
  }

  /** What to draw for the wanted tiles: each one or its nearest loaded ancestor, without repeats, most important first. */
  drawable(tiles: TileKey[], limit = Infinity) {
    const out: LoadedTile[] = [], seen = new Set<string>();
    for (const {order, tile} of tiles) {
      const found = this.nearest(order, tile);
      if (!found) continue;
      const id = tileId(found.order, found.tile);
      if (seen.has(id)) continue;
      seen.add(id); out.push(found);
      if (out.length >= limit) break;
    }
    return out;
  }

  isMissing(order: number, tile: number) {
    for (let k = order; k >= HIPS_BASE_ORDER; k--) if (this.missing.has(tileId(k, ancestorTile(order, tile, k)))) return true;
    return false;
  }

  /**
   * Ask for the view's tiles (most important first). Times use the monotonic clock (`performance.now`),
   * which a fixed test clock or a changed device time does not stop. Each wish turns into one request: the child of
   * its deepest loaded ancestor (parent first). Finer than the base level only after the delay.
   */
  want(tiles: TileKey[], now = performance.now()) {
    this.lastWishes = tiles;
    const since = new Map<string, number>(), requests: Pending[] = [], seen = new Set<string>();
    let nextDue = Infinity;
    for (const {order, tile} of tiles) {
      const id = tileId(order, tile), first = this.wishedSince.get(id) ?? now;
      since.set(id, first);
      if (this.loaded.has(id) || this.isMissing(order, tile)) continue;
      let next = HIPS_BASE_ORDER;
      for (let k = order - 1; k >= HIPS_BASE_ORDER; k--) if (this.loaded.has(tileId(k, ancestorTile(order, tile, k)))) { next = k + 1; break; }
      const nextTile = ancestorTile(order, tile, next), nextId = tileId(next, nextTile);
      if (seen.has(nextId) || this.loading.has(nextId) || (this.retryAt.get(nextId) ?? 0) > now) continue;
      if (next > HIPS_BASE_ORDER && now - first < this.delay) { nextDue = Math.min(nextDue, first + this.delay); continue; }
      seen.add(nextId);
      requests.push({order: next, tile: nextTile, id: nextId, mirror: nextTile % DSS_MIRRORS.length, attempt: 0, missingOn: 0});
    }
    this.wishedSince = since;
    // Coarse before fine; within a level the wish order (centre outwards) is kept.
    requests.sort((a, b) => a.order - b.order);
    // Newest wishes win: they go to the front of the queue in priority order.
    const fresher = new Set(requests.map(entry => entry.id));
    this.queue = [...requests, ...this.queue.filter(entry => !fresher.has(entry.id))].slice(0, MAX_QUEUE);
    this.pump();
    this.schedule(nextDue, now);
  }

  /** Re-check delayed wishes when they fall due, even if no frame is drawn meanwhile (no drawing of its own). */
  private schedule(due: number, now: number) {
    if (!Number.isFinite(due)) return;
    if (this.timer && this.timerDue <= due) return;
    if (this.timer) clearTimeout(this.timer);
    this.timerDue = due;
    this.timer = setTimeout(() => { this.timer = null; this.timerDue = Infinity; this.want(this.lastWishes); }, Math.max(0, due - now) + 5);
  }

  dispose() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private pump() {
    for (let i = 0; i < this.queue.length;) {
      const entry = this.queue[i];
      if (this.active[entry.mirror] >= PER_MIRROR) { i++; continue; }
      this.queue.splice(i, 1);
      this.start(entry);
    }
  }

  private start(entry: Pending) {
    const {id, order, tile, mirror} = entry;
    this.loading.add(id);
    this.active[mirror]++;
    this.stats.requested++;
    const finish = () => { this.active[mirror]--; this.loading.delete(id); };
    const next = (missingOn: number) => {
      if (entry.attempt + 1 < DSS_MIRRORS.length) {
        // Same tile from the next mirror (e.g. one refused with 429).
        this.queue.unshift({...entry, mirror: (mirror + 1) % DSS_MIRRORS.length, attempt: entry.attempt + 1, missingOn});
      } else if (missingOn === DSS_MIRRORS.length) {
        // No mirror has it: remember, so neither it nor its children are asked for again.
        this.missing.add(id); this.stats.missing++;
      } else this.retryAt.set(id, performance.now() + 30_000);
      this.pump();
    };
    this.load(mirrorUrl(mirror, order, tile)).then(result => {
      finish();
      if (result === 'missing') { next(entry.missingOn + 1); return; }
      let pixels: Uint8ClampedArray | null = null;
      this.loaded.set(id, {order, tile, image: result, pixels: () => pixels ??= pixelsOf(result)});
      this.used.push(id);
      while (this.used.length > MAX_TILES) {
        const old = this.loaded.get(this.used.shift()!);
        if (!old) continue;
        this.loaded.delete(tileId(old.order, old.tile));
        if (old.image.src.startsWith('blob:')) URL.revokeObjectURL(old.image.src);
      }
      this.version++;
      this.pump();
      this.onChange();
    }, () => { finish(); next(entry.missingOn); });
  }
}

/** Byte offset of an order-3 tile pixel inside the all-sky preview (27 columns of 64×64 tiles). */
export function allskyOffset(tile: number, localOffset: number, width = ALLSKY_COLUMNS * ALLSKY_TILE) {
  // localOffset is the RGBA byte offset inside a 512×512 tile: row = face x, column = face y.
  const pixel = localOffset / 4, row = Math.floor(pixel / HIPS_TILE), col = pixel % HIPS_TILE;
  const x = (tile % ALLSKY_COLUMNS) * ALLSKY_TILE + Math.floor(col / 8), y = Math.floor(tile / ALLSKY_COLUMNS) * ALLSKY_TILE + Math.floor(row / 8);
  return (y * width + x) * 4;
}
