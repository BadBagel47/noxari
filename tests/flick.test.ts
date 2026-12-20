import {describe, expect, it} from 'vitest';
import {FLICK_TIME_CONSTANT_MS, FlickTracker, flickStep} from '../src/flick';

const swipe = (tracker: FlickTracker, speed: number, from = 0, frames = 8) => {
  for (let i = 1; i <= frames; i++) tracker.add(from + i * 16, speed * 16, 0);
  return from + frames * 16;
};

describe('F-081 flick to glide', () => {
  it('glides after a quick swipe that lifts while moving', () => {
    const tracker = new FlickTracker(), end = swipe(tracker, 2);
    const velocity = tracker.release(end + 4)!;
    expect(velocity.vx).toBeGreaterThan(1.5); expect(velocity.vx).toBeLessThan(2.1);
    expect(velocity.vy).toBe(0);
  });
  it('does not glide after drag, rest and release', () => {
    const tracker = new FlickTracker(), end = swipe(tracker, 2);
    expect(tracker.release(end + 120)).toBeNull();
  });
  it('does not glide after a slow drag', () => {
    const tracker = new FlickTracker(), end = swipe(tracker, .2);
    expect(tracker.release(end + 4)).toBeNull();
  });
  it('only uses the last movement (a slow start does not dampen a fast end)', () => {
    const tracker = new FlickTracker();
    let t = swipe(tracker, .1, 0, 20);
    t = swipe(tracker, 3, t, 5);
    expect(tracker.release(t)!.vx).toBeGreaterThan(2.2);
  });
  it('caps very fast flicks', () => {
    const tracker = new FlickTracker(), end = swipe(tracker, 40);
    expect(Math.hypot(tracker.release(end)!.vx, 0)).toBeLessThanOrEqual(5);
  });
  it('slows down smoothly and travels speed × time constant in total', () => {
    let travelled = 0, elapsed = 0, previous = Infinity, done = false;
    while (!done && elapsed < 5000) {
      const step = flickStep(2, 0, elapsed, elapsed + 16);
      expect(step.dx).toBeLessThanOrEqual(previous); previous = step.dx;
      travelled += step.dx; elapsed += 16; done = step.done;
    }
    expect(done).toBe(true);
    expect(elapsed).toBeLessThan(1500);
    expect(travelled / (2 * FLICK_TIME_CONSTANT_MS)).toBeGreaterThan(.95);
    expect(travelled / (2 * FLICK_TIME_CONSTANT_MS)).toBeLessThanOrEqual(1);
  });
});
