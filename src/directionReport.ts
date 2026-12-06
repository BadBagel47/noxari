import type {DirectionDiagnostics, DirectionTransition, OrientationReading, deviceDirection} from './deviceDirection';

export type DirectionSample = {
  receivedAtMs: number; sampleAtMs: number; source: string; rawAbsolute?: boolean;
  input: OrientationReading; direction: ReturnType<typeof deviceDirection>; check: DirectionDiagnostics;
  following: boolean; viewEnabled: boolean;
};
/** B-001: one entry per second for the last ten minutes, so the start of a problem is still there at download. */
export type TraceEntry = {atMs: number; heading: number | null; pitch: number | null; source: DirectionDiagnostics['source']; check: DirectionDiagnostics['check']; differenceDegrees: number | null};
type Incident = {trigger: DirectionTransition; transitions: DirectionTransition[]; before: DirectionSample[]; after: DirectionSample[]};

// Keep recent readings plus bounded frozen windows around warnings/recovery.
// Waiting to download must not erase the event that prompted the report.
export class DirectionReportLog {
  private samples: DirectionSample[] = [];
  private transitions: DirectionTransition[] = [];
  private incidents: Incident[] = [];
  private sampledAt: Record<string, number> = {};
  private trace: TraceEntry[] = [];

  get hasData() { return this.samples.length > 0 || this.transitions.length > 0 || this.trace.length > 0; }

  recordTransition(event: DirectionTransition) {
    this.transitions.push(event);
    if (this.transitions.length > 32) this.transitions.shift();
    for (const incident of this.incidents) {
      if (incident.after.length < 100) {
        incident.transitions.push(event);
        if (incident.transitions.length > 32) incident.transitions.shift();
      }
    }
    // Freeze the readings around a hand-over between compass and relative stream.
    if (event.kind !== 'relative-fallback' && event.kind !== 'compass-restored') return;
    this.incidents.push({trigger: event, transitions: [event], before: this.samples.slice(-200), after: []});
    if (this.incidents.length > 3) this.incidents.shift();
  }

  recordSample(sample: DirectionSample, force = false) {
    if (!force && sample.receivedAtMs - (this.sampledAt[sample.source] ?? -Infinity) < 50) return;
    this.sampledAt[sample.source] = sample.receivedAtMs;
    this.samples.push(sample);
    if (this.samples.length > 400) this.samples.shift();
    for (const incident of this.incidents) if (incident.after.length < 100) incident.after.push(sample);
  }

  recordTrace(atMs: number, direction: {heading: number; pitch: number} | null, check: DirectionDiagnostics) {
    const last = this.trace[this.trace.length - 1];
    if (last && atMs - last.atMs < 1000) return;
    this.trace.push({atMs, heading: direction?.heading ?? null, pitch: direction?.pitch ?? null, source: check.source, check: check.check, differenceDegrees: check.differenceDegrees});
    if (this.trace.length > 600) this.trace.shift();
  }

  snapshot() {
    return {samples: [...this.samples], transitions: [...this.transitions], trace: [...this.trace],
      incidents: this.incidents.map(incident => ({...incident, transitions: [...incident.transitions], before: [...incident.before], after: [...incident.after]}))};
  }
}
