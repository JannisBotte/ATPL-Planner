import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { PlannerState, ResultLog } from '../domain/types';
import { planDay } from '../engine/planner';
import { parsePushFile, pushFileText, scheduleOf, type PushDevice } from './pushFile';
import { dueNow, localTime, morningPreview, recentKeys, reminderFor, sentKey, setNames, testReminder } from './reminder';

const D0 = '2027-01-04'; // a Monday

function fixture(): PlannerState {
  const s = defaultState();
  s.settings.planStart = D0;
  s.settings.courseEnd = '2027-04-30';
  s.subjectStatus = { '050': 'finished', '061': 'finished', '081': 'finished' };
  return s;
}

const doneLog = (
  taskId: string,
  t: { subject: ResultLog['subject']; topics: string[]; questions: number; mode: ResultLog['mode'] },
): ResultLog => ({
  id: `l-${taskId}`,
  date: D0,
  bank: 'atplq',
  source: 'manual',
  correct: Math.round(t.questions * 0.8),
  minutes: 20,
  taskId,
  ...t,
});

const device = (over: Partial<PushDevice> = {}): PushDevice => ({
  id: 'd1',
  label: 'iPhone',
  endpoint: 'https://push.example.com/abc',
  p256dh: 'x',
  auth: 'y',
  hours: [18],
  tz: 'Europe/Berlin',
  since: '2027-01-01T10:00:00Z',
  ...over,
});

