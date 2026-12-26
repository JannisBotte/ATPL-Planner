import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { DayPlan, ResultLog, Task } from '../domain/types';
import { distance } from './flightMap';
import { addDays } from '../domain/dates';
import { AIRPORTS, flightOf, HUB_CODES, legsFlown, roster, WIDER } from './flights';

const task = (id: string): Task => ({
  id,
  bank: 'atplq',
  subject: '010',
  mode: 'unseen',
  topics: ['010-05'],
  questions: 20,
  minutes: 20,
  reason: '',
  steps: [],
});
const plan = (date: string, n = 2): DayPlan => ({
  date,
  phase: 'course',
  dayType: 'study',
  minutesAvailable: 60,
  tasks: Array.from({ length: n }, (_, i) => task(`t${i + 1}`)),
  notes: [],
  createdAt: '',
});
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
const [A, B, C] = ['2027-02-01', '2027-02-02', '2027-02-03'];
const state = (logs: ResultLog[]) => ({ ...defaultState(), plans: { [A]: plan(A), [B]: plan(B), [C]: plan(C) }, logs });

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

  it('keeps every flight flown before the network grew, and flies to the new airports afterwards', () => {
    // as the app before it drew them
    const old =
      'EHAM EDDF LSGG EDDF LOWW EDDF LFPG LSZH EDDL LSZH EGLL LSZH EKCH EDDM LDSP EDDM EIDW EDDM ENGM EDDM EBBR EDDM EDDL EDDM EGCC EDDM LEMG EDDM LIMC EDDM LICC EDDM LEMG EDDM LKPR EDDF EFHK EDDF LSZH GMMX EDDM LIPZ EDDM EGLL LSZH LPPT LSZH LHBP LSZH LIRF LSZH EPKK LSZH LEBL LSZH EHAM LSZH EDDM LROP EDDM';
    const now = roster(60, [], 60);
    expect(now.map((l) => l.to.code).join(' ')).toBe(old);
    const later = roster(400, [], 60);
    expect(later.slice(0, 60)).toEqual(now);
    expect(later.some((l) => l.to.code === 'EDDS')).toBe(true);
    // which flights those are: the ones on the days before
    const day = addDays(WIDER, -3);
    const s = { ...defaultState(), logs: Array.from({ length: 30 }, (_, i) => ({ ...done(day, ''), id: `o${i}`, taskId: undefined })) };
    expect(legsFlown(s, day)).toEqual(now.slice(0, 30));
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

describe('the study day as flights', () => {
  const stops = (n: number, from = 0) => [
    roster(from + 1)[from].from,
    ...roster(from + n)
      .slice(from)
      .map((l) => l.to),
  ];

  it('flies one leg with every set done', () => {
    const s = state([done(A, 't1')]);
    expect(flightOf(s, plan(A))).toEqual({ stops: stops(2), sets: 2, done: 1 });
    expect(legsFlown(s, A)).toEqual(roster(1));
    expect(legsFlown(state([done(A, 't1'), done(A, 't2')]), A)).toEqual(roster(2));
  });

  it('starts the next day where the last flight ended', () => {
    expect(flightOf(state([done(A, 't1')]), plan(B))).toEqual({ stops: stops(2, 1), sets: 2, done: 0 });
  });

  it('counts extra sets and results of their own, not tiny ones or a set only started', () => {
    const extra = { ...done(A, 'x-1'), questions: 10 };
    const own = { ...done(A, ''), id: 'own', taskId: undefined };
    const tiny = { ...own, id: 'tiny', questions: 3 };
    const started = { ...done(A, 't1'), source: 'extension' as const, questions: 8, skipped: 12 };
    expect(flightOf(state([extra, own, tiny, started]), plan(A))).toMatchObject({ sets: 4, done: 2 });
  });

  it('has none on a day without sets', () => {
    expect(flightOf(state([]), plan(C, 0))).toBeNull();
  });
});
