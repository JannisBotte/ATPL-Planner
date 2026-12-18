/**
 * The reminders' settings, kept as a second file in the planner's private gist: the key the reminders
 * are signed with and the devices that get them. Not part of the planner data or a backup.
 */
import type { VapidKeys } from './webpush';

export const PUSH_FILE = 'atpl-push.json';

export interface PushDevice {
  /** Made by the device when reminders were turned on there. */
  id: string;
  /** What it is, e.g. "iPhone", so the list in Settings can be read. */
  label: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  /** Full hours of the day (0–23, the device's time) to remind at. */
  hours: number[];
  /** The device's time zone, e.g. "Europe/Berlin". */
  tz: string;
  /** The hour (0–23, the device's time) of a morning preview of the day; missing: none. */
  morning?: number;
  since: string;
}

/** When reminders come, the same on every device. */
export interface PushSchedule {
  /** Full hours of the day (0–23, each device's own time). */
  hours: number[];
  /** Hour of the morning preview; missing: none. */
  morning?: number;
  /** When it was last changed (ISO). */
  at: string;
}

export interface PushFile {
  version: 1;
  vapid: VapidKeys;
  devices: PushDevice[];
  /** The shared schedule; a file from before it has the hours on each device. */
  schedule?: PushSchedule;
}

/** A device's hours: the shared schedule's, else its own. */
export const scheduleOf = (f: Pick<PushFile, 'schedule'>, d: PushDevice): PushDevice =>
  f.schedule ? { ...d, hours: f.schedule.hours, morning: f.schedule.morning } : d;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

const hour = (h: unknown) => Number.isInteger(h) && (h as number) >= 0 && (h as number) < 24;

function isSchedule(v: unknown): v is PushSchedule {
  return isObj(v) && Array.isArray(v.hours) && v.hours.every(hour) && (v.morning === undefined || hour(v.morning)) && str(v.at);
}

function isDevice(d: unknown): d is PushDevice {
  return (
    isObj(d) &&
    str(d.id) &&
    str(d.endpoint) &&
    d.endpoint.startsWith('https://') &&
    str(d.p256dh) &&
    str(d.auth) &&
    str(d.tz) &&
    Array.isArray(d.hours) &&
    d.hours.every((h) => Number.isInteger(h) && h >= 0 && h < 24) &&
    (d.morning === undefined || (Number.isInteger(d.morning) && (d.morning as number) >= 0 && (d.morning as number) < 24))
  );
}

/** Reads the file; null when it is missing or not ours. Devices that do not read right are left out. */
export function parsePushFile(text: string | null | undefined): PushFile | null {
  if (!text) return null;
  try {
    const o = JSON.parse(text);
    if (!isObj(o) || o.version !== 1 || !isObj(o.vapid) || !str(o.vapid.publicKey) || !isObj(o.vapid.privateKey)) return null;
    const devices = Array.isArray(o.devices)
      ? o.devices.filter(isDevice).map((d) => ({ ...d, label: str(d.label) ? d.label : 'Device' }))
      : [];
    return { version: 1, vapid: o.vapid as unknown as VapidKeys, devices, ...(isSchedule(o.schedule) ? { schedule: o.schedule } : {}) };
  } catch {
    return null;
  }
}

export const pushFileText = (f: PushFile) => JSON.stringify(f, null, 1);
