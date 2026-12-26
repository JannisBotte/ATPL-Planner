# Pictures of the Earth

Loaded only when the map or the globe is opened. Public domain unless said otherwise:

- `day.webp`: the whole world. Colours of NASA's Blue Marble, relief, rivers and land cover of Natural Earth II, coasts
  and lakes of Natural Earth 1:10m, towns a little lighter.
- `tiles/`: the same picture at 16384 x 8192, cut into 16 x 8 pieces of 1024 pixels, numbered row by row from the north
  west. Pieces of open sea are left out. The globe loads the ones in view once you come closer.
- `near/`: satellite pictures for closer views, 1024 pixels each: `a/` a 64 x 32 grid of the world (about 600 m a pixel;
  Europe and around the airports), `b/` the surroundings of each airport (0.65 degrees, about 70 m), `c/` the airport
  itself (11 to 17 m). From the ESA WorldCover Sentinel-2 composite of 2021, **CC-BY 4.0**: © ESA WorldCover project 2021 /
  Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. Changed: colours matched to
  `day.webp`, sharpened, open sea filled in. The credit line at the end of the globe's side panel has to stay.
- `fields.ts`: runways of the airports and where their pictures lie. Runways from OurAirports, as of October 2022 (in the
  PyPI package `ourairports`).
- `models/`: the shapes of twelve aircraft, changed copies of FlightGear's models, **GPL version 2**; see the README there.
- `aircraft.ts`, `models.ts`, `shapes.ts`, `liveries.ts`: the aircraft, painted in code. Those without a file, and all while there is no
  network, are built from their measures. The liveries are redrawn
  after press photos of Lufthansa Group (A320neo, A321neo, A340-600, A350-900, A350-1000 in the 2026 anniversary livery, Ju 52 D-AQUI, Lockheed Super Star of 1957, 747-8, 777F of Lufthansa Cargo, 787-9, A380 in
  the 2026 anniversary livery, A330 of Discover Airlines); that of the ATR 72 is Lufthansa Regional's of 2004 to 2018, from memory. No image of an airline is included; names
  and signs are trademarks of Deutsche Lufthansa AG and Discover Airlines, which have nothing to do with this app. Measures and
  masses in `src/engine/fleet.ts` are from the makers' data sheets.
- `lights.webp`: the city lights NASA saw, gathered in the towns of Natural Earth.
- `flat.webp`, `europe.webp`: the same picture on the Miller projection of `src/engine/flightMap.ts` for the map.
- `names.ts`: countries and seas with a place for their name, from Natural Earth.
- `cities.ts`: cities and towns, from Natural Earth.

NASA's pictures were taken in the copies that come with the npm package `three-globe` (MIT), the rest from
naturalearthdata.com.

`clouds.webp` was computed for this app from noise (bands by latitude, a few turned lows). It has no outside source and does not show real weather.
