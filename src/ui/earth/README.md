# Pictures of the Earth

Loaded only when the globe is opened. Public domain unless said otherwise:

- `day.webp`: the whole world. The land is a satellite picture (ESA WorldCover, see `near/`), its brightness led by NASA's
  Blue Marble, with light and shade worked out from heights; the sea is coloured by its depth. Ice too bright to be measured is painted white,
  coasts out at sea are Natural Earth's 1:10m. Heights and depths: Terrain Tiles on AWS (Mapzen, format terrarium), from SRTM and
  GMTED2010 (U.S. Geological Survey), ETOPO1 (U.S. National Oceanic and Atmospheric Administration), EU-DEM (produced using Copernicus data and
  information funded by the European Union), ArcticDEM (created from DigitalGlobe, Inc., imagery and funded under National Science Foundation
  awards 1043681, 1559691 and 1542736), and the national models of Australia (© Commonwealth of Australia, Geoscience Australia, 2017),
  Austria (© offene Daten Österreichs, Digitales Geländemodell), Canada (contains information licensed under the Open Government
  Licence - Canada), Mexico (INEGI, Continental relief, 2016), New Zealand (Copyright 2011 Crown copyright (c) Land Information New Zealand and
  the New Zealand Government), Norway (© Kartverket) and the United Kingdom (© Environment Agency copyright and/or database right 2015).
- `tiles/`: the same picture at 16384 x 8192, cut into 16 x 8 pieces of 1024 pixels, numbered row by row from the north
  west. The globe loads the ones in view once you come closer.
- `near/`: satellite pictures for closer views, 1024 pixels each: `m/` a 32 x 16 grid of the picture above at
  32768 x 16384 (1.2 km a pixel, wherever there is land), `a/` a 64 x 32 grid of the world (about 600 m a pixel;
  nearly all land north of 34° S up to 56° N in the Americas and Asia, Europe, and around the airports elsewhere), `b/` the surroundings of each airport (0.65 degrees, about 70 m), `c/` the airport
  itself (11 to 17 m). From the ESA WorldCover Sentinel-2 composite of 2021, **CC-BY 4.0**: © ESA WorldCover project 2021 /
  Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. Changed: colours matched to
  `day.webp`, sharpened, open sea filled in, snow and salt too bright to be measured painted white. The credit line at the end of the globe's side panel has to stay.
- `fields.ts`: runways of the airports and where their pictures lie. Runways from OurAirports, as of October 2022 (in the
  PyPI package `ourairports`).
- `models/`: the shapes of thirteen aircraft, changed copies of FlightGear's models, **GPL version 2**; see the README there.
- `aircraft.ts`, `models.ts`, `shapes.ts`, `liveries.ts`: the aircraft, painted in code. Those without a file, and all while there is no
  network, are built from their measures. The liveries are redrawn
  after press photos of Lufthansa Group (A320neo, A321neo, A340-600, A350-900, A350-1000 in the 2026 anniversary livery, Ju 52 D-AQUI, Lockheed Super Star of 1957, 747-8, 777F of Lufthansa Cargo, 787-9, A380 in
  the 2026 anniversary livery, A330 of Discover Airlines); that of the SR20 is made up, the 747-400 wears that of the 747-8, that of the ATR 72 is Lufthansa Regional's of 2004 to 2018, from memory. No image of an airline is included; names
  and signs are trademarks of Deutsche Lufthansa AG and Discover Airlines, which have nothing to do with this app. Measures and
  masses in `src/engine/fleet.ts` are from the makers' data sheets.
- `lights.webp`: the city lights NASA saw, gathered in the towns of Natural Earth.
- `names.ts`: countries and seas with a place for their name, from Natural Earth.
- `cities.ts`: cities and towns, from Natural Earth.

NASA's pictures were taken in the copies that come with the npm package `three-globe` (MIT), the rest from
naturalearthdata.com.
