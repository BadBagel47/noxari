import type {ViewDirection} from './skyProjection';

export type OrientationReading = {
  alpha: number | null; beta: number | null; gamma: number | null;
  absolute?: boolean; webkitCompassHeading?: number; webkitCompassAccuracy?: number;
};
export const wrapHeading = (angle: number) => (angle % 360 + 360) % 360;

export function orientationSampleTime(stamp: number, now: number, timeOrigin: number) {
  const value = stamp > 1e12 ? stamp - timeOrigin : stamp;
  return Number.isFinite(value) && value >= 0 && value <= now + 5 ? value : now;
}

// W3C intrinsic Z-X'-Y'' rotation. Look along the back of the screen (-Z),
// rather than its top edge. This also handles portrait/landscape rotation.
export function deviceDirection(reading: OrientationReading): (ViewDirection & {absolute: boolean}) | null {
  const {alpha, beta, gamma} = reading;
  if (alpha === null || beta === null || gamma === null || ![alpha, beta, gamma].every(Number.isFinite)) return null;
  const rad = Math.PI / 180;
  const a = alpha * rad, b = beta * rad, g = gamma * rad;
  const east = -Math.cos(a) * Math.sin(g) - Math.sin(a) * Math.sin(b) * Math.cos(g);
  const north = -Math.sin(a) * Math.sin(g) + Math.cos(a) * Math.sin(b) * Math.cos(g);
  const up = -Math.cos(b) * Math.cos(g);
  // Heading is undefined when the screen faces straight up or down.
  if (Math.hypot(east, north) < .01) return null;
  const compass = reading.webkitCompassHeading;
  const hasCompass = typeof compass === 'number' && Number.isFinite(compass) && (reading.webkitCompassAccuracy === undefined || reading.webkitCompassAccuracy >= 0);
  const correction = hasCompass ? compass + alpha : 0;
  const pitch = Math.asin(Math.max(-1, Math.min(1, up))) / rad;
  return {heading: wrapHeading(Math.atan2(east, north) / rad + correction), pitch: Math.abs(pitch) < 1e-10 ? 0 : pitch, absolute: hasCompass || reading.absolute === true};
}

type Direction = NonNullable<ReturnType<typeof deviceDirection>>;
type Pose = {heading: number; pitch: number; at: number};
export type DirectionTransition = {
  id: number; atMs: number;
  kind: 'compass-start' | 'manual-north' | 'compass-reference' | 'relative-fallback' | 'compass-restored';
  reference: DirectionDiagnostics['reference'];
  headingBeforeDegrees: number | null; headingAfterDegrees: number | null;
  /** Manual offset or relative-to-compass offset in use after the transition, when there is one. */
  offsetDegrees: number | null;
};
export type DirectionDiagnostics = {
  /** What drives the view: the north-referenced stream, the relative stream as a stand-in, or nothing yet. */
  source: 'compass' | 'relative' | 'none';
  reference: 'none' | 'compass' | 'manual';
  check: 'waiting' | 'compass' | 'relative-fallback' | 'relative-only' | 'manual';
  /** Relative stream (with its last paired offset) minus the compass: information only, never used to move the view. */
  differenceDegrees: number | null;
  compassReady: boolean;
  motionAgeMs: number | null;
  compassAgeMs: number | null;
  /** Magnetic declination added to compass headings (true north), from WMM2025 at the selected place. */
  declinationDegrees: number;
  manualOffsetDegrees: number | null;
};
const delta = (a: number, b: number) => (a - b + 540) % 360 - 180;
/** Compass data older than this hands the view to the relative stream. */
export const COMPASS_STALE_MS = 1000;
const PAIR_MS = 150;
const SWITCH_SMOOTH_MS = 450, SWITCH_WINDOW_MS = 1200;
/**
 * B-023 (2026-12-07): adaptive smoothing. Compass streams on phones jitter by a degree or two even
 * when the phone is held still, which shook the view. The time constant now depends on how far the
 * reading is from the shown direction: small differences (sensor noise while still) are smoothed
 * heavily, large ones (a real turn) follow quickly. Between the two it changes smoothly (log scale),
 * so there is no threshold to step over and no automatic jump (the B-001 decision still holds).
 */
