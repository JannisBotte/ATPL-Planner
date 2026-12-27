import { describe, expect, it } from 'vitest';
import { AIRPORTS, roster } from './flights';
import { FLEET, aircraftOf, codeLetter, enroute, flightHours, hangar, heightText, wakeOf } from './fleet';

const leg = (from: string, to: string) => ({ from: AIRPORTS.find((a) => a.code === from)!, to: AIRPORTS.find((a) => a.code === to)! });

describe('fleet', () => {
  it('flies short hops with the turboprop and the longest legs with the A350', () => {
    expect(aircraftOf(leg('EDDF', 'EDDM')).id).toBe('AT76');
    expect(aircraftOf(leg('EDDF', 'LIRF')).id).toBe('A20N');
    expect(aircraftOf(leg('EDDF', 'KBOS')).id).toBe('A333');
    expect(aircraftOf(leg('EDDF', 'SBGR')).id).toBe('A359');
  });
  it('flies the A380 to its own destinations only', () => {
    expect(aircraftOf(leg('EDDM', 'VTBS')).id).toBe('A388');
    expect(aircraftOf(leg('KLAX', 'EDDF')).id).toBe('A388');
    expect(aircraftOf(leg('EDDM', 'KBOS')).id).toBe('A333');
  });
  it('takes the time of the aircraft: the Ju 52 to Berlin over two hours, the Super Star to New York half a day', () => {
    expect(flightHours(leg('EDDM', 'EDDB'))).toBeGreaterThan(2.5);
    expect(flightHours(leg('EDDF', 'KJFK'))).toBeGreaterThan(12);
    expect(flightHours(leg('EDDF', 'KJFK'))).toBeLessThan(15);
    expect(flightHours(leg('EDDF', 'KBOS'))).toBeLessThan(8);
  });
  it('sends each special type to its own destinations, all of them in its reach', () => {
    expect(aircraftOf(leg('EDDM', 'KIAD')).id).toBe('A346');
    expect(aircraftOf(leg('UAAA', 'EDDF')).id).toBe('B77F');
    expect(aircraftOf(leg('EDDF', 'VHHH')).id).toBe('B744');
    expect(aircraftOf(leg('EDDF', 'KJFK')).id).toBe('CONI');
    expect(aircraftOf(leg('EDDM', 'EDDB')).id).toBe('JU52');
    expect(aircraftOf(leg('KLAX', 'NTAA')).id).not.toBe('A388');
    const all = FLEET.flatMap((x) => x.only ?? []);
    expect(new Set(all).size).toBe(all.length);
    for (const code of all)
      expect(
        AIRPORTS.some((a) => a.code === code),
        code,
      ).toBe(true);
  });
  it('knows the wake category and code letter of each type', () => {
    expect(FLEET.map((x) => `${wakeOf(x)} ${codeLetter(x)}`)).toEqual([
      'Light A',
      'Medium C',
      'Medium C',
      'Heavy E',
      'Heavy F',
      'Heavy E',
      'Super F',
      'Medium C',
      'Heavy E',
      'Heavy E',
      'Heavy E',
      'Heavy E',
      'Medium C',
      'Medium D',
      'Heavy E',
    ]);
  });
  it('counts every flight once in the hangar', () => {
    const all = hangar(roster(400));
    expect(all.reduce((a, x) => a + x.flights, 0)).toBe(400);
    // the ones for a few airports only fly there from a hub
    const to = (code: string) => ({ from: AIRPORTS[0], to: AIRPORTS.find((a) => a.code === code)! });
    for (const type of FLEET.filter((x) => x.only)) expect(aircraftOf(to(type.only![0]))).toBe(type);
  });
  it('climbs, cruises on a level for its direction, and descends three miles per thousand feet', () => {
    const l = leg('EDDF', 'LGAV');
    expect(enroute(l, 0)).toMatchObject({ feet: 0 });
    expect(enroute(l, 0.5).feet).toBe(37000);
    expect(enroute(leg('LGAV', 'EDDF'), 0.5).feet).toBe(36000);
    const x = enroute(l, 0.97);
    expect(x.feet).toBeCloseTo((x.toGo * 1000) / 3);
    expect(enroute(l, 1).toGo).toBe(0);
  });
  it('says levels and feet as on the radio', () => {
    expect([heightText(37000), heightText(6100), heightText(2460)]).toEqual(['FL 370', 'FL 060', '2,500 ft']);
  });
});
