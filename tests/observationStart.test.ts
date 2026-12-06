import {describe, expect, it} from 'vitest';
import {initialObservation} from '../src/observationStart';
import {positionAt, stockholm} from '../src/astronomy';
import {Body} from 'astronomy-engine';

describe('night-preview startup (daytime or chosen)', () => {
  it('starts at a frozen darkest-night sample for the selected place without changing the supplied Now', () => {
    const now = new Date('2026-11-04T10:00:00Z'), start = initialObservation(now, stockholm);
    expect(start.mode).toBe('preview');expect(start.warning).toBeNull();
    expect(start.time.getTime()).not.toBe(now.getTime());expect(now.toISOString()).toBe('2026-11-04T10:00:00.000Z');
    expect(positionAt(Body.Sun, start.time, stockholm).altitude).toBeLessThan(-18);
    expect(start.time >= start.night.window.start && start.time <= start.night.window.end).toBe(true);
  });
  it('uses a stored southern location and retains bright-night and polar-day explanations', () => {
    const sydney = {name: 'Sydney', latitude: -33.8688, longitude: 151.2093, timeZone: 'Australia/Sydney'};
    const now = new Date('2026-06-21T12:00:00Z');
    const south = initialObservation(now, sydney, 'tonight');
    expect(positionAt(Body.Sun, south.time, sydney).altitude).toBeLessThan(-18);
    expect(south.warning).toBeNull();
    const summer = initialObservation(now, stockholm);expect(summer.warning).toBe('bright');
    const polar = {name: 'Tromso', latitude: 69.6492, longitude: 18.9553, timeZone: 'Europe/Oslo'};
    const day = initialObservation(now, polar);expect(day.warning).toBe('polarDay');expect(day.mode).toBe('preview');
    expect(positionAt(Body.Sun, day.time, polar).altitude).toBeGreaterThan(0);
  });
});

describe('F-078 start view', () => {
  it('starts on Now after sunset and on tonight’s darkest sky in daylight (automatic)', () => {
    const evening = new Date('2026-11-20T18:09:00Z'), start = initialObservation(evening, stockholm);
    expect(start.mode).toBe('live'); expect(start.time.getTime()).toBe(evening.getTime()); expect(start.reason).toBe('sunDown');
    const day = initialObservation(new Date('2026-11-20T11:00:00Z'), stockholm);
    expect(day.mode).toBe('preview'); expect(day.reason).toBe('sunUp');
  });
  it('follows an explicit choice', () => {
    const evening = new Date('2026-11-20T18:09:00Z'), day = new Date('2026-11-20T11:00:00Z');
    expect(initialObservation(evening, stockholm, 'tonight')).toMatchObject({mode: 'preview', reason: 'chosen'});
    expect(initialObservation(day, stockholm, 'now')).toMatchObject({mode: 'live', reason: 'chosen'});
  });
  it('reads unknown stored values as automatic', async () => {
    const {parseStartPreference} = await import('../src/observationStart');
    expect(parseStartPreference(null)).toBe('auto'); expect(parseStartPreference('x')).toBe('auto'); expect(parseStartPreference('now')).toBe('now');
  });
});