export const REST_SMOOTH_MS = 900, MOVE_SMOOTH_MS = 110, REST_DEGREES = .6, MOVE_DEGREES = 5;
export function adaptiveSmoothing(differenceDegrees: number) {
  const t = Math.max(0, Math.min(1, Math.log(Math.max(differenceDegrees, 1e-6) / REST_DEGREES) / Math.log(MOVE_DEGREES / REST_DEGREES)));
  return REST_SMOOTH_MS * (MOVE_SMOOTH_MS / REST_SMOOTH_MS) ** t;
}
const unit = (heading: number, pitch: number): [number, number, number] => {
  const h = heading * Math.PI / 180, p = pitch * Math.PI / 180;
  return [Math.cos(p) * Math.sin(h), Math.cos(p) * Math.cos(h), Math.sin(p)];
};

/**
 * B-001 (2026-12-06): follow the north-referenced stream directly, with vector smoothing (adaptive, B-023),
 * as geo-kit does. The relative stream is only a stand-in while compass data is missing; its offset
 * is learned from fresh paired readings and it never corrects the compass. Headings are true north:
 * the compass (magnetic) plus the declination at the place. A manual "Align north" adds a fixed
 * offset until the user returns to the compass. No automatic jumps, no uncertainty hold.
 */
export class PhoneDirectionTracker {
  private compass: Pose | null = null;
  private relative: Pose | null = null;
  private pairOffset: number | null = null;
  private declination = 0;
  private manual: number | null = null;
  private fallback = false;
  private switchAt = -Infinity;
  private smoothed: [number, number, number] | null = null;
  private smoothedAt: number | null = null;
  private lastBase: {heading: number; pitch: number; magnetic: boolean} | null = null;
  private firstAt: number | null = null;
  private output: Direction | null = null;
  private transitions: DirectionTransition[] = [];
  private transitionId = 0;

  takeTransitions() { return this.transitions.splice(0); }
  private record(kind: DirectionTransition['kind'], now: number, before: number | null, offset: number | null) {
    this.transitions.push({id: ++this.transitionId, atMs: now, kind, reference: this.reference(),
      headingBeforeDegrees: before, headingAfterDegrees: this.output?.heading ?? null, offsetDegrees: offset});
    if (this.transitions.length > 32) this.transitions.shift();
  }
  private reference(): DirectionDiagnostics['reference'] { return this.manual !== null ? 'manual' : this.compass ? 'compass' : 'none'; }
  private compassFresh(now: number) { return Boolean(this.compass && now - this.compass.at >= -5 && now - this.compass.at <= COMPASS_STALE_MS); }

  setDeclination(degrees: number) { if (Number.isFinite(degrees)) this.declination = degrees; }

  update(reading: OrientationReading, source: string, at = performance.now(), now = at): ReturnType<typeof deviceDirection> {
    if (!Number.isFinite(at) || !Number.isFinite(now) || at > now + 5) return null;
    const referenced = deviceDirection(reading);
    if (!referenced) return null;
    this.firstAt ??= now;
    if (referenced.absolute && !(typeof reading.webkitCompassAccuracy === 'number' && reading.webkitCompassAccuracy > 25)) {
      if (this.compass && at < this.compass.at) return null;
      const first = !this.compass;
      this.compass = {heading: referenced.heading, pitch: referenced.pitch, at};
      if (this.relative && Math.abs(this.relative.at - at) <= PAIR_MS) this.pairOffset = delta(this.compass.heading, this.relative.heading);
      const before = this.output?.heading ?? null;
      if (this.fallback) { this.fallback = false; this.switchAt = now; }
      const out = this.publish(this.compass.heading, this.compass.pitch, true, at);
      if (first) this.record('compass-start', now, before, this.manual);
      else if (this.switchAt === now) this.record('compass-restored', now, before, this.manual);
      return out;
    }
    // Only the relative stream (deviceorientation without a compass) reaches this point.
    if (source !== 'deviceorientation' && !reading.webkitCompassHeading) return null;
    const raw = deviceDirection({...reading, absolute: false, webkitCompassHeading: undefined})!;
    if (this.relative && at < this.relative.at) return null;
    this.relative = {heading: raw.heading, pitch: raw.pitch, at};
    if (this.compass && Math.abs(this.compass.at - at) <= PAIR_MS) this.pairOffset = delta(this.compass.heading, raw.heading);
    if (this.compassFresh(now)) return null;
    // At start-up, give the compass a moment before treating the browser as relative-only.
    if (!this.compass && this.manual === null && now - this.firstAt! < COMPASS_STALE_MS) return null;
    const known = this.pairOffset !== null;
    if (this.compass && !this.fallback) {
      const before = this.output?.heading ?? null;
      this.fallback = true; this.switchAt = now;
      const out = this.publish(raw.heading + (this.pairOffset ?? 0), raw.pitch, known, at);
      this.record('relative-fallback', now, before, this.pairOffset);
      return out;
    }
    return this.publish(raw.heading + (this.pairOffset ?? 0), raw.pitch, known, at);
  }

