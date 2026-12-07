import {describe, expect, it} from 'vitest';
import {deviceDirection, orientationSampleTime, PhoneDirectionTracker} from '../src/deviceDirection';

describe('phone back-screen direction', () => {
  it('looks north/east/south/west with an upright phone', () => {
    for (const [alpha, heading] of [[0, 0], [270, 90], [180, 180], [90, 270]]) {
      const direction = deviceDirection({alpha, beta: 90, gamma: 0, absolute: true})!;
      expect(direction.heading).toBeCloseTo(heading);
      expect(direction.pitch).toBe(0);
      expect(direction.absolute).toBe(true);
    }
  });
  it('handles upward tilt and the same direction with a landscape phone', () => {
    expect(deviceDirection({alpha: 0, beta: 120, gamma: 0})!.pitch).toBeCloseTo(30);
    const landscape = deviceDirection({alpha: 90, beta: 0, gamma: -90})!;
    expect(landscape.heading).toBeCloseTo(0);
    expect(landscape.pitch).toBeCloseTo(0);
  });
  it('uses an iOS compass reference and identifies relative-only readings', () => {
    expect(deviceDirection({alpha: 30, beta: 90, gamma: 0, webkitCompassHeading: 75})!.heading).toBeCloseTo(75);
    expect(deviceDirection({alpha: 30, beta: 90, gamma: 0})!.absolute).toBe(false);
    expect(deviceDirection({alpha: 30, beta: 90, gamma: 0, webkitCompassHeading: 75, webkitCompassAccuracy: -1})!.absolute).toBe(false);
  });
  it('rejects missing, invalid and vertically ambiguous readings', () => {
    expect(deviceDirection({alpha: null, beta: 90, gamma: 0})).toBeNull();
    expect(deviceDirection({alpha: NaN, beta: 90, gamma: 0})).toBeNull();
    expect(deviceDirection({alpha: 0, beta: 0, gamma: 0})).toBeNull();
  });
});

