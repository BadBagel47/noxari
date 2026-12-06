import type {usePhoneOrientation, SensorStatus} from './usePhoneOrientation';

const messages: Record<SensorStatus, [string, string]> = {
  off: ['Follow the sky as you turn your phone. Hold it upright, screen facing you. Uses the selected date and time.', 'Följ himlen när du vrider telefonen. Håll den upprätt med skärmen mot dig. Använder valt datum och tid.'],
  requesting: ['Allow motion and orientation access in your browser.', 'Tillåt rörelse- och riktningsåtkomst i webbläsaren.'],
  waiting: ['Waiting for direction. Hold the phone upright and still while north is checked.', 'Väntar på riktning. Håll telefonen upprätt och stilla medan norr kontrolleras.'],
  retrying: ['Retrying phone direction while usable readings are missing. Hold the phone upright.', 'Försöker igen medan användbara riktningsdata saknas. Håll telefonen upprätt.'],
  error: ['Could not request sensor access. Try again, or use manual control.', 'Kunde inte begära sensoråtkomst. Försök igen eller styr manuellt.'],
  align: ['This browser gives no compass direction. Point the back of the phone at known true north and tap Align north.', 'Webbläsaren ger ingen kompassriktning. Rikta telefonens baksida mot känd geografisk nord och tryck Rikta mot norr.'],
  tracking: ['Following the phone’s compass, corrected to true north for the selected place. If the sky does not match what you see, point the back of the phone at known true north and tap Align north. Drag the sky or tap Stop following to steer manually.', 'Följer telefonens kompass, rättad till geografisk nord för vald plats. Om himlen inte stämmer med det du ser: rikta telefonens baksida mot känd geografisk nord och tryck Rikta mot norr. Svep över himlen eller tryck Stoppa synkning för att styra manuellt.'],
  denied: ['Sensor access was denied. You can allow it in browser settings and try again, or use manual control.', 'Sensoråtkomst nekades. Tillåt den i webbläsarens inställningar och försök igen, eller styr manuellt.'],
  unavailable: ['Phone sensors require HTTPS and a browser with orientation support. You can still drag the view.', 'Telefonsensorer kräver HTTPS och en webbläsare med riktningsstöd. Du kan fortfarande dra i vyn.'],
  missing: ['No usable direction received. Hold the phone upright and retry, or drag the view manually.', 'Ingen användbar riktning mottogs. Håll telefonen upprätt och försök igen, eller dra i vyn manuellt.'],
  paused: ['Following is paused. The sensor session keeps its north calibration. Resume when ready, or stop the session.', 'Följningen är pausad. Sensorsessionen behåller nordkalibreringen. Återuppta när du är redo eller avsluta sessionen.'],
};