  /** Magnetic (or, for relative-only devices, arbitrary) base heading → true north, manual offset, smoothing. */
  private publish(base: number, pitch: number, magnetic: boolean, at: number): Direction {
    this.lastBase = {heading: base, pitch, magnetic};
    const heading = wrapHeading(base + (magnetic ? this.declination : 0) + (this.manual ?? 0));
    const target = unit(heading, pitch);
    const dt = this.smoothedAt === null ? Infinity : Math.max(0, at - this.smoothedAt);
    this.smoothedAt = at;
    if (!this.smoothed || !Number.isFinite(dt) || dt > 1000) this.smoothed = target;
    else {
      const s = this.smoothed;
      const difference = Math.acos(Math.max(-1, Math.min(1, s[0] * target[0] + s[1] * target[1] + s[2] * target[2]))) * 180 / Math.PI;
      // Just after a switch between streams, never faster than the switch glide (no step).
      const tau = Math.max(adaptiveSmoothing(difference), at - this.switchAt < SWITCH_WINDOW_MS ? SWITCH_SMOOTH_MS : 0);
      const k = 1 - Math.exp(-dt / tau);
      const next: [number, number, number] = [s[0] + (target[0] - s[0]) * k, s[1] + (target[1] - s[1]) * k, s[2] + (target[2] - s[2]) * k];
      const n = Math.hypot(...next);
      this.smoothed = n > 1e-6 ? [next[0] / n, next[1] / n, next[2] / n] : target;
    }
    const [east, north, up] = this.smoothed;
    this.output = {heading: Math.hypot(east, north) < 1e-6 ? heading : wrapHeading(Math.atan2(east, north) * 180 / Math.PI),
      pitch: Math.asin(Math.max(-1, Math.min(1, up))) * 180 / Math.PI, absolute: magnetic || this.manual !== null};
    return this.output;
  }
  /** A user action applies at once (no glide): the new reference is what they asked for. */
  private republish(now: number) {
    if (!this.lastBase) return null;
    this.smoothed = null;
    return this.publish(this.lastBase.heading, this.lastBase.pitch, this.lastBase.magnetic, this.smoothedAt ?? now);
  }

  /** The back of the phone points at known true north: hold that until the user returns to the compass. */
  alignNorth(now = performance.now()): ReturnType<typeof deviceDirection> {
    const fresh = this.compassFresh(now) || Boolean(this.relative && now - this.relative.at <= 500);
    if (!this.lastBase || !fresh) return null;
    const before = this.output?.heading ?? null;
    this.manual = wrapHeading(-(this.lastBase.heading + (this.lastBase.magnetic ? this.declination : 0)));
    const out = this.republish(now);
    this.record('manual-north', now, before, this.manual);
    return out;
  }

  /** Drop a manual north and follow the compass again. */
  useCompass(now = performance.now()): ReturnType<typeof deviceDirection> {
    if (!this.compassFresh(now)) return null;
    const before = this.output?.heading ?? null;
    this.manual = null;
    this.lastBase = {heading: this.compass!.heading, pitch: this.compass!.pitch, magnetic: true};
    this.fallback = false;
    const out = this.republish(now);
    this.record('compass-reference', now, before, null);
    return out;
  }

  diagnostics(now = performance.now()): DirectionDiagnostics {
    const compassFresh = this.compassFresh(now);
    const source: DirectionDiagnostics['source'] = compassFresh ? 'compass' : this.relative ? 'relative' : this.compass ? 'compass' : 'none';
    const difference = compassFresh && this.relative && this.pairOffset !== null && now - this.relative.at <= 500
      ? delta(this.relative.heading + this.pairOffset, this.compass!.heading) : null;
    const check: DirectionDiagnostics['check'] = !this.output ? 'waiting' : this.manual !== null ? 'manual'
      : source === 'compass' ? 'compass' : this.compass ? 'relative-fallback' : 'relative-only';
    const primary = source === 'relative' ? this.relative : this.compass;
    return {source, reference: this.reference(), check, differenceDegrees: difference, compassReady: compassFresh,
      motionAgeMs: primary ? Math.max(0, now - primary.at) : null,
      compassAgeMs: this.compass ? Math.max(0, now - this.compass.at) : null,
      declinationDegrees: this.declination, manualOffsetDegrees: this.manual};
  }

  direction(): ReturnType<typeof deviceDirection> { return this.output; }
}
