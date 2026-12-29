// The time zone of the person: the one their browser had last. In Docker the studio itself runs in UTC.
import * as C from './config.mjs';
import { here, isZone } from './dates.mjs';
const FILE = C.DATA + '/zones.json';
let known = null;
export function saw(zone) {
  if (!isZone(zone) || zone.length > 60) return;
  known ??= C.readJson(FILE, {});
  const u = C.user() || '';
  if (known[u] === zone) return;
  known[u] = zone;
  C.saveJson(FILE, known);
}
export const home = () => {
  const z = C.readJson(FILE, {})[C.user() || ''];
  return isZone(z) ? z : here();
};
