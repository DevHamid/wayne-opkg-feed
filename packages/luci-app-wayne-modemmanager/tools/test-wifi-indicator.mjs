// #### Explanation: the rail glyph is a lamp, not a meter. Wi-Fi ON must draw a
// full glyph even when nothing measured a signal (AP mode has no station RSSI);
// only "off" and "airplane" leave the track empty.
import { wifiIndicatorLevel } from '../frontend-web/src/lib/wifiMetrics.js';

let fail = 0;
const eq = (label, got, want) => {
  if (got !== want) { console.log(`FAIL ${label}: got ${got}, want ${want}`); fail += 1; }
  else console.log(`ok   ${label} = ${got}`);
};

eq('off', wifiIndicatorLevel(false, false, null), 0);
eq('airplane with link', wifiIndicatorLevel(true, true, 3), 0);
eq('on, no measurement (AP, no clients)', wifiIndicatorLevel(true, false, null), 3);
eq('on, strength undefined', wifiIndicatorLevel(true, false, undefined), 3);
eq('on, strength 0 (reserved for off)', wifiIndicatorLevel(true, false, 0), 3);
eq('on, weak link', wifiIndicatorLevel(true, false, 1), 1);
eq('on, medium link', wifiIndicatorLevel(true, false, 2), 2);
eq('on, strong link', wifiIndicatorLevel(true, false, 3), 3);
eq('on, out-of-range reading clamps', wifiIndicatorLevel(true, false, 7), 3);

console.log(fail ? `RESULT fail (${fail})` : 'RESULT ok');
process.exit(fail ? 1 : 0);
