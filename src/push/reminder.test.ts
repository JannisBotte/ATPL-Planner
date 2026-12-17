import { describe, expect, it } from 'vitest';
import { defaultState } from '../domain/defaults';
import type { PlannerState, ResultLog } from '../domain/types';
import { planDay } from '../engine/planner';
import { parsePushFile, pushFileText, type PushDevice } from './pushFile';
import { dueOn, localTime, reminderFor, testReminder } from './reminder';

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

  it('says nothing on a rest day or before the plan starts', () => {
    const s = fixture();
    s.settings.restDays = [D0];
    expect(reminderFor(s, D0)).toBeNull();
    expect(reminderFor(fixture(), '2027-01-03')).toBeNull();
    expect(testReminder(s, D0)).toMatchObject({ title: 'Reminders work', body: 'Nothing open today.' });
  });

  it('is due at the hours chosen, in the device’s own time', () => {
    // 17:05 UTC in January is 18:05 in Berlin
    const now = new Date(Date.UTC(2027, 0, 4, 17, 5));
    expect(localTime(now, 'Europe/Berlin')).toEqual({ date: D0, hour: 18 });
    expect(dueOn(device(), now)).toBe(D0);
    expect(dueOn(device({ hours: [8, 20] }), now)).toBeNull();
    expect(dueOn(device({ tz: 'America/New_York', hours: [12] }), now)).toBe(D0);
    // just after midnight in Berlin is still the day before in UTC
    expect(dueOn(device({ hours: [0] }), new Date(Date.UTC(2027, 0, 4, 23, 10)))).toBe('2027-01-05');
    expect(dueOn(device({ tz: 'Not/AZone' }), now)).toBeNull();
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
});