describe('B-001: follow the compass directly', () => {
  const relative = (alpha: number, beta = 90) => ({alpha, beta, gamma: 0, absolute: false});
  const absolute = (alpha: number, beta = 90) => ({alpha, beta, gamma: 0, absolute: true});
  // Back-of-phone heading for an upright phone is 360 − alpha.
  const alphaFor = (heading: number) => (360 - heading) % 360;
  const step = (a: number, b: number) => Math.abs((a - b + 540) % 360 - 180);
  const both = (tracker: PhoneDirectionTracker, t: number, compassHeading: number, relativeHeading: number) => {
    tracker.update(relative(alphaFor(relativeHeading)), 'deviceorientation', t);
    return tracker.update(absolute(alphaFor(compassHeading)), 'deviceorientationabsolute', t + 2);
  };

  it('shows the compass heading plus the declination; the relative stream never moves the view while the compass is fresh', () => {
    const tracker = new PhoneDirectionTracker();
    tracker.setDeclination(7.7);
    let out = null;
    for (let t = 0; t <= 1000; t += 50) {
      expect(tracker.update(relative(alphaFor(130 + t / 10)), 'deviceorientation', t)).toBeNull();
      out = tracker.update(absolute(alphaFor(48)), 'deviceorientationabsolute', t + 2);
    }
    expect(out!.heading).toBeCloseTo(55.7, 1);
    expect(out!.absolute).toBe(true);
    expect(tracker.diagnostics(1002)).toMatchObject({source: 'compass', reference: 'compass', check: 'compass', compassReady: true});
  });

  it('never jumps: the report case (offset 166° → 282°) gives no step and no hold', () => {
    const tracker = new PhoneDirectionTracker();
    let previous: number | null = null, largest = 0;
    for (let t = 0; t <= 30000; t += 50) {
      // The relative stream drifts by 116° relative to the compass; the compass is steady.
      const drift = Math.min(116, t / 100);
      const out = both(tracker, t, 311, 311 - 166 - drift);
      if (previous !== null) largest = Math.max(largest, step(out!.heading, previous));
      previous = out!.heading;
    }
    expect(largest).toBeLessThan(.5);
    expect(previous).toBeCloseTo(311, 1);
    expect(tracker.takeTransitions().map(event => event.kind)).toEqual(['compass-start']);
  });

  it('smooths a sudden compass change over a few frames instead of stepping', () => {
    const tracker = new PhoneDirectionTracker();
    for (let t = 0; t <= 1000; t += 20) tracker.update(absolute(alphaFor(10)), 'deviceorientationabsolute', t);
    const first = tracker.update(absolute(alphaFor(126)), 'deviceorientationabsolute', 1020)!;
    expect(step(first.heading, 10)).toBeLessThan(15);
    let out = first;
    for (let t = 1040; t <= 2000; t += 20) out = tracker.update(absolute(alphaFor(126)), 'deviceorientationabsolute', t)!;
    // B-023: the last fraction of a degree settles gently (heavier smoothing near rest).
    expect(step(out.heading, 126)).toBeLessThan(1);
    for (let t = 2020; t <= 4000; t += 20) out = tracker.update(absolute(alphaFor(126)), 'deviceorientationabsolute', t)!;
    expect(step(out.heading, 126)).toBeLessThan(.15);
  });

  it('lets the relative stream stand in when the compass pauses, then glides back', () => {
    const tracker = new PhoneDirectionTracker();
    for (let t = 0; t <= 1000; t += 50) both(tracker, t, 200, 80);
    const before = tracker.direction()!.heading;
    let out = null;
    for (let t = 1050; t <= 2600; t += 50) out = tracker.update(relative(alphaFor(80 + (t > 2000 ? 20 : 0))), 'deviceorientation', t) ?? out;
    expect(step(out!.heading, 220)).toBeLessThan(2);
    expect(tracker.diagnostics(2600)).toMatchObject({source: 'relative', check: 'relative-fallback'});
    const kinds = tracker.takeTransitions().map(event => event.kind);
    expect(kinds).toContain('relative-fallback');
    expect(step(before, 200)).toBeLessThan(1);
    // Compass back with a different value: no step on the first frame.
    const back = tracker.update(absolute(alphaFor(250)), 'deviceorientationabsolute', 2650)!;
    expect(step(back.heading, 220)).toBeLessThan(10);
    expect(tracker.takeTransitions().map(event => event.kind)).toEqual(['compass-restored']);
  });

  it('needs Align north on a relative-only browser and then follows turns', () => {
    const tracker = new PhoneDirectionTracker();
    tracker.setDeclination(7.7);
    expect(tracker.update(relative(alphaFor(30)), 'deviceorientation', 0)).toBeNull();
    let out = tracker.update(relative(alphaFor(30)), 'deviceorientation', 1000)!;
    expect(out.absolute).toBe(false);
    expect(tracker.diagnostics(1000).check).toBe('relative-only');
    out = tracker.alignNorth(1010)!;
    expect(out.heading).toBeCloseTo(0, 5);
    expect(out.absolute).toBe(true);
    for (let t = 1100; t <= 3000; t += 50) out = tracker.update(relative(alphaFor(120)), 'deviceorientation', t)!;
    expect(out.heading).toBeCloseTo(90, 0);
  });

  it('holds a manual north on top of the compass until the user returns to it', () => {
    const tracker = new PhoneDirectionTracker();
    tracker.setDeclination(5);
    for (let t = 0; t <= 1000; t += 50) tracker.update(absolute(alphaFor(70)), 'deviceorientationabsolute', t);
    expect(tracker.alignNorth(1000)!.heading).toBeCloseTo(0, 5);
    let out = null;
    for (let t = 1050; t <= 3000; t += 50) out = tracker.update(absolute(alphaFor(160)), 'deviceorientationabsolute', t);
    expect(out!.heading).toBeCloseTo(90, 0);
    expect(tracker.diagnostics(3000).check).toBe('manual');
    expect(tracker.useCompass(3000)!.heading).toBeCloseTo(165, 5);
    expect(tracker.takeTransitions().map(event => event.kind)).toEqual(['compass-start', 'manual-north', 'compass-reference']);
  });

  it('uses the iOS compass, ignores inaccurate iOS compass readings, and rejects out-of-order samples', () => {
    const tracker = new PhoneDirectionTracker();
    expect(tracker.update({alpha: 30, beta: 90, gamma: 0, webkitCompassHeading: 75, webkitCompassAccuracy: 10}, 'deviceorientation', 30)!.heading).toBeCloseTo(75);
    expect(tracker.update({alpha: 30, beta: 90, gamma: 0, webkitCompassHeading: 200, webkitCompassAccuracy: 40}, 'deviceorientation', 40)).toBeNull();
    expect(tracker.update({alpha: 30, beta: 90, gamma: 0, webkitCompassHeading: 75, webkitCompassAccuracy: 10}, 'deviceorientation', 10)).toBeNull();
  });

  it('normalizes epoch and monotonic event timestamps without concealing a delayed reading', () => {
    expect(orientationSampleTime(200, 250, 1700000000000)).toBe(200);
    expect(orientationSampleTime(1700000000200, 250, 1700000000000)).toBe(200);
    expect(orientationSampleTime(10, 5000, 1700000000000)).toBe(10);
    expect(orientationSampleTime(NaN, 250, 1700000000000)).toBe(250);
    expect(orientationSampleTime(99999, 250, 1700000000000)).toBe(250);
  });
});

