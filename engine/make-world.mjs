// Writes engine/world.js: the country borders (Natural Earth, public domain) and the map code (d3, ISC licence) in one file that works offline.
// Only needed when one of those packages is updated: node engine/make-world.mjs
import fs from 'fs';
const R = f => fs.readFileSync(new URL('../node_modules/' + f, import.meta.url), 'utf8').trim(),
  t = JSON.parse(R('world-atlas/countries-50m.json'));
delete t.objects.land;
for (const g of t.objects.countries.geometries) g.properties = { name: g.properties.name };
fs.writeFileSync(
  new URL('world.js', import.meta.url),
  `// Made by engine/make-world.mjs. Borders: Natural Earth (public domain) from world-atlas. Code: d3-array, d3-geo, topojson-client, Copyright Mike Bostock, ISC licence.\n${R('d3-array/dist/d3-array.min.js')}\n${R('d3-geo/dist/d3-geo.min.js')}\n${R('topojson-client/dist/topojson-client.min.js')}\nwindow.WORLD=${JSON.stringify(t)};\n`,
);
