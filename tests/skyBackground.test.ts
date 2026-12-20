import {describe, expect, it} from 'vitest';
import {buildSkyTable, createUnprojector, lookupSky} from '../src/skyBackground';
import {projectPerspective} from '../src/skyProjection';

describe('F-079 step 2c sky background', () => {
  it('unprojects screen points back to the directions projectPerspective draws there', () => {
    for (const view of [{heading: 0, pitch: 0}, {heading: 137, pitch: 35}, {heading: 290, pitch: 70}]) {
      for (const zoom of [1, 4]) {
        const unproject = createUnprojector(view, 400, 800, zoom);
        for (const [x, y] of [[200, 400], [10, 30], [390, 700], [120, 520]]) {
          const direction = unproject(x, y);
          const back = projectPerspective(direction, view, 400, 800, false, true, zoom)!;
          expect(back.x).toBeCloseTo(x, 6);
          expect(back.y).toBeCloseTo(y, 6);
        }
      }
    }
  });

  it('looks up a table that is dark at night and brighter towards a high Moon', () => {
    const night = buildSkyTable({sun: {altitude: -40, azimuth: 0}, moon: {altitude: -30, azimuth: 0}, moonMagnitude: -10, latitude: 59, month: 12, year: 2026});
    const moonlit = buildSkyTable({sun: {altitude: -40, azimuth: 0}, moon: {altitude: 50, azimuth: 180}, moonMagnitude: -12.5, latitude: 59, month: 12, year: 2026});
    const out = [0, 0, 0];
    expect(lookupSky(night, 90, 0, out)).toBeCloseTo(1, 2);
    const near = lookupSky(moonlit, 45, 180, out), far = lookupSky(moonlit, 30, 0, out);
    expect(near).toBeGreaterThan(far);
    expect(far).toBeGreaterThan(1);
  });

  it('wraps azimuth smoothly across north', () => {
    const table = buildSkyTable({sun: {altitude: -8, azimuth: 300}, moon: {altitude: -30, azimuth: 0}, moonMagnitude: -10, latitude: 59, month: 12, year: 2026});
    const a = [0, 0, 0], b = [0, 0, 0];
    lookupSky(table, 10, 359.9, a); lookupSky(table, 10, .1, b);
    for (let c = 0; c < 3; c++) expect(Math.abs(a[c] - b[c])).toBeLessThan(1);
  });
});