describe('reminders', () => {
  it('names the open sets of the day before any is done', () => {
    const s = fixture();
    const plan = planDay(D0, s);
    expect(plan.tasks.length).toBeGreaterThan(0);
    const r = reminderFor(s, D0)!;
    expect(r.title).toMatch(new RegExp(`^Today: ${plan.tasks.length} sets?, about `));
    expect(r.body).toContain(plan.tasks[0].subject === '050' ? 'MET' : '');
    expect(r.tag).toBe(`atpl-${D0}`);
  });

  it('counts what is still open once sets are done, and says nothing when all are', () => {
    const s = fixture();
    const plan = planDay(D0, s);
    s.plans[D0] = plan;
    const [first, ...rest] = plan.tasks;
    s.logs = [doneLog(first.id, first)];
    const r = reminderFor(s, D0)!;
    expect(r.title).toBe(`${plan.tasks.length - 1} of ${plan.tasks.length} sets still open today`);
    expect(r.body).toMatch(/^About .* left: /);
    s.logs = [first, ...rest].map((t) => doneLog(t.id, t));
    expect(reminderFor(s, D0)).toBeNull();
  });

  it('counts alike sets once', () => {
    const [t] = planDay(D0, fixture()).tasks;
    const u = { ...t, id: 'b', topics: ['x'] };
    expect(setNames([t, u])).toMatch(/ ×2$/);
    expect(setNames([t, u, { ...t, id: 'c', subject: '061' as const }], 1)).toMatch(/×2 · 1 more$/);
  });

  it('says nothing on a rest day or before the plan starts', () => {
    const s = fixture();
    s.settings.restDays = [D0];
    expect(reminderFor(s, D0)).toBeNull();
    expect(reminderFor(fixture(), '2027-01-03')).toBeNull();
    expect(testReminder(s, D0)).toMatchObject({ title: 'Reminders work', body: 'Nothing open today.' });
  });

  it('is due at the hours chosen, in the device’s own time', () => {
    const none = new Set<string>();
    const date = (d: ReturnType<typeof device>, now: Date) => dueNow(d, now, none)?.date ?? null;
    // 17:05 UTC in January is 18:05 in Berlin
    const now = new Date(Date.UTC(2027, 0, 4, 17, 5));
    expect(localTime(now, 'Europe/Berlin')).toEqual({ date: D0, hour: 18, minute: 5 });
    expect(date(device(), now)).toBe(D0);
    expect(date(device({ hours: [8, 20] }), now)).toBeNull();
    expect(date(device({ tz: 'America/New_York', hours: [12] }), now)).toBe(D0);
    // just after midnight in Berlin is still the day before in UTC
    expect(date(device({ hours: [0] }), new Date(Date.UTC(2027, 0, 4, 23, 10)))).toBe('2027-01-05');
    expect(date(device({ tz: 'Not/AZone' }), now)).toBeNull();
  });

  it('sends a message the job missed when it runs late, once', () => {
    const d = device({ hours: [18, 21], morning: 8 });
    const sent = new Set<string>();
    // GitHub started the job at 09:40 instead of 08:00: the preview still goes out
    const late = dueNow(d, new Date(Date.UTC(2027, 0, 4, 8, 40)), sent)!;
    expect(late).toMatchObject({ kind: 'morning', hour: 8, date: D0 });
    late.keys.forEach((k) => sent.add(k));
    expect(dueNow(d, new Date(Date.UTC(2027, 0, 4, 8, 50)), sent)).toBeNull();
    // too late: 11:10 is more than three hours after the preview
    expect(dueNow(d, new Date(Date.UTC(2027, 0, 4, 10, 10)), new Set())).toBeNull();
    // 19:20: the 18:00 reminder, 80 minutes late
    expect(dueNow(d, new Date(Date.UTC(2027, 0, 4, 18, 20)), sent)).toMatchObject({ kind: 'remind', hour: 18 });
    sent.add(sentKey(d.id, D0, 'remind', 18));
    // 19:40: too late for 18:00, not yet 21:00
    expect(dueNow(d, new Date(Date.UTC(2027, 0, 4, 18, 40)), sent)).toBeNull();
    // missed 18:00 entirely; at 21:15 only the 21:00 one comes
    expect(dueNow(d, new Date(Date.UTC(2027, 0, 4, 20, 15)), new Set())).toMatchObject({ kind: 'remind', hour: 21 });
    // a preview at a reminder hour takes its place
    const same = device({ hours: [8], morning: 8 });
    const m = dueNow(same, new Date(Date.UTC(2027, 0, 4, 7, 5)), new Set())!;
    expect(m.kind).toBe('morning');
    expect(dueNow(same, new Date(Date.UTC(2027, 0, 4, 7, 15)), new Set(m.keys))).toBeNull();
    expect(recentKeys([sentKey('a', '2027-01-01', 'remind', 8), sentKey('a', D0, 'remind', 8)], D0, 2)).toEqual([
      sentKey('a', D0, 'remind', 8),
    ]);
  });

  it('reads the settings file and leaves out devices that do not read right', () => {
    const file = {
      version: 1 as const,
      vapid: { publicKey: 'pk', privateKey: { kty: 'EC' } },
      devices: [device(), device({ endpoint: 'http://x' }), device({ hours: [25] })],
    };
    const back = parsePushFile(pushFileText(file))!;
    expect(back.devices.map((d) => d.id)).toEqual(['d1']);
    expect(parsePushFile('{"version":2}')).toBeNull();
    expect(parsePushFile('not json')).toBeNull();
    expect(parsePushFile(null)).toBeNull();
  });

  it('previews the morning with the day’s sets and a close exam, also on a rest day', () => {
    const s = fixture();
    s.exams = [{ id: 'p5', kind: 'pt', name: 'PT5', date: '2027-01-14', endDate: '2027-01-14', subjects: ['050'], prepDays: 0 }];
    const n = planDay(D0, s).tasks.length;
    const r = morningPreview(s, D0)!;
    expect(r.title).toMatch(new RegExp(`^Good morning: ${n} sets? today, about `));
    expect(r.body).toMatch(/\nPT5 in 10 days \(/);
    expect(r.tag).toBe(`atpl-morning-${D0}`);
    s.timetable = [
      { id: 't1', date: D0, kind: 'class', subject: '050', start: '08:30', end: '10:00' },
      { id: 't2', date: D0, kind: 'class', subject: '061', start: '10:15', end: '12:00' },
    ];
    expect(morningPreview(s, D0)!.body).toContain('\nSchool 08:30–12:00: MET, GNAV.');
    s.timetable = [];
    s.settings.restDays = [D0];
    expect(morningPreview(s, D0)).toMatchObject({ title: 'Good morning: no sets today' });
    expect(morningPreview(s, D0)!.body).toMatch(/^A day off from questions\./);
    // a far exam is left out, and nothing comes before the plan starts
    s.exams = [{ ...s.exams[0], date: '2027-03-01', endDate: '2027-03-01' }];
    expect(morningPreview(s, D0)!.body).not.toContain('PT5');
    expect(morningPreview(fixture(), '2027-01-03')).toBeNull();
    // on the exam day itself only the wish
    s.exams = [{ ...s.exams[0], date: D0, endDate: D0 }];
    expect(morningPreview(s, D0)!.body).toBe('PT5 is today. Good luck!');
  });

  it('keeps the morning hour in the settings file', () => {
    const back = parsePushFile(
      pushFileText({
        version: 1,
        vapid: { publicKey: 'pk', privateKey: { kty: 'EC' } },
        devices: [device({ morning: 8 }), device({ id: 'd2', morning: 30 })],
      }),
    )!;
    expect(back.devices.map((d) => [d.id, d.morning])).toEqual([['d1', 8]]);
  });

  it('gives every device the shared schedule', () => {
    const vapid = { publicKey: 'pk', privateKey: { kty: 'EC' } };
    const f = parsePushFile(
      pushFileText({ version: 1, vapid, devices: [device({ hours: [18] })], schedule: { hours: [19, 21], morning: 7, at: 'x' } }),
    )!;
    expect(scheduleOf(f, f.devices[0])).toMatchObject({ hours: [19, 21], morning: 7, tz: 'Europe/Berlin' });
    // a file from before the shared schedule: each device's own hours
    const old = parsePushFile(pushFileText({ version: 1, vapid, devices: [device({ hours: [18] })] }))!;
    expect(old.schedule).toBeUndefined();
    expect(scheduleOf(old, old.devices[0]).hours).toEqual([18]);
    // a broken schedule is left out
    const bad = parsePushFile(JSON.stringify({ version: 1, vapid, devices: [], schedule: { hours: [25], at: 'x' } }))!;
    expect(bad.schedule).toBeUndefined();
  });
});
