/**
 * F-081: a quick swipe ("flick") keeps the view moving and slows it down, like scrolling a list on a
 * phone; dragging and then lifting the finger still stops the view where it is.
 *
 * - The finger's speed is measured over its last ≈ 80 ms of movement.
 * - If the finger rested (no movement for ≈ 60 ms) before it lifted, or moved slowly, there is no glide.
 * - The glide decays exponentially (time constant ≈ 325 ms, as list scrolling feels on phones), so it
 *   travels speed × 325 ms in total and fades out within about a second.
 */
export const FLICK_WINDOW_MS = 80;
export const FLICK_REST_MS = 60;
/** px per ms: slower releases are a plain drag and release. */
export const FLICK_MIN_SPEED = .45;
export const FLICK_MAX_SPEED = 5;
export const FLICK_TIME_CONSTANT_MS = 325;
/** The glide ends below this speed (px per ms). */
export const FLICK_STOP_SPEED = .05;

type Sample = {t: number; dx: number; dy: number};

export class FlickTracker {
  private samples: Sample[] = [];
  reset() { this.samples = []; }
  add(t: number, dx: number, dy: number) {
    this.samples.push({t, dx, dy});
    while (this.samples.length && t - this.samples[0].t > FLICK_WINDOW_MS * 2) this.samples.shift();
  }
  /** Release velocity in px per ms, or null when the release should not glide. */
  release(t: number): {vx: number; vy: number} | null {
    const last = this.samples[this.samples.length - 1];
    if (!last || t - last.t > FLICK_REST_MS) return null;
    const recent = this.samples.filter(sample => last.t - sample.t <= FLICK_WINDOW_MS);
    if (recent.length < 2) return null;
    // Movement of all recent samples over the time since the sample before the first one.
    const first = recent[0], span = Math.max(16, last.t - first.t + 16);
    let dx = 0, dy = 0;
    for (const sample of recent) { dx += sample.dx; dy += sample.dy; }
    let vx = dx / span, vy = dy / span;
    const speed = Math.hypot(vx, vy);
    if (speed < FLICK_MIN_SPEED) return null;
    if (speed > FLICK_MAX_SPEED) { vx *= FLICK_MAX_SPEED / speed; vy *= FLICK_MAX_SPEED / speed; }
    return {vx, vy};
  }
}

/** Distance (px) travelled between `elapsed0` and `elapsed1` ms after release, and whether the glide continues. */
export function flickStep(vx: number, vy: number, elapsed0: number, elapsed1: number) {
  const tau = FLICK_TIME_CONSTANT_MS, a = Math.exp(-elapsed0 / tau), b = Math.exp(-elapsed1 / tau);
  const share = tau * (a - b);
  const speedLeft = Math.hypot(vx, vy) * b;
  return {dx: vx * share, dy: vy * share, done: speedLeft < FLICK_STOP_SPEED};
}
