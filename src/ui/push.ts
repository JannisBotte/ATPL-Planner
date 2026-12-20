/**
 * Reminders on this device: asks the browser for a push subscription and records it, with the hours
 * chosen, in the gist file the scheduled job reads (src/push/send.ts). Needs sync, since the job reads the
 * plan from the gist.
 */
import { PUSH_FILE, parsePushFile, pushFileText, type PushDevice, type PushFile, type PushSchedule } from '../push/pushFile';
import { fromB64url, generateVapidKeys } from '../push/webpush';
import { loadGistConfig, readGistFile, writeGistFile } from '../sync/gistSync';

const KEY = 'atplPlanner.push';

/** What this device remembers: its id in the list, so it can find itself again. */
interface Local {
  id: string;
}

const loadLocal = (): Local | null => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return v && typeof v.id === 'string' ? v : null;
  } catch {
    return null;
  }
};

export type PushSupport = 'ok' | 'install' | 'unsupported' | 'denied';

const isApple = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
/** Opened from the Home Screen (as an app), not in a browser tab. */
export const standalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Whether this browser can get reminders: on iPhone and iPad only once the planner is on the Home Screen. */
export function pushSupport(): PushSupport {
  const can = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!can) return isApple() && !standalone() ? 'install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return 'ok';
}

export function deviceLabel(ua = navigator.userAgent, touch = navigator.maxTouchPoints): string {
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touch > 1)) return 'iPad';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'Android phone' : 'Android tablet';
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows';
  if (/CrOS/.test(ua)) return 'Chromebook';
  return 'Computer';
}

function gist() {
  const cfg = loadGistConfig();
  if (!cfg?.gistId) throw new Error('Turn on sync between devices first: reminders read your plan from there.');
  return cfg;
}

async function readFile(): Promise<PushFile | null> {
  return parsePushFile(await readGistFile(gist(), PUSH_FILE));
}

export interface RemindersStatus {
  devices: PushDevice[];
  here: PushDevice | null;
  /** The schedule all devices share; from an older file, the one of this device or of the last one turned on. */
  schedule: Omit<PushSchedule, 'at'> | null;
  gistId: string;
}

/** The devices with reminders, this device's entry if it has one, and the shared hours. */
export async function remindersStatus(): Promise<RemindersStatus> {
  const cfg = gist();
  const file = await readFile();
  const id = loadLocal()?.id;
  const devices = file?.devices ?? [];
  const here = devices.find((d) => d.id === id) ?? null;
  const from = here ?? devices[devices.length - 1];
  const schedule =
    file?.schedule ?? (from ? { hours: from.hours, ...(from.morning === undefined ? {} : { morning: from.morning }) } : null);
  return { devices, here, schedule, gistId: cfg.gistId! };
}

const scheduleFrom = (hours: number[], morning?: number): PushSchedule => ({
  hours: [...new Set(hours)].sort((a, b) => a - b),
  ...(morning === undefined ? {} : { morning }),
  at: new Date().toISOString(),
});

/** Sets when reminders come, for every device at once. */
export async function saveSchedule(hours: number[], morning?: number): Promise<void> {
  const cfg = gist();
  const file = await readFile();
  if (!file) throw new Error('Turn on reminders on a device first.');
  const schedule = scheduleFrom(hours, morning);
  const devices = file.devices.map((d) => ({ ...d, hours: schedule.hours, morning: schedule.morning }));
  await writeGistFile(cfg, PUSH_FILE, pushFileText({ ...file, devices, schedule }));
}

const sameKey = (sub: PushSubscription, key: Uint8Array) => {
  const k = sub.options.applicationServerKey;
  if (!k) return false;
  const a = new Uint8Array(k);
  return a.length === key.length && a.every((x, i) => x === key[i]);
};

/** Turns reminders on here, with the hours all devices share, asking for permission to show notifications. */
export async function enableReminders(hours: number[], morning?: number): Promise<PushDevice> {
  const cfg = gist();
  if ((await Notification.requestPermission()) !== 'granted')
    throw new Error('Notifications are not allowed for the planner on this device.');
  const reg = await navigator.serviceWorker.ready;
  const file = (await readFile()) ?? { version: 1 as const, vapid: await generateVapidKeys(), devices: [] };
  const key = fromB64url(file.vapid.publicKey);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, key)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const j = sub.toJSON();
  if (!j.endpoint || !j.keys?.p256dh || !j.keys.auth) throw new Error('The browser gave no usable subscription.');
  const id = loadLocal()?.id ?? crypto.randomUUID();
  const old = file.devices.find((d) => d.id === id);
  const device: PushDevice = {
    id,
    label: deviceLabel(),
    endpoint: j.endpoint,
    p256dh: j.keys.p256dh,
    auth: j.keys.auth,
    hours: [...new Set(hours)].sort((a, b) => a - b),
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...(morning === undefined ? {} : { morning }),
    since: old?.since ?? new Date().toISOString(),
  };
  // the hours are the same everywhere: the other devices follow
  const schedule = scheduleFrom(hours, morning);
  const devices = [
    ...file.devices
      .filter((d) => d.id !== id && d.endpoint !== device.endpoint)
      .map((d) => ({ ...d, hours: schedule.hours, morning: schedule.morning })),
    device,
  ];
  await writeGistFile(cfg, PUSH_FILE, pushFileText({ ...file, devices, schedule }));
  localStorage.setItem(KEY, JSON.stringify({ id }));
  return device;
}

/** Turns reminders off here; with `id`, takes another device off the list. */
export async function disableReminders(id = loadLocal()?.id): Promise<void> {
  const cfg = gist();
  const file = await readFile();
  if (id === loadLocal()?.id) {
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    await sub?.unsubscribe().catch(() => false);
    localStorage.removeItem(KEY);
  }
  if (file && id) await writeGistFile(cfg, PUSH_FILE, pushFileText({ ...file, devices: file.devices.filter((d) => d.id !== id) }));
}

/** Shows a notification here at once, to see how one looks and that it is allowed. */
export async function showSample(): Promise<void> {
  const reg = await navigator.serviceWorker.ready;
  await reg.showNotification('Today: 3 sets, about 1 h 20 min', {
    body: 'MET new questions · HPL review · GNAV after the lesson',
    tag: 'atpl-sample',
    icon: 'icon-192.png',
    badge: 'favicon.png',
    data: { url: '#/' },
  });
}

/**
 * When the planner opens: if the browser renewed this device's subscription, the list in the gist gets
 * the new one, so reminders keep arriving.
 */
export async function refreshSubscription(): Promise<void> {
  const local = loadLocal();
  const cfg = loadGistConfig();
  if (!local || !cfg?.gistId || pushSupport() !== 'ok' || Notification.permission !== 'granted') return;
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  const file = await readFile();
  const here = file?.devices.find((d) => d.id === local.id);
  if (!file || !here) return;
  if (sub && sub.endpoint === here.endpoint) return;
  const s = file.schedule ?? here;
  await enableReminders(s.hours, s.morning);
}
