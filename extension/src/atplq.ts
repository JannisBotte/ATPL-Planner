/**
 * ATPLQ: reads topic and subtopic statistics (answered of total, % correct) from the progress pages.
 * Uses the generic row reader until site-specific selectors are written from real page snapshots.
 */
import { watch } from './capture';
import { parseStats } from './parse';

watch('atplq', () => ({ stats: parseStats(document) }));