export function PhoneControls({phone, language, compact = false, onStart}: {phone: ReturnType<typeof usePhoneOrientation>; language: 'en' | 'sv'; compact?: boolean; onStart?: () => void}) {
  const sv = language === 'sv';
  const d = phone.diagnostics;
  const ended = ['off', 'missing', 'denied', 'unavailable', 'error'].includes(phone.status);
  const canCalibrate = ['tracking', 'align', 'paused'].includes(phone.status);
  const number = (value: number) => value.toLocaleString(sv ? 'sv-SE' : 'en-GB', {minimumFractionDigits: 1, maximumFractionDigits: 1});
  const checks = {
    waiting: ['Waiting for readings', 'Väntar på avläsningar'],
    compass: ['Following the compass', 'Följer kompassen'],
    'relative-fallback': ['Compass paused; the motion sensor stands in', 'Kompassen har uppehåll; rörelsesensorn tar över så länge'],
    'relative-only': ['No compass in this browser', 'Ingen kompass i webbläsaren'],
    manual: ['Manually aligned north', 'Manuellt riktad norr'],
  };
  const references = {none: ['Not established', 'Inte fastställd'], compass: ['Compass, true north', 'Kompass, geografisk nord'], manual: ['Manually aligned north', 'Manuellt riktad norr']};
  return <div className={`phone-controls ${compact ? 'compact' : ''}`}>
    <div className="phone-buttons"><button aria-pressed={phone.active} onClick={phone.active ? phone.stop : onStart ?? phone.start}>{phone.active ? (sv ? 'Stoppa synkning' : 'Stop following') : phone.status === 'paused' ? (sv ? 'Återuppta följning' : 'Resume following') : (sv ? 'Följ telefonen' : 'Follow phone')}</button>
      {canCalibrate && <button onClick={phone.alignNorth}>{sv ? 'Rikta mot norr' : 'Align north'}</button>}
      {canCalibrate && d.reference === 'manual' && <button onClick={phone.useCompass} disabled={!d.compassReady}>{sv ? 'Använd kompassen igen' : 'Use the compass again'}</button>}
      {phone.status === 'paused' && <button onClick={phone.stop}>{sv ? 'Avsluta session' : 'End session'}</button>}
      {phone.status === 'tracking' && <span className="sensor-live">{sv ? 'Följer rörelser' : 'Following motion'}</span>}
    </div>
    {(!compact || !['off', 'tracking'].includes(phone.status)) && <p role="status">{messages[phone.status][sv ? 1 : 0]}</p>}
    {phone.needsAlignment && phone.status === 'paused' && <p>{messages.align[sv ? 1 : 0]}</p>}
    {(phone.hasReport || d.source !== 'none' || !ended) && <details className="direction-diagnostics"><summary>{ended ? (sv ? 'Senaste riktningskontroll' : 'Last direction check') : (sv ? 'Riktningskontroll' : 'Direction check')}</summary>
      {ended && <p>{sv ? 'Sensorsessionen är avslutad. Uppgifterna nedan är från den senaste kontrollen.' : 'The sensor session has ended. These values are from its last check.'}</p>}
      <p>{checks[d.check][sv ? 1 : 0]}</p>
      <dl><dt>{sv ? 'Referens' : 'Reference'}</dt><dd>{references[d.reference][sv ? 1 : 0]}</dd>
      <dt>{sv ? 'Källa' : 'Source'}</dt><dd>{d.source === 'none' ? (sv ? 'Inga användbara värden' : 'No usable readings') : d.source === 'compass' ? (sv ? 'Kompass' : 'Compass') : (sv ? 'Rörelsesensor' : 'Motion sensor')}</dd>
      <dt>{sv ? 'Missvisning på platsen' : 'Declination here'}</dt><dd>{number(d.declinationDegrees)}°</dd>
      <dt>{sv ? 'Rörelsesensorn mot kompassen' : 'Motion sensor vs compass'}</dt><dd>{d.differenceDegrees === null ? (sv ? 'Ej jämförbar just nu' : 'Not comparable right now') : `${number(Math.abs(d.differenceDegrees))}°`}</dd></dl>
      <p>{sv ? 'Kompassen visar magnetisk nord; appen lägger till missvisningen på vald plats (WMM2025). Metallföremål och magneter i närheten kan ge fel riktning. Rörelsesensorn används bara när kompassen har uppehåll.' : 'The compass shows magnetic north; the app adds the declination at the selected place (WMM2025). Nearby metal or magnets can give a wrong direction. The motion sensor is used only while the compass pauses.'}</p>
      <button className="panel-action" onClick={phone.downloadReport}>{sv ? 'Ladda ned riktningsrapport' : 'Download direction report'}</button>
      <p>{sv ? 'Rapporten innehåller senaste sensorvärden, ett glest spår över de senaste tio minuterna och sparade förlopp kring byten mellan kompass och rörelsesensor, utan GPS-position. Den skickas bara om du själv väljer att dela filen.' : 'The report contains recent sensor readings, a sparse trace of the last ten minutes and saved readings around hand-overs between compass and motion sensor, without GPS coordinates. It is only shared if you choose to send the file.'}</p>
    </details>}
  </div>;
}
