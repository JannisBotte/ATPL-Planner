import { useEffect } from 'react';
import { fetchCalendar } from '../import/calendarFetch';
import { parseICS } from '../import/ical';
import { rowsFromEvents } from '../import/timetableImport';
import { useStore } from '../store/useStore';

/** How old the last read of the calendar link may be before the app reads it again on start. */
const REFRESH_HOURS = 6;

/** Loads the calendar link and imports it with the remembered corrections. */
export async function refreshCalendar(): Promise<{ added: number; removed: number; newExams: number }> {
  const { settings, importTimetable } = useStore.getState();
  if (!settings.calendarUrl) throw new Error('No calendar link saved.');
  const rows = rowsFromEvents(parseICS(await fetchCalendar(settings.calendarUrl)), settings.lessonMap);
  return importTimetable(rows, 'ical');
}

/** Keeps the timetable up to date with the school calendar, quietly, when the app opens. */
export function useCalendarRefresh() {
  useEffect(() => {
    const { settings } = useStore.getState();
    if (!settings.calendarUrl) return;
    const age = settings.calendarSyncedAt ? Date.now() - Date.parse(settings.calendarSyncedAt) : Infinity;
    // give the extension a moment to start before the first try
    if (age > REFRESH_HOURS * 36e5) setTimeout(() => refreshCalendar().catch(() => {}), 1500);
  }, []);
}
