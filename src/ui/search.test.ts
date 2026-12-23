import { describe, expect, it } from 'vitest';
import { findPlaces, PLACES } from './search';

describe('findPlaces', () => {
  it('finds nothing for an empty query', () => {
    expect(findPlaces('  ')).toEqual([]);
  });

  it('finds a page by its name, ahead of places that only mention it', () => {
    expect(findPlaces('calendar')[0].title).toBe('Calendar');
    expect(findPlaces('hist')[0].title).toBe('History');
  });

  it('finds a setting by another word for it', () => {
    expect(findPlaces('dark')[0]).toMatchObject({ title: 'Appearance', to: '/settings', id: 'set-look' });
    expect(findPlaces('gist')[0].id).toBe('set-sync');
    expect(findPlaces('userscripts').map((p) => p.id)).toContain('set-ios');
  });

  it('needs every word typed', () => {
    expect(findPlaces('flag red').map((p) => p.id)).toEqual(['flags']);
    expect(findPlaces('flag zzz')).toEqual([]);
  });

  it('ignores case and accents', () => {
    expect(findPlaces('RÉMINDERS')[0].title).toBe('Reminders');
  });

  it('gives every place somewhere to go', () => {
    for (const p of PLACES) expect(p.to.startsWith('/')).toBe(true);
    expect(new Set(PLACES.map((p) => `${p.to}#${p.id ?? ''}`)).size).toBe(PLACES.length);
  });
});
