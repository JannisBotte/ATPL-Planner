/**
 * FreeTAS (school system): progress per subject/topic, progress-test dates and the lesson plan.
 * Statistics use the generic row reader; exam dates and the timetable need the real page
 * structure (HTML snapshots) before they can be read reliably.
 */
import { watch } from './capture';
import { parseStats } from './parse';

watch('freetas', () => ({ stats: parseStats(document) }));
