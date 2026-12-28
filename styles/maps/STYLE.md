# Maps and charts
A world map on which the camera travels, and charts that draw themselves. For history, geography, economy, trade, travel.
Example: `example/SCRIPT.md` and `example/scenes.js` in this folder. All parts of the studio style work too.
- **Script:** follow a journey or a change through time. Say where and when before why. Every number and date needs a source; keep the sources in notes/ and show the main one in the picture (`source:`).
- `const m=P.map(c,{view:'world',moves:[[view,time,seconds]]})`. A view is 'world', a country, a list of countries, or [longitude, latitude, width in degrees]. Then
  `m.pin(place,text,time,{left})`, `m.label`, `m.route([places],time,seconds,{icon:'plane'|'dot'|'none',dashed})`, `m.color(countries,color,time,{until})`, `m.values({country:number},{t,label,unit,source})`.
- A place in `pin`, `label` and `route` is a country name (its middle) or `[longitude, latitude]`: cities, mountains and rivers are given by coordinates. For a river or a road, give `route` several points along it and `straight:true`; without that, the line between two points is the shortest way around the globe.
- Country names are the English ones of Natural Earth; a wrong name stops with similar ones.
- Charts: `P.lines(c,{title,series:[{name,points:[[x,y]]}],source})` for change over time, `P.bars` to compare amounts, `P.counter` for one number. Axes of bars start at zero. Never two different scales in one chart.
- One camera move at a time, 1.5 to 2.5 seconds, and it ends before the next name appears. Use one map for a whole scene. Two colors at most, plus the plain land.
- Borders show who controls an area today according to Natural Earth. For history say so, because old borders were different; for disputed areas choose a view without them, or mention the dispute.
