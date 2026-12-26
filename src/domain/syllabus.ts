/**
 * EASA ATPL(A) theoretical knowledge syllabus (2020 revision), aeroplane subjects only.
 * Topic and subtopic numbers follow the EASA learning-objective numbering, which ATPLQ uses too.
 *
 * `weight` is an approximate share of the subject's exam questions, used only to break ties
 * and to split a subject's question bank across topics until real counts are known.
 * `defaultBank` is a rough size of a filtered ATPLQ bank; the extension or the Settings page
 * replaces it with real numbers.
 */
import type { SubjectCode } from './types';

export interface SubtopicDef {
  id: string; // e.g. '050-09-01'
  code: string; // '01'
  title: string;
}

export interface TopicDef {
  id: string; // e.g. '050-09'
  code: string; // '09'
  title: string;
  weight: number;
  subtopics: SubtopicDef[];
}

export interface SubjectDef {
  code: SubjectCode;
  short: string;
  name: string;
  examQuestions: number;
  examMinutes: number;
  defaultBank: number;
  topics: TopicDef[];
}

type RawTopic = [code: string, title: string, weight: number, subtopics: string[]];

function build(
  code: SubjectCode,
  short: string,
  name: string,
  examQuestions: number,
  examMinutes: number,
  defaultBank: number,
  raw: RawTopic[],
): SubjectDef {
  return {
    code,
    short,
    name,
    examQuestions,
    examMinutes,
    defaultBank,
    topics: raw.map(([tc, title, weight, subs]) => ({
      id: `${code}-${tc}`,
      code: tc,
      title,
      weight,
      subtopics: subs.map((s, i) => {
        const [sc, st] = s.includes('|') ? (s.split('|') as [string, string]) : [String(i + 1).padStart(2, '0'), s];
        return { id: `${code}-${tc}-${sc}`, code: sc, title: st };
      }),
    })),
  };
}

