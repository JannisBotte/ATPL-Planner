/**
 * Reminders on this device: asks the browser for a push subscription and records it, with the times
 * chosen, in the account, where the reminder service reads them with the plan (src/push/worker.ts). Needs an account.
 */
import { morningOf, parsePushFile, pushFileText, scheduleFrom, timesOf, type PushDevice, type PushFile } from '../push/pushFile';
import { fromB64url, generateVapidKeys } from '../push/webpush';
import { loadAccount } from '../sync/accountSync';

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

/** An iPhone or iPad (an iPad's Safari calls itself a Mac). */
export const isApple = () =>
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

async function store() {
  if (!loadAccount()) throw new Error('Sign in first: reminders are kept in your account.');
  return (await import('../sync/firebase')).pushStore();
}

async function readFile(): Promise<PushFile | null> {
  return parsePushFile(await (await store()).read());
}

async function writeFile(f: PushFile): Promise<void> {
  await (await store()).write(pushFileText(f));
}

export interface RemindersStatus {
  devices: PushDevice[];
  here: PushDevice | null;
  /** When reminders come, in minutes since midnight, the same on every device; null before the first device is on. */
  schedule: { times: number[]; morning?: number } | null;
}

/** The devices with reminders, this device's entry if it has one, and the shared times. */
export async function remindersStatus(): Promise<RemindersStatus> {
  const file = await readFile();
  const id = loadLocal()?.id;
  const devices = file?.devices ?? [];
  const here = devices.find((d) => d.id === id) ?? null;
  const from = here ?? devices[devices.length - 1];
  const shared = file?.schedule ?? from;
  const schedule = shared ? { times: timesOf(shared), morning: morningOf(shared) } : null;
  return { devices, here, schedule };
}

/** Sets when reminders come, for every device at once. */
export async function saveSchedule(times: number[], morning?: number): Promise<void> {
  const file = await readFile();
  if (!file) throw new Error('Turn on reminders on a device first.');
  const schedule = scheduleFrom(times, morning);
  const devices = file.devices.map((d) => ({ ...d, hours: schedule.hours, morning: schedule.morning }));
  await writeFile({ ...file, devices, schedule });
}

const sameKey = (sub: PushSubscription, key: Uint8Array) => {
  const k = sub.options.applicationServerKey;
  if (!k) return false;
  const a = new Uint8Array(k);
  return a.length === key.length && a.every((x, i) => x === key[i]);
};

/** Asks the reminder service for a test message to every device; it comes with its next look, within minutes. */
export async function askForTest(): Promise<void> {
  const file = await readFile();
  if (!file?.devices.length) throw new Error('Turn on reminders on a device first.');
  await writeFile({ ...file, testAt: new Date().toISOString() });
}

/** Turns reminders on here, with the times all devices share, asking for permission to show notifications. */
export async function enableReminders(times: number[], morning?: number): Promise<PushDevice> {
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
  // the times are the same everywhere: the other devices follow
  const schedule = scheduleFrom(times, morning);
  const old = file.devices.find((d) => d.id === id);
  const device: PushDevice = {
    id,
    label: deviceLabel(),
    endpoint: j.endpoint,
    p256dh: j.keys.p256dh,
    auth: j.keys.auth,
    hours: schedule.hours,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...(schedule.morning === undefined ? {} : { morning: schedule.morning }),
    since: old?.since ?? new Date().toISOString(),
  };
  const devices = [
    ...file.devices
      .filter((d) => d.id !== id && d.endpoint !== device.endpoint)
      .map((d) => ({ ...d, hours: schedule.hours, morning: schedule.morning })),
    device,
  ];
  await writeFile({ ...file, devices, schedule });
  localStorage.setItem(KEY, JSON.stringify({ id }));
  return device;
}

/** Turns reminders off here; with `id`, takes another device off the list. */
export async function disableReminders(id = loadLocal()?.id): Promise<void> {
  const file = await readFile();
  if (id === loadLocal()?.id) {
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    await sub?.unsubscribe().catch(() => false);
    localStorage.removeItem(KEY);
  }
  if (file && id) await writeFile({ ...file, devices: file.devices.filter((d) => d.id !== id) });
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
 * When the planner opens: if the browser renewed this device's subscription, the list in the account gets
 * the new one, so reminders keep arriving.
 */
export async function refreshSubscription(): Promise<void> {
  const local = loadLocal();
  if (!local || !loadAccount() || pushSupport() !== 'ok' || Notification.permission !== 'granted') return;
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  const file = await readFile();
  const here = file?.devices.find((d) => d.id === local.id);
  if (!file || !here) return;
  if (sub && sub.endpoint === here.endpoint) return;
  const s = file.schedule ?? here;
  await enableReminders(timesOf(s), morningOf(s));
}
