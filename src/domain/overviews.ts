/**
 * A short overview of each syllabus topic for the lesson preview: one sentence on what it is about and
 * three key points to listen out for. Written as a study aid from general aviation knowledge (EASA
 * ATPL learning objectives, ICAO annexes); not a source for the exam. Check details in your course notes.
 */
export interface TopicOverview {
  summary: string;
  points: string[];
}

export const OVERVIEWS: Record<string, TopicOverview> = {
  // 010 Air Law
  '010-01': {
    summary: 'The treaties and bodies behind civil aviation: the Chicago Convention, ICAO, and the European rule-makers.',
    points: [
      'Chicago Convention 1944 created ICAO; its 19 Annexes hold the standards (SARPs)',
      'Freedoms of the air: 1st overflight, 2nd technical stop, 5th onward traffic between foreign states',
      'Tokyo (offences on board), Warsaw/Montreal (carrier liability), EASA and EUROCONTROL in Europe',
    ],
  },
  '010-02': {
    summary: 'What makes an aircraft legal to fly: its certificate of airworthiness and its nationality and registration marks.',
    points: [
      'The state of registry issues the certificate of airworthiness (Annex 8)',
      'Annex 7: nationality and registration marks, their size and placement',
      'An aircraft can be registered in only one state at a time',
    ],
  },
  '010-04': {
    summary: 'Pilot licences and medicals: Annex 1, EASA Part-FCL for licences and ratings, Part-MED for medical certificates.',
    points: [
      'ATPL(A) privileges, minimum age 21, experience requirements',
      'Validity of ratings and the recency rules (e.g. 3 take-offs and landings in 90 days)',
      'Class 1 medical: validity periods depend on age and type of operation',
    ],
  },
  '010-05': {
    summary: 'The rules every aircraft follows in the air: Annex 2 and SERA, right of way, VFR and IFR rules and interception.',
    points: [
      'Right of way: converging, head-on, overtaking; the aircraft on the right has priority',
      'VMC minima per airspace class and the semicircular cruising levels',
      'Interception signals and how to respond',
    ],
  },
  '010-06': {
    summary: 'How instrument procedures are built (PANS-OPS): departures, approaches, holdings, altimeter settings and transponder use.',
    points: [
      'Approach segments: initial, intermediate, final, missed approach; obstacle clearance',
      'Holding pattern entries (direct, parallel, offset) and speeds',
      'Transition altitude and level; QNH, QFE, standard 1013.25 hPa; squawk 7500/7600/7700',
    ],
  },
  '010-07': {
    summary: 'Air traffic services: the kinds of service, airspace classes and the separation rules of Doc 4444.',
    points: [
      'ATC, flight information and alerting service; airspace classes A to G',
      'Separation minima: vertical (1000 ft, RVSM), longitudinal, radar',
      'Clearances, readbacks and position reports',
    ],
  },
  '010-08': {
    summary: 'The aeronautical information service: how pilots get the AIP, NOTAM and AIRAC changes.',
    points: ['AIP parts: GEN, ENR, AD', 'NOTAM, AIC and the AIRAC cycle of 28 days', 'Pre-flight information bulletins'],
  },
  '010-09': {
    summary: 'Aerodromes under Annex 14: runway and taxiway design, markings, lights and the services at an aerodrome.',
    points: [
      'Runway designators, markings and declared distances (TORA, TODA, ASDA, LDA)',
      'Approach and runway lighting, PAPI and VASIS',
      'Signs, stop bars and the rescue and fire-fighting categories',
    ],
  },
  '010-10': {
    summary: 'Facilitation (Annex 9): the paperwork and formalities for aircraft, crew and passengers crossing borders.',
    points: [
      'Documents for entry and departure: general declaration, passenger and cargo manifests',
      'Crew member certificates',
      'States should keep formalities as simple and quick as possible',
    ],
  },
  '010-11': {
    summary: 'Search and rescue (Annex 12): who coordinates it, its phases and the signals used.',
    points: [
      'Rescue coordination centres and search and rescue regions',
      'Phases: uncertainty (INCERFA), alert (ALERFA), distress (DETRESFA)',
      'Ground-air visual signals and what a non-SAR crew should do',
    ],
  },
  '010-12': {
    summary: 'Aviation security (Annex 17): preventing and responding to acts of unlawful interference.',
    points: [
      'Screening of passengers, baggage and cargo',
      'Hijack: squawk 7500, flight crew compartment door procedures',
      'The operator security programme',
    ],
  },
  '010-13': {
    summary: 'Accident and incident investigation (Annex 13 and EU Regulation 996/2010): definitions, who investigates and why.',
    points: [
      'Accident, serious incident and incident: what makes the difference',
      'The state of occurrence leads the investigation; the aim is prevention, not blame',
      'Reporting duties and protection of flight recorders',
    ],
  },

  // 021 Airframe, Systems, Electrics, Powerplant
  '021-01': {
    summary: 'How an airframe is designed to carry loads safely: loads, stress, fatigue, corrosion and maintenance.',
    points: [
      'Tension, compression, shear, bending and torsion',
      'Safe-life, fail-safe and damage-tolerant design',
      'Fatigue and corrosion, and how maintenance programmes catch them',
    ],
  },
  '021-02': {
    summary: 'The aeroplane structure: materials, how parts are joined, wings, fuselage, doors and windows, and structural limits.',
    points: [
      'Aluminium alloys and composites: strengths and weaknesses',
      'Monocoque and semi-monocoque structures; spars, ribs, stringers',
      'Pressure hull, doors and windows; limits such as zero-fuel mass',
    ],
  },
  '021-03': {
    summary: 'Hydraulic systems: how fluid pressure moves gear, flaps and flight controls.',
    points: [
      "Pascal's law: pressure acts equally in all directions",
      'Pumps (engine-driven, electric, RAT), accumulators, reservoirs',
      'Redundancy, priority valves and fluid types',
    ],
  },
  '021-04': {
    summary: 'Landing gear, steering, brakes, wheels and tyres.',
    points: [
      'Gear types, retraction, locks and emergency extension',
      'Anti-skid and autobrake',
      'Tyre pressure, hydroplaning and brake temperature',
    ],
  },
  '021-05': {
    summary: 'Flight controls: primary and secondary surfaces and how they are moved, up to fly-by-wire.',
    points: [
      'Ailerons, elevator and rudder; spoilers, flaps and slats',
      'Manual, power-assisted and fully powered controls; artificial feel',
      'Fly-by-wire laws and protections',
    ],
  },
  '021-06': {
    summary: 'Bleed air, pressurisation and air conditioning: keeping the cabin breathable and comfortable at altitude.',
    points: [
      'Bleed air sources and the air-cycle machine',
      'Outflow valve, cabin altitude and maximum differential pressure',
      'Safety and negative pressure relief valves',
    ],
  },
  '021-07': {
    summary: 'Anti-icing and de-icing systems for wings, engines, probes and windows.',
    points: [
      'Anti-icing prevents ice, de-icing removes it',
      'Thermal (bleed air, electric), pneumatic boots and fluid systems',
      'Ice detectors and their warnings',
    ],
  },
  '021-08': {
    summary: 'Fuel systems of piston and turbine aeroplanes: tanks, pumps, feeding, crossfeed and jettison.',
    points: [
      'Tank layout, venting and fuel quantity measurement',
      'Boost pumps, crossfeed and fuel heating',
      'Fuel jettison and the fuel types (AVGAS, JET A-1)',
    ],
  },
  '021-09': {
    summary: 'The electrical system: DC and AC power, batteries, generators, distribution and protection.',
    points: [
      "Ohm's law, series and parallel circuits",
      'Batteries (lead-acid, Ni-Cd, lithium) and thermal runaway',
      'AC generation (IDG, CSD), buses, circuit breakers and load shedding',
    ],
  },
  '021-10': {
    summary: 'Piston engines: the four-stroke cycle, fuel, carburettor and injection, cooling, lubrication, ignition and propellers.',
    points: [
      'Intake, compression, power, exhaust; detonation and pre-ignition',
      'Carburettor icing, mixture control and best power vs best economy',
      'Magnetos, oil system, fixed and constant-speed propellers',
    ],
  },
  '021-11': {
    summary: 'Turbine engines: how a jet makes thrust, its parts, starting, monitoring, performance and the APU.',
    points: [
      'Intake, compressor, combustion chamber, turbine, exhaust; bypass ratio',
      'Compressor stall and surge; EGT limits',
      'Thrust falls with high temperature and altitude; starting and relighting',
    ],
  },
  '021-12': {
    summary: 'Detection and protection: smoke and fire detection, fire extinguishing and rain protection.',
    points: [
      'Fire classes and extinguishing agents',
      'Engine and APU fire detection loops and fire bottles',
      'Cargo smoke detection; wipers and rain repellent',
    ],
  },
  '021-13': {
    summary: 'Oxygen systems for crew and passengers in case of decompression.',
    points: [
      'Crew masks with diluter demand; passenger chemical generators',
      'Gaseous oxygen: fire risk with oil and grease',
      'Required oxygen quantities depend on cabin altitude',
    ],
  },

  // 022 Instrumentation
  '022-01': {
    summary: 'Engine and system sensors: pressure, temperature, fuel quantity and flow, RPM, thrust, torque and vibration.',
    points: [
      'Bourdon tube, capsules and pressure transmitters',
      'Thermocouples (EGT) and resistance thermometers',
      'Capacitive fuel gauging; N1/EPR as thrust indication',
    ],
  },
  '022-02': {
    summary: 'Air data instruments from the pitot-static system: altimeter, airspeed, Mach and vertical speed.',
    points: [
      'Pitot and static pressure; what a blocked pitot or static port does',
      'IAS, CAS, EAS and TAS; Mach number and temperature',
      'Altimeter errors and the air-data computer',
    ],
  },
  '022-03': {
    summary: "The Earth's magnetism and the compass: direct-reading compass, deviation and the flux valve.",
    points: [
      'Variation and deviation; magnetic dip',
      'Turning and acceleration errors of the direct-reading compass',
      'The flux valve senses the field for a remote-reading compass',
    ],
  },
  '022-04': {
    summary: 'Gyroscopic instruments: turn indicator, attitude indicator, directional gyro and AHRS.',
    points: [
      'Rigidity and precession',
      'Apparent drift (Earth rate) and transport wander',
      'Erection systems and AHRS with solid-state sensors',
    ],
  },
  '022-05': {
    summary: 'Inertial navigation: working out position from accelerations and rotation, without outside signals.',
    points: [
      'Accelerometers and gyros (ring laser), double integration',
      'Alignment on the ground: present position must be entered',
      'Errors grow with time; updating from GNSS or radio aids',
    ],
  },
  '022-06': {
    summary: 'Automatic flight control: autopilot, flight director, mode annunciation and autoland.',
    points: [
      'Inner loop (stability) and outer loop (guidance) of an autopilot',
      'Lateral and vertical modes shown on the FMA',
      'Fail-passive and fail-operational autoland',
    ],
  },
  '022-08': {
    summary: 'Trim systems, the yaw damper and flight-envelope protection.',
    points: [
      'Pitch trim, Mach trim and auto-trim',
      'The yaw damper damps Dutch roll',
      'Protections against stall, overspeed and excessive bank or g',
    ],
  },
  '022-09': {
    summary: 'Autothrust: the system that sets thrust to hold a speed or a thrust target.',
    points: ['Speed and thrust modes', 'Arming and engaging; disconnecting', 'Working together with the autopilot modes'],
  },
  '022-10': {
    summary: 'Communication systems: voice radio, data link (CPDLC, ACARS) and FANS.',
    points: ['VHF, HF and SATCOM', 'CPDLC messages instead of voice', 'FANS: CNS/ATM over oceanic areas'],
  },
  '022-11': {
    summary: 'The flight management system: navigation and performance databases, the CDU, and its use and limits.',
    points: [
      'Navigation database updated every 28 days (AIRAC)',
      'Lateral and vertical navigation and performance predictions',
      'Entering the route and checking it on the CDU/MCDU',
    ],
  },
  '022-12': {
    summary: 'Warning and alerting systems: stall, overspeed, take-off configuration, altitude alert, radio altimeter, GPWS and TCAS.',
    points: [
      'Warning, caution and advisory levels',
      'GPWS modes and EGPWS terrain look-ahead',
      'TCAS: traffic advisories (TA) and resolution advisories (RA); always follow an RA',
    ],
  },
  '022-13': {
    summary: 'Integrated displays: EFIS, engine and system displays, the EFB and head-up, synthetic and enhanced vision.',
    points: ['PFD and ND content and modes', 'EICAS/ECAM engine and system pages', 'HUD, SVS and EVS'],
  },
  '022-14': {
    summary: 'Flight recorders and maintenance monitoring: CVR, FDR and the systems that log faults.',
    points: [
      'What the CVR and FDR record and for how long',
      'Underwater locator beacon',
      'Central maintenance computers and condition monitoring',
    ],
  },
  '022-15': {
    summary: 'Basics of digital circuits and computers in aircraft.',
    points: ['Binary numbers and logic gates', 'Inputs, processing, memory, outputs', 'Data buses between avionics'],
  },

  // 031 Mass and Balance
  '031-01': {
    summary: 'Why mass and centre of gravity are limited: structure, performance and controllability.',
    points: [
      'Exceeding mass limits costs performance and structural margin',
      'CG forward: more stability, higher stall speed, heavier controls',
      'CG aft: less stability, lighter controls, risk of losing control',
    ],
  },
  '031-02': {
    summary: 'Loading terms and limits: the masses from empty to take-off and landing.',
    points: [
      'Basic empty mass, dry operating mass, zero-fuel mass, take-off mass, landing mass',
      'Traffic load and the maximum structural limits (MZFM, MTOM, MLM)',
      'Standard masses for passengers and baggage',
    ],
  },
  '031-04': {
    summary: 'Where the mass and balance figures come from: weighing the aircraft and its documents.',
    points: ['Weighing to find empty mass and CG', 'Basic empty mass and its moment in the documents', 'Updating after modifications'],
  },
  '031-05': {
    summary: 'Working out the CG: by calculation, with the load and trim sheet, and moving it by shifting load.',
    points: [
      'Moment = mass × arm; CG = total moment / total mass',
      'CG as % of MAC; index units in the load sheet',
      'Shifting or adding mass to move the CG',
    ],
  },
  '031-06': {
    summary: 'Cargo: types of load, floor and running-load limits and how to secure it.',
    points: ['Floor area load and running load limits', 'Restraining cargo against movement', 'Containers, pallets and dangerous goods'],
  },

  // 032 Performance
  '032-01': {
    summary: 'The basics of aeroplane performance: the rules, level flight, range and endurance, climb and descent.',
    points: [
      'Performance classes A, B and C',
      'Best range and best endurance speeds',
      'Climb angle vs climb rate (Vx and Vy); effect of mass, altitude, temperature and wind',
    ],
  },
  '032-02': {
    summary: 'Class B (small single- and multi-engine aeroplanes): the rules for take-off, landing, climb and cruise.',
    points: [
      'Required take-off and landing distances and their factors',
      'Effect of slope, surface, wind and density altitude',
      'Climb requirements',
    ],
  },
  '032-03': {
    summary: 'Using Class B performance charts to find take-off, climb, cruise and landing figures.',
    points: ['Reading the graphs in the right order', 'Corrections for wind, slope and surface', 'Applying the regulatory factors'],
  },
  '032-04': {
    summary: 'Class A (large aeroplanes) performance theory: take-off with an engine failure, climb segments, en-route, landing.',
    points: [
      'V1, VR, V2; balanced field; accelerate-stop and accelerate-go distances',
      'Take-off climb segments and obstacle clearance',
      'Drift-down after engine failure en route; landing distance factors',
    ],
  },
  '032-05': {
    summary: 'Using Class A data: take-off charts, drift-down and landing.',
    points: [
      'Field-limited and climb-limited take-off mass',
      'Drift-down profiles over high terrain',
      'Landing distance on dry and wet runways',
    ],
  },

  // 033 Flight Planning and Monitoring
  '033-01': {
    summary: 'Planning a VFR flight: the navigation log with headings, times and fuel.',
    points: [
      'Track, wind correction, heading and groundspeed',
      'Choosing check points',
      'Minimum safe altitudes and airspace on the route',
    ],
  },
  '033-02': {
    summary: 'Planning an IFR flight: airways, en-route charts, minimum altitudes and the navigation plan.',
    points: ['Reading en-route charts (airways, MEA, MORA, MOCA)', 'SIDs and STARs', 'Building the navigation plan from them'],
  },
  '033-03': {
    summary: 'Fuel planning: what fuel a flight must carry and why.',
    points: [
      'Taxi, trip, contingency, alternate, final reserve and extra fuel',
      'Final reserve: 30 minutes holding for turbine aeroplanes',
      'Special procedures such as reduced contingency and isolated aerodromes',
    ],
  },
  '033-04': {
    summary: 'Before the flight: NOTAM and weather briefing, point of equal time and point of safe return.',
    points: [
      'Reading NOTAMs and weather reports for the route',
      'PET: the point where going on and turning back take the same time',
      'PSR: the furthest point from which you can still return with the fuel on board',
    ],
  },
  '033-05': {
    summary: 'The ICAO flight plan: filling it in, and repetitive flight plans.',
    points: [
      'The fields of the ICAO flight plan form (FPL)',
      'Equipment and other information codes',
      'Filing times and changes; repetitive plans',
    ],
  },
  '033-06': {
    summary: 'Watching the flight against the plan and re-planning in the air.',
    points: ['Checking fuel and time at waypoints', 'Fuel monitoring and actions when fuel runs low', 'Diverting and re-planning en route'],
  },

  // 040 Human Performance
  '040-01': {
    summary: 'Human factors: why most accidents involve people, and how safety culture and models help prevent them.',
    points: ['The SHELL model', 'Reason: latent conditions and active failures (Swiss cheese)', 'Just culture and safety management'],
  },
  '040-02': {
    summary: 'The body in flight: oxygen, pressure changes, the senses and health and hygiene.',
    points: [
      'Hypoxia, time of useful consciousness, hyperventilation',
      'Trapped gases, barotrauma and decompression sickness; scuba diving before flight',
      'Spatial disorientation and visual illusions; fatigue, alcohol and medication',
    ],
  },
  '040-03': {
    summary: 'The mind in the cockpit: information processing, errors, decisions, stress, workload and automation.',
    points: [
      'Attention, memory and situational awareness',
      'Error types (slips, lapses, mistakes) and threat and error management',
      'Decision models, stress and workload, automation complacency',
    ],
  },

  // 050 Meteorology
  '050-01': {
    summary: 'The atmosphere: its layers, temperature, pressure and density, the ISA, and how altimeters use it.',
    points: [
      'ISA: 15 °C and 1013.25 hPa at sea level, about 2 °C per 1000 ft up to the tropopause at 11 km',
      'Pressure falls about 1 hPa per 27–30 ft near the ground',
      'QNH, QFE, QNE; flying from high to low pressure or warm to cold: the altimeter over-reads',
    ],
  },
  '050-02': {
    summary: 'Wind: why air moves, the general circulation, local winds, mountain waves, turbulence and jet streams.',
    points: [
      'Pressure gradient and Coriolis force give the geostrophic wind; friction near the ground',
      'Buys Ballot: back to the wind in the northern hemisphere, low pressure is on the left',
      'Sea and land breezes, föhn, mountain waves and jet streams',
    ],
  },
  '050-03': {
    summary: 'Thermodynamics: moisture in the air, changes of state and adiabatic cooling and warming.',
    points: [
      'Relative humidity, dew point and mixing ratio',
      'Dry adiabatic lapse rate about 3 °C/1000 ft, saturated about 1.8 °C/1000 ft',
      'Stability depends on how the real lapse rate compares with these',
    ],
  },
  '050-04': {
    summary: 'Clouds and fog: how they form, the cloud types, and fog, mist and haze.',
    points: [
      'Cloud families: low, medium, high and convective; cloud from lifting',
      'Radiation, advection and frontal fog',
      'Visibility limits for mist and fog',
    ],
  },
  '050-05': {
    summary: 'Precipitation: how drops and ice grow and the kinds of precipitation they bring.',
    points: [
      'Ice crystal (Bergeron) and coalescence processes',
      'Rain, drizzle, snow, hail and freezing rain',
      'Which clouds give which precipitation',
    ],
  },
  '050-06': {
    summary: 'Air masses and fronts: where air masses come from and the weather at warm, cold and occluded fronts.',
    points: [
      'Air mass types by source: maritime/continental, polar/tropical',
      'Warm front: wide band of layered cloud and continuous rain',
      'Cold front: narrow band, showers and thunderstorms; occlusions',
    ],
  },
  '050-07': {
    summary: 'Pressure systems: highs and lows, the weather they bring, and tropical revolving storms.',
    points: [
      'Anticyclones: sinking air, inversions, usually fair weather or fog',
      'Thermal and orographic lows, troughs and cols',
      'Tropical revolving storms: where and when they form',
    ],
  },
  '050-08': {
    summary: 'Climatology: climate zones, tropical weather and typical weather in the mid-latitudes.',
    points: [
      'The general circulation and the climatic zones',
      'The intertropical convergence zone (ITCZ) and monsoons',
      'Typical seasonal weather and local winds',
    ],
  },
  '050-09': {
    summary: 'Flight hazards: icing, turbulence, wind shear, thunderstorms, inversions, mountain effects and poor visibility.',
    points: [
      'Icing types (clear, rime, mixed) and freezing rain; worst between 0 and −15 °C',
      'Thunderstorm stages, microbursts and wind shear on approach',
      'Clear air turbulence, mountain waves and reduced visibility',
    ],
  },
  '050-10': {
    summary: 'Weather information: observations, charts, METAR and TAF, and the services that provide them.',
    points: [
      'Decoding METAR, TAF, SIGMET and AIRMET',
      'Significant weather and wind/temperature charts',
      'Volcanic ash and tropical cyclone advisories',
    ],
  },

  // 061 General Navigation
  '061-01': {
    summary: 'The basics: the shape of the Earth, latitude and longitude, direction, distance, speed and the wind triangle.',
    points: [
      'One nautical mile = one minute of latitude; departure = change of longitude × cos latitude',
      'True, magnetic and compass direction',
      'Triangle of velocities, dead reckoning and the 1-in-60 rule',
    ],
  },
  '061-02': {
    summary: 'VFR navigation: map reading and the techniques for finding your way visually.',
    points: ['Choosing and using ground features', 'Track error and closing angle', 'What to do when unsure of position'],
  },
  '061-03': {
    summary: 'Great circles and rhumb lines: the shortest route versus a constant track.',
    points: [
      'A great circle is the shortest distance; its track changes along the way',
      'A rhumb line crosses all meridians at the same angle',
      'Conversion angle = ½ × change of longitude × sin mean latitude',
    ],
  },
  '061-04': {
    summary: 'Charts: what a navigation chart must do, the projections and how to use them.',
    points: [
      'Mercator: rhumb lines straight, scale grows with latitude',
      'Lambert conformal: nearly constant scale, great circles nearly straight',
      'Polar stereographic and chart scale',
    ],
  },
  '061-05': {
    summary: 'Time: local mean time, UTC, standard time and sunrise and sunset.',
    points: [
      '15° of longitude = 1 hour; 1° = 4 minutes',
      'Converting between LMT, UTC and standard time; the date line',
      'Sunrise, sunset and twilight',
    ],
  },

  // 062 Radio Navigation
  '062-01': {
    summary: 'How radio waves travel: frequencies, antennas and propagation.',
    points: [
      'Frequency bands (LF, MF, HF, VHF, UHF) and wavelength',
      'Ground wave, sky wave and line-of-sight',
      'Polarisation and antennas',
    ],
  },
  '062-02': {
    summary: 'Radio aids: direction finding, NDB/ADF, VOR, DME and ILS.',
    points: [
      'NDB/ADF errors (night, coastal, thunderstorm)',
      'VOR radials and DME slant range',
      'ILS localiser and glide path, markers and coverage',
    ],
  },
  '062-03': {
    summary: 'Radar: how pulse radar works, ground and airborne weather radar, SSR and transponders.',
    points: ['Range from the time between pulse and echo', 'Weather radar: tilt, gain and what returns mean', 'SSR modes A, C and S'],
  },
  '062-06': {
    summary: 'Satellite navigation (GNSS) and the systems that improve it.',
    points: [
      'GPS, Galileo, GLONASS: at least 4 satellites for a 3D position',
      'Error sources and RAIM integrity monitoring',
      'SBAS (EGNOS) and GBAS',
    ],
  },
  '062-07': {
    summary: 'Performance-based navigation: RNAV and RNP specifications and how they are flown.',
    points: [
      'RNAV vs RNP: RNP adds on-board monitoring and alerting',
      'Navigation specifications (e.g. RNAV 5, RNP 1, RNP APCH)',
      'Approach minima: LNAV, LNAV/VNAV, LPV',
    ],
  },

  // 070 Operational Procedures
  '070-01': {
    summary: 'The general rules for commercial air operations: Annex 6, EU air operations rules and long-range flights.',
    points: [
      'Operator responsibilities and the air operator certificate',
      'Flight crew duties, minimum equipment list and documents on board',
      'Long-range operations: ETOPS/EDTO and MNPS/NAT HLA',
    ],
  },
  '070-02': {
    summary: 'Special procedures and hazards: icing, birds, noise, fire and smoke, decompression, wind shear, wake turbulence and more.',
    points: [
      'De-icing and anti-icing fluids and holdover times',
      'Wake turbulence categories and separation',
      'Decompression, ditching, dangerous goods and contaminated runways',
    ],
  },
  '070-04': {
    summary: 'Specialised operations and their particular requirements.',
    points: ['What counts as a specialised operation', 'Risk assessment', 'Operator responsibilities'],
  },

  // 081 Principles of Flight
  '081-01': {
    summary: 'Subsonic aerodynamics: how a wing makes lift and drag, and how flaps and slats change them.',
    points: [
      'Lift = ½ ρ V² S CL; angle of attack and the lift curve',
      'Induced and parasite drag; minimum drag speed',
      'Ground effect and high-lift devices',
    ],
  },
  '081-02': {
    summary: 'High-speed aerodynamics: Mach number, shock waves and the critical Mach number.',
    points: [
      'Critical Mach number: local flow first reaches Mach 1',
      'Shock waves and shock stall',
      'Sweepback and supercritical sections raise Mcrit',
    ],
  },
  '081-03': {
    summary: 'The stall and buffet: why wings stall, the buffet boundaries, Mach tuck and upset recovery.',
    points: [
      'A wing stalls at the critical angle of attack, at any speed',
      'Stall speed rises with load factor: Vs × √n',
      'Low- and high-speed buffet (coffin corner); recognising and recovering',
    ],
  },
  '081-04': {
    summary: 'Stability: how the aeroplane returns to balance, in pitch, yaw and roll.',
    points: ['Static and dynamic stability', 'Neutral point and static margin; CG position', 'Dutch roll and spiral stability'],
  },
  '081-05': {
    summary: 'Control: how the controls work in pitch, roll and yaw, and how forces are reduced and trimmed.',
    points: ['Adverse yaw and how it is reduced', 'Tabs, balance and trimming', 'Spoilers for roll; fly-by-wire control'],
  },
  '081-06': {
    summary: 'Limitations: operating speeds and the manoeuvring and gust envelopes.',
    points: [
      'VA, VMO/MMO, VFE, VLO/VLE',
      'Load factor limits: +2.5 g / −1 g for large aeroplanes, flaps up',
      'Gust envelope and turbulence penetration speed',
    ],
  },
  '081-07': {
    summary: 'Propellers: turning torque into thrust, engine failure and the side effects.',
    points: [
      'Blade angle and angle of attack; fixed and variable pitch',
      'Windmilling and feathering after an engine failure',
      'Torque, slipstream, gyroscopic and asymmetric blade effects',
    ],
  },
  '081-08': {
    summary: 'Flight mechanics: the forces in climb, descent and turns, asymmetric thrust and the drag polar.',
    points: [
      'Forces in steady flight and turns; load factor n = 1/cos bank',
      'Engine failure: asymmetric thrust, VMC',
      'Points on the polar curve: best L/D and minimum power',
    ],
  },

  // 090 Communications
  '090-01': {
    summary: 'Radiotelephony terms and definitions.',
    points: ['Standard words and phrases', 'Callsigns and their abbreviations', 'Categories of messages and their priority'],
  },
  '090-02': {
    summary: 'General operating procedures: how to transmit, read back and use standard phraseology.',
    points: [
      'Transmitting letters and numbers; time and altitude formats',
      'Readback of clearances, levels, headings, speeds, runway and SSR codes',
      'Establishing and ending communication',
    ],
  },
  '090-03': {
    summary: 'Weather information on the radio: ATIS and aerodrome weather reports.',
    points: ['ATIS content and information letters', 'VOLMET', 'Runway state and visual range'],
  },
  '090-04': {
    summary: 'Communication failure: what to do when the radio stops working.',
    points: ['Squawk 7600', 'Transmit blind and listen on other frequencies', 'The VMC and IMC radio failure procedures'],
  },
  '090-05': {
    summary: 'Distress and urgency: MAYDAY and PAN PAN messages and procedures.',
    points: [
      'MAYDAY for distress, PAN PAN for urgency',
      'Content and order of a distress message; 121.5 MHz',
      'Imposing silence and cancelling distress',
    ],
  },
  '090-06': {
    summary: 'VHF propagation and frequencies: why VHF range depends on height.',
    points: ['Line-of-sight range ≈ 1.23 × √height in ft (NM)', 'Channel spacing 25 and 8.33 kHz', 'Interference and dead spots'],
  },
  '090-07': {
    summary: 'Other communications: weather observations and Morse code identification.',
    points: ['Morse identification of navigation aids', 'Reporting weather observations', 'Other services'],
  },
};
