import {describe, expect, it} from 'vitest';
import {PhoneDirectionTracker, type DirectionTransition} from '../src/deviceDirection';
import {DirectionReportLog, type DirectionSample} from '../src/directionReport';

const check = new PhoneDirectionTracker().diagnostics(0);
const sample = (time: number): DirectionSample => ({receivedAtMs: time, sampleAtMs: time, source: 'deviceorientation',
  rawAbsolute: false, input: {alpha: 0, beta: 90, gamma: 0}, direction: null, check, following: true, viewEnabled: true});
const transition = (id: number, atMs: number, kind: DirectionTransition['kind']): DirectionTransition => ({
  id, atMs, kind, reference: 'compass', headingBeforeDegrees: 120, headingAfterDegrees: 121, offsetDegrees: 40});

describe('local direction report history', () => {
  it('freezes readings around a hand-over between compass and motion sensor', () => {
    const log = new DirectionReportLog();
    for (let t = 0; t < 30000; t += 50) log.recordSample(sample(t));
    log.recordTransition(transition(1, 30000, 'relative-fallback'));
    for (let t = 30000; t < 60000; t += 50) log.recordSample(sample(t));
    const report = log.snapshot();
    expect(report.incidents).toHaveLength(1);
    expect(report.incidents[0].before).toHaveLength(200);
    expect(report.incidents[0].before.at(-1)!.receivedAtMs).toBe(29950);
    expect(report.incidents[0].after).toHaveLength(100);
    expect(report.samples).toHaveLength(400);
    log.recordTransition(transition(2, 60000, 'manual-north'));
    expect(log.snapshot().incidents).toHaveLength(1);
  });
  it('keeps a sparse trace of the last ten minutes', () => {
    const log = new DirectionReportLog();
    for (let t = 0; t < 15 * 60000; t += 100) log.recordTrace(t, {heading: t / 1000 % 360, pitch: 10}, check);
    const {trace} = log.snapshot();
    expect(trace).toHaveLength(600);
    expect(trace[0].atMs).toBe(5 * 60000);
    expect(trace[1].atMs - trace[0].atMs).toBe(1000);
  });
});