export const SUBJECTS: SubjectDef[] = [
  build('010', 'LAW', 'Air Law', 44, 60, 1600, [
    [
      '01',
      'International law: conventions and organisations',
      2,
      ['Chicago Convention', 'Other conventions and agreements', 'World organisations', 'European organisations'],
    ],
    [
      '02',
      'Airworthiness of aircraft',
      1,
      ['02|Certificate of airworthiness', '03|Annex 7: nationality and registration', '04|Nationality and registration marks'],
    ],
    ['04', 'Personnel licensing', 1, ['Annex 1', 'Part-FCL', 'Part-MED']],
    [
      '05',
      'Rules of the air',
      9,
      [
        'Annex 2 and SERA overview',
        'Rules of the air',
        'General rules',
        'Visual flight rules',
        'Instrument flight rules',
        'Interception of civil aircraft',
      ],
    ],
    [
      '06',
      'Aircraft operations (PANS-OPS)',
      10,
      [
        '02|Definitions and abbreviations',
        '03|Departure procedures',
        '04|Approach procedures',
        '05|Holding procedures',
        '06|Altimeter-setting procedures',
        '07|Parallel runway operations',
        '08|SSR transponder procedures',
        '09|Air operations regulation',
      ],
    ],
    ['07', 'Air traffic services and management', 6, ['Annex 11: air traffic services', 'Doc 4444: air traffic management']],
    [
      '08',
      'Aeronautical information service',
      1,
      ['Introduction', 'Definitions', 'General', 'Information products and services', 'ATM service providers'],
    ],
    [
      '09',
      'Aerodromes',
      8,
      [
        'General',
        'Aerodrome data',
        'Physical characteristics',
        'Visual aids for navigation',
        'Visual aids for obstacles',
        'Visual aids for restricted areas',
        'Operational services and equipment',
        'Supplementary guidance',
      ],
    ],
    ['10', 'Facilitation', 1, ['02|Entry and departure of aircraft']],
    ['11', 'Search and rescue', 1, ['Definitions', 'Organisation', 'Procedures for non-SAR crews', 'Signals']],
    [
      '12',
      'Security',
      2,
      [
        '01|Definitions',
        '02|General principles',
        '04|Preventive measures',
        '05|Response to unlawful interference',
        '06|Operator security programme',
        '07|Security in other documents',
      ],
    ],
    ['13', 'Accident and incident investigation', 2, ['Definitions', 'Investigation under Annex 13', 'Investigation under EU rules']],
  ]),
  build('021', 'AGK', 'Airframe, Systems, Electrics, Powerplant', 80, 120, 1650, [
    [
      '01',
      'System design, loads, stress, maintenance',
      2,
      ['01|System design', '02|Loads and stresses', '03|Fatigue and corrosion', '05|Maintenance'],
    ],
    [
      '02',
      'Airframe',
      2,
      [
        '01|Attachment methods',
        '02|Materials',
        '03|Wings, tail and control surfaces',
        '04|Fuselage, gear, doors, windows',
        '06|Structural limitations',
      ],
    ],
    ['03', 'Hydraulics', 5, ['Basic principles', 'Hydraulic systems']],
    ['04', 'Landing gear, wheels, tyres, brakes', 5, ['Landing gear', 'Nose-wheel steering', 'Brakes', 'Wheels and tyres']],
    ['05', 'Flight controls', 8, ['01|Primary flight controls', '02|Secondary flight controls', '04|Fly-by-wire']],
    [
      '06',
      'Pneumatics, pressurisation, air conditioning',
      5,
      ['01|Pneumatic and bleed-air supply', '03|Pressurisation and air conditioning'],
    ],
    ['07', 'Anti-icing and de-icing', 2, ['Types, operation, indications', 'Ice warning systems']],
    ['08', 'Fuel system', 5, ['Piston engine fuel system', 'Turbine engine fuel system']],
    ['09', 'Electrics', 15, ['General and definitions', 'Batteries', 'Generation', 'Distribution', 'Electric motors']],
    [
      '10',
      'Piston engines',
      6,
      [
        'General',
        'Fuel',
        'Engine fuel pumps',
        'Carburettor and injection',
        'Cooling',
        'Lubrication',
        'Ignition',
        'Mixture',
        'Propellers',
        'Performance and handling',
      ],
    ],
    [
      '11',
      'Turbine engines',
      19,
      ['Basic principles', 'Main components', 'Additional components', 'Operation and monitoring', 'Performance', 'APU'],
    ],
    ['12', 'Protection and detection systems', 3, ['Smoke detection', 'Fire protection', 'Rain protection']],
    ['13', 'Oxygen systems', 3, ['Oxygen systems']],
  ]),
  build('022', 'INST', 'Instrumentation', 60, 90, 1400, [
    [
      '01',
      'Sensors and instruments',
      3,
      [
        'Pressure gauge',
        'Temperature sensing',
        'Fuel gauge',
        'Fuel flowmeters',
        'Tachometer',
        'Thrust measurement',
        'Torquemeter',
        'Synchroscope',
        'Vibration monitoring',
        'Time measurement',
      ],
    ],
    [
      '02',
      'Air data',
      8,
      [
        'Pressure measurement',
        'Temperature measurement',
        'Angle of attack',
        'Altimeter',
        'Vertical speed indicator',
        'Airspeed indicator',
        'Machmeter',
        'Air-data computer',
      ],
    ],
    [
      '03',
      'Magnetism: compass and flux valve',
      2,
      ['Earth magnetic field', 'Aircraft magnetic field', 'Direct-reading compass', 'Flux valve'],
    ],
    [
      '04',
      'Gyroscopic instruments',
      4,
      ['Gyroscope basics', 'Turn and slip indicators', 'Attitude indicator', 'Directional gyro', 'Remote-reading compass', 'AHRS'],
    ],
    ['05', 'Inertial navigation', 3, ['Basic principles', 'Alignment and operation']],
    ['06', 'Automatic flight control', 11, ['General', 'Autopilot', 'Flight director', 'Flight mode annunciator', 'Autoland']],
    ['08', 'Trims, yaw damper, envelope protection', 3, ['Trim systems', 'Yaw damper', 'Flight-envelope protection']],
    ['09', 'Autothrust', 4, ['Autothrust system']],
    ['10', 'Communication systems', 2, ['Voice and data link', 'FANS']],
    ['11', 'Flight management system', 6, ['Design', 'Databases', 'Operations and limitations', 'CDU/MCDU']],
    [
      '12',
      'Alerting and proximity systems',
      8,
      [
        'General',
        'Flight warning',
        'Stall warning',
        'Stall protection',
        'Overspeed warning',
        'Take-off warning',
        'Altitude alert',
        'Radio altimeter',
        'GPWS',
        'ACAS/TCAS',
      ],
    ],
    [
      '13',
      'Integrated instruments and displays',
      4,
      [
        'Display units',
        'Mechanical integrated instruments',
        'EFIS',
        'Engine and system displays',
        'First limit indicator',
        'Electronic flight bag',
        'HUD, SVS, EVS',
      ],
    ],
    ['14', 'Maintenance, monitoring, recording', 1, ['Cockpit voice recorder', 'Flight data recorder', 'Maintenance and monitoring']],
    ['15', 'Digital circuits and computers', 1, ['Digital circuits and computers']],
  ]),
  build('031', 'M&B', 'Mass and Balance', 25, 75, 560, [
    ['01', 'Purpose of mass and balance', 1, ['Mass limitations', 'Centre-of-gravity limitations']],
    ['02', 'Loading', 8, ['Terminology', 'Mass limits', 'Mass calculations']],
    [
      '04',
      'Mass and balance details of aircraft',
      5,
      ['Documentation', 'Empty mass and CG by weighing', 'Basic empty mass from documents'],
    ],
    ['05', 'Determination of CG position', 9, ['Methods', 'Load and trim sheet', 'Repositioning of CG']],
    ['06', 'Cargo handling', 2, ['Types of cargo', 'Floor and running-load limits', 'Securing the load']],
  ]),
  build('032', 'PERF', 'Performance', 45, 120, 1100, [
    ['01', 'General', 12, ['Performance legislation', 'Performance theory', 'Level flight, range, endurance', 'Climbing', 'Descending']],
    ['02', 'Class B: theory', 6, ['01|Airworthiness requirements', '03|Take-off and landing', '04|Climb, cruise, descent']],
    ['03', 'Class B: use of data', 3, ['03|Use of performance data']],
    ['04', 'Class A: theory', 18, ['Take-off', 'Climb', 'Cruise', 'En-route one engine inoperative', 'Descent', 'Approach and landing']],
    ['05', 'Class A: use of data', 6, ['Take-off', 'Drift-down', 'Landing']],
  ]),
  build('033', 'FPM', 'Flight Planning and Monitoring', 42, 120, 1270, [
    ['01', 'VFR flight planning', 6, ['VFR navigation plan']],
    ['02', 'IFR flight planning', 13, ['IFR navigation plan']],
    ['03', 'Fuel planning', 11, ['General', 'Pre-flight fuel planning', 'Specific fuel procedures']],
    ['04', 'Pre-flight preparation', 6, ['NOTAM briefing', 'Meteorological briefing', 'PET and PSR']],
    ['05', 'ICAO flight plan', 1, ['Individual flight plan', 'Repetitive flight plan']],
    ['06', 'Flight monitoring and re-planning', 5, ['Flight monitoring', 'In-flight re-planning']],
  ]),
  build('040', 'HPL', 'Human Performance and Limitations', 48, 90, 1190, [
    ['01', 'Human factors: basic concepts', 4, ['01|Human factors in aviation', '03|Flight safety concepts', '04|Safety culture']],
    ['02', 'Aviation physiology and health', 24, ['Flight physiology', 'Sensory system', 'Health and hygiene']],
    [
      '03',
      'Aviation psychology',
      20,
      [
        'Information processing',
        'Human error and reliability',
        'Decision-making',
        'Avoiding and managing errors',
        'Human behaviour',
        'Overload and underload',
        'Cockpit automation',
      ],
    ],
  ]),
  build('050', 'MET', 'Meteorology', 84, 120, 1950, [
    [
      '01',
      'The atmosphere',
      10,
      ['Composition and structure', 'Air temperature', 'Atmospheric pressure', 'Air density', 'ISA', 'Altimetry'],
    ],
    [
      '02',
      'Wind',
      10,
      [
        'Definition and measurement',
        'Primary cause of wind',
        'General circulation',
        'Local winds',
        'Mountain waves',
        'Turbulence',
        'Jet streams',
      ],
    ],
    ['03', 'Thermodynamics', 3, ['Humidity', 'Change of state of water', 'Adiabatic processes']],
    ['04', 'Clouds and fog', 8, ['Cloud formation and description', 'Fog, mist, haze']],
    ['05', 'Precipitation', 2, ['Development of precipitation', 'Types of precipitation']],
    ['06', 'Air masses and fronts', 7, ['Air masses', 'Fronts']],
    ['07', 'Pressure systems', 6, ['Principal pressure areas', 'Anticyclones', 'Non-frontal depressions', 'Tropical revolving storms']],
    ['08', 'Climatology', 8, ['Climatic zones', 'Tropical climatology', 'Mid-latitude weather', 'Local winds and weather']],
    [
      '09',
      'Flight hazards',
      14,
      [
        'Icing',
        'Turbulence',
        'Wind shear',
        'Thunderstorms',
        'Tornadoes',
        'Inversions',
        'Stratospheric conditions',
        'Mountainous areas',
        'Visibility-reducing phenomena',
      ],
    ],
    [
      '10',
      'Meteorological information',
      16,
      ['Observation', 'Weather charts', 'Information for flight planning', 'Meteorological services'],
    ],
  ]),
  build('061', 'GNAV', 'General Navigation', 55, 135, 1200, [
    [
      '01',
      'Basics of navigation',
      28,
      [
        'The Earth',
        'Position',
        'Direction',
        'Distance',
        'Speed',
        'Triangle of velocities',
        'Dead reckoning',
        'Climb and descent navigation',
      ],
    ],
    ['02', 'VFR navigation', 7, ['Ground features', 'VFR navigation techniques']],
    ['03', 'Great circles and rhumb lines', 5, ['Great circles', 'Rhumb lines', 'Relationship']],
    ['04', 'Charts', 12, ['Chart requirements', 'Projections', 'Practical use']],
    ['05', 'Time', 3, ['Local mean time', 'Standard time', 'Sunrise and sunset']],
  ]),
  build('062', 'RNAV', 'Radio Navigation', 66, 90, 1090, [
    ['01', 'Radio propagation theory', 5, ['Basic principles', 'Antennas', 'Wave propagation']],
    ['02', 'Radio aids', 22, ['Ground direction finding', 'NDB and ADF', 'VOR', 'DME', 'ILS', 'MLS']],
    ['03', 'Radar', 11, ['Pulse techniques', 'Ground radar', 'Airborne weather radar', 'SSR and transponder']],
    ['06', 'GNSS', 15, ['GNSS', 'Augmentation systems']],
    [
      '07',
      'Performance-based navigation',
      13,
      ['PBN concept', 'Navigation specifications', 'Use of PBN', 'PBN operations', 'RNAV and RNP specifications'],
    ],
  ]),
  build('070', 'OPS', 'Operational Procedures', 42, 75, 1170, [
    ['01', 'General requirements', 17, ['ICAO Annex 6', 'Operational requirements', 'Long-range flights']],
    [
      '02',
      'Special procedures and hazards',
      24,
      [
        'Operations manual',
        'Icing conditions',
        'Bird strikes',
        'Noise abatement',
        'Fire and smoke',
        'Decompression',
        'Wind shear and microburst',
        'Wake turbulence',
        'Security',
        'Emergency landing and ditching',
        'Fuel jettisoning',
        'Dangerous goods',
        'Contaminated runways',
      ],
    ],
    ['04', 'Specialised operations', 1, ['Specialised operations']],
  ]),
  build('081', 'POF', 'Principles of Flight', 46, 90, 1890, [
    [
      '01',
      'Subsonic aerodynamics',
      14,
      [
        '01|Basics and laws',
        '02|2D airflow around an aerofoil',
        '03|Coefficients',
        '04|3D airflow',
        '05|Total drag',
        '06|Ground effect',
        '07|CL and speed in level flight',
        '09|CLmax augmentation',
        '10|Reducing CL/CD',
        '12|Aerodynamic degradation',
      ],
    ],
    ['02', 'High-speed aerodynamics', 4, ['01|Speeds', '02|Shock waves', '03|Exceeding Mcrit', '05|Influencing Mcrit']],
    [
      '03',
      'Stall, Mach tuck, upset recovery',
      9,
      ['The stall', 'Buffet onset boundary', 'Buffet or stall situations', 'Recognising the stall'],
    ],
    [
      '04',
      'Stability',
      4,
      [
        '01|Static and dynamic stability',
        '03|Longitudinal stability',
        '04|Directional stability',
        '05|Lateral stability',
        '06|Dynamic lateral/directional',
      ],
    ],
    [
      '05',
      'Control',
      3,
      [
        'General',
        'Pitch control',
        'Yaw control',
        'Roll control',
        'Roll/yaw interaction',
        'Reducing control forces',
        'Fly-by-wire',
        'Trimming',
      ],
    ],
    ['06', 'Limitations', 3, ['Operating limitations', 'Manoeuvring envelope', 'Gust envelope']],
    ['07', 'Propellers', 4, ['Torque to thrust', 'Engine failure', 'Power absorption', 'Secondary effects']],
    ['08', 'Flight mechanics', 5, ['Forces on an aeroplane', 'Asymmetric thrust', 'Polar curve points']],
  ]),
  build('090', 'COM', 'Communications', 34, 60, 920, [
    ['01', 'Concepts', 4, ['Associated terms']],
    ['02', 'General operating procedures', 17, ['Transmission standards']],
    ['03', 'Relevant weather information', 2, ['Aerodrome weather']],
    ['04', 'Communication failure', 4, ['Required action']],
    ['05', 'Distress and urgency', 3, ['Signals and procedures']],
    ['06', 'VHF propagation and frequencies', 2, ['General principles']],
    ['07', 'Other communications', 2, ['Weather observations, Morse code']],
  ]),
];

