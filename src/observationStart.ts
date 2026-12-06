import {Body} from 'astronomy-engine';
import {darkestNightSample, nightContext, positionAt, type ObservingLocation} from './astronomy';

/** F-078: what the app shows when it opens. "auto": now after sunset, otherwise tonight's darkest sky. */
export type StartPreference = 'auto' | 'now' | 'tonight';
export const START_PREFERENCE_KEY = 'noxari-start-view';
export const parseStartPreference = (value: string | null): StartPreference => value === 'now' || value === 'tonight' ? value : 'auto';

export function initialObservation(now: Date, location: ObservingLocation, preference: StartPreference = 'auto') {
  const night = nightContext(now, location);
  const darkest = darkestNightSample(night);
  const sunUp = positionAt(Body.Sun, now, location).altitude >= 0;
  if (!darkest || preference === 'now' || (preference === 'auto' && !sunUp)) {
    return {time: now, mode: 'live' as const, night, warning: null, reason: preference === 'now' ? 'chosen' as const : 'sunDown' as const};
  }
  return {time: darkest.time, mode: 'preview' as const, night,
    warning: night.window.kind === 'polarDay' ? 'polarDay' as const : darkest.sunAltitude > -14 ? 'bright' as const : null,
    reason: preference === 'tonight' ? 'chosen' as const : 'sunUp' as const};
}
