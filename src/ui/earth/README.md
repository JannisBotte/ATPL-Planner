# Pictures of the Earth

All public domain, loaded only when the map or the globe is opened:

- `day.webp`: the whole world. Colours of NASA's Blue Marble, relief, rivers and land cover of Natural Earth II, coasts
  and lakes of Natural Earth 1:10m, towns a little lighter.
- `tiles/`: the same picture at 16384 x 8192, cut into 16 x 8 pieces of 1024 pixels, numbered row by row from the north
  west. Pieces of open sea are left out. The globe loads the ones in view once you come closer.
- `lights.webp`: the city lights NASA saw, gathered in the towns of Natural Earth.
- `flat.webp`, `europe.webp`: the same picture on the Miller projection of `src/engine/flightMap.ts` for the map.
- `names.ts`: countries and seas with a place for their name, from Natural Earth.
- `cities.ts`: larger cities that have no airport on the globe, from Natural Earth.

NASA's pictures were taken in the copies that come with the npm package `three-globe` (MIT), the rest from
naturalearthdata.com.

`clouds.webp` was computed for this app from noise (bands by latitude, a few turned lows). It has no outside source and does not show real weather.