export const SUBJECT = Object.fromEntries(SUBJECTS.map((s) => [s.code, s])) as Record<SubjectCode, SubjectDef>;
export const SUBJECT_CODES = SUBJECTS.map((s) => s.code);

const TOPIC_INDEX = new Map<string, { subject: SubjectDef; topic: TopicDef }>();
const SUBTOPIC_INDEX = new Map<string, { subject: SubjectDef; topic: TopicDef; subtopic: SubtopicDef }>();
for (const subject of SUBJECTS)
  for (const topic of subject.topics) {
    TOPIC_INDEX.set(topic.id, { subject, topic });
    for (const subtopic of topic.subtopics) SUBTOPIC_INDEX.set(subtopic.id, { subject, topic, subtopic });
  }

export const topicById = (id: string) => TOPIC_INDEX.get(id);
export const subtopicById = (id: string) => SUBTOPIC_INDEX.get(id);
export const allTopics = () => [...TOPIC_INDEX.values()];

/** Minutes per question in the real exam, the planner's base pace. */
/** Whole minutes the exam would give for this many of its questions. */
export const examTime = (code: SubjectCode, questions: number) => Math.max(1, Math.round(questions * examMinutesPerQuestion(code)));
export const examMinutesPerQuestion = (code: SubjectCode) => SUBJECT[code].examMinutes / SUBJECT[code].examQuestions;

export const PASS_MARK = 75;
export const SAFE_MARK = 85;