describe('WMM2025 declination (true north)', () => {
  it('matches NOAA test values', async () => {
    const {magneticDeclination} = await import('../src/wmm');
    for (const [year, alt, lat, lon, expected] of [[2025, 94, -29, -110, 15.74], [2026, 33, -3, -147, 9.71], [2028.5, 95, 30, 28, 4.56], [2029.5, 66, -21, 32, -14.63]])
      expect(magneticDeclination(lat, lon, year, alt)).toBeCloseTo(expected, 1);
    // Stockholm 2026: magnetic north lies some degrees east of true north.
    expect(magneticDeclination(59.33, 18.07, 2026.9)).toBeGreaterThan(5);
  });
});

describe('adaptive smoothing (B-023)', () => {
  const absolute = (alpha: number) => ({alpha, beta: 90, gamma: 0, absolute: true});
  const step = (a: number, b: number) => Math.abs((a - b + 540) % 360 - 180);
  it('smooths heavily for small differences and lightly for real turns', async () => {
    const {adaptiveSmoothing, REST_SMOOTH_MS, MOVE_SMOOTH_MS} = await import('../src/deviceDirection');
    expect(adaptiveSmoothing(.2)).toBe(REST_SMOOTH_MS);
    expect(adaptiveSmoothing(20)).toBeCloseTo(MOVE_SMOOTH_MS);
    let previous = Infinity;
    for (let d = .1; d < 10; d *= 1.3) { const tau = adaptiveSmoothing(d); expect(tau).toBeLessThanOrEqual(previous); previous = tau; }
  });
  it('keeps the view nearly still when a held phone reports ±1.5° compass noise', async () => {
    const {PhoneDirectionTracker} = await import('../src/deviceDirection');
    const tracker = new PhoneDirectionTracker();
    let seed = 7;
    const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - .5) * 3; };
    let low = Infinity, high = -Infinity;
    for (let t = 0; t <= 20000; t += 20) {
      // alpha runs counter-clockwise: heading = 360 − alpha; true heading 120° plus noise.
      const out = tracker.update(absolute(360 - 120 - noise()), 'deviceorientationabsolute', t)!;
      if (t > 3000) { const offset = (out.heading - 120 + 540) % 360 - 180; low = Math.min(low, offset); high = Math.max(high, offset); }
    }
    // Raw noise spans 3°; the view should move far less.
    expect(high - low).toBeLessThan(.8);
  });
  it('follows a real turn without lagging far behind', async () => {
    const {PhoneDirectionTracker} = await import('../src/deviceDirection');
    const tracker = new PhoneDirectionTracker();
    for (let t = 0; t <= 1000; t += 20) tracker.update(absolute(360 - 100), 'deviceorientationabsolute', t);
    let out = null, worst = 0;
    // Turn at 40°/s for 1.5 s (100° → 160°).
    for (let t = 1020; t <= 2500; t += 20) {
      const heading = 100 + (t - 1000) * .04;
      out = tracker.update(absolute(360 - heading), 'deviceorientationabsolute', t)!;
      worst = Math.max(worst, step(out.heading, heading));
    }
    expect(worst).toBeLessThan(6);
    for (let t = 2520; t <= 3500; t += 20) out = tracker.update(absolute(360 - 160), 'deviceorientationabsolute', t)!;
    expect(step(out!.heading, 160)).toBeLessThan(.5);
  });
});
