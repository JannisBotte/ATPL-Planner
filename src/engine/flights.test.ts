import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { ResultLog } from '../domain/types';
import { distance } from './flightMap';
import { addDays } from '../domain/dates';
import { AIRPORTS, HUB_CODES, JOURNEY, oldFlights, roster } from './flights';

const done = (date: string, taskId: string): ResultLog => ({
  id: date + taskId,
  date,
  taskId,
  bank: 'atplq',
  subject: '010',
  topics: ['010-05'],
  mode: 'unseen',
  questions: 20,
  source: 'manual',
});
describe('the roster', () => {
  const legs = roster(400);
  it('is one chain of flights that starts in Frankfurt and always touches a hub, but for a few onward flights', () => {
    expect(legs[0].from.code).toBe('EDDF');
    for (let i = 1; i < legs.length; i++) expect(legs[i].from).toBe(legs[i - 1].to);
    expect(legs.every((l) => l.from !== l.to)).toBe(true);
    const hub = (c: string) => HUB_CODES.includes(c);
    const onward = legs.filter((l) => !hub(l.from.code) && !hub(l.to.code));
    expect(onward.length).toBeLessThan(30);
    const by = ['WSSS', 'KSFO', 'KLAX', 'SKBO', 'SAEZ', 'FAOR', 'HKJK', 'VIDP'];
    expect(onward.every((l) => by.some((c) => [l.from.code, l.to.code].includes(c)))).toBe(true);
  });

  it('starts with short hops and grows to long haul', () => {
    expect(legs.slice(0, 12).every((l) => distance(l) < 700)).toBe(true);
    expect(legs.slice(0, 60).every((l) => distance(l) < 2500)).toBe(true);
    expect(legs.slice(60, 120).some((l) => distance(l) > 3000)).toBe(true);
  });

  it('keeps every flight flown before the journey began', () => {
    // as the app before it drew them
    const old =
      'EHAM EDDF LSGG EDDF LOWW EDDF LFPG LSZH EDDL LSZH EGLL LSZH EKCH EDDM LDSP EDDM EIDW EDDM ENGM EDDM EBBR EDDM EDDL EDDM EGCC EDDM LEMG EDDM LIMC EDDM LICC EDDM LEMG EDDM LKPR EDDF EFHK EDDF LSZH GMMX EDDM LIPZ EDDM EGLL LSZH LPPT LSZH LHBP LSZH LIRF LSZH EPKK LSZH LEBL LSZH EHAM LSZH EDDM LROP EDDM';
    const now = roster(60);
    expect(now.map((l) => l.to.code).join(' ')).toBe(old);
    // one flight a set on the days before the journey, none of the ones after
    const day = addDays(JOURNEY, -3);
    const s = {
      ...defaultState(),
      logs: Array.from({ length: 30 }, (_, i) => ({ ...done(i < 28 ? day : JOURNEY, ''), id: `o${i}`, taskId: undefined })),
    };
    expect(oldFlights(s)).toEqual({ legs: now.slice(0, 28), days: Array(28).fill(day), wish: null });
  });

  it('stays the same however much of it is asked for', () => {
    expect(roster(30)).toEqual(legs.slice(0, 30));
    expect(roster(0)).toEqual([]);
  });

  it('names every airport once', () => {
    expect(new Set(AIRPORTS.map((a) => a.code)).size).toBe(AIRPORTS.length);
    expect(AIRPORTS.every((a) => /^[A-Z]{4}$/.test(a.code) && a.city && Math.abs(a.lat) < 70 && Math.abs(a.lon) <= 180)).toBe(true);
  });
});
