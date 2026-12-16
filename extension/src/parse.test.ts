// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { idFromCode, parseRowText, parseStats } from './parse';

describe('reading bank pages', () => {
  it('maps EASA codes, including 071 for Operational Procedures', () => {
    expect(idFromCode('050-09 Flight hazards')).toEqual({ subject: '050', id: '050-09' });
    expect(idFromCode('071.02.08 Wake turbulence')).toEqual({ subject: '070', id: '070-02-08' });
    expect(idFromCode('999-01')).toBeNull();
  });

  it('reads seen of total and the percentage from a row', () => {
    expect(parseRowText('050-09-01 Icing   40 / 115   82 %')).toEqual({
      subject: '050',
      id: '050-09-01',
      seen: 40,
      total: 115,
      correctPct: 82,
    });
    expect(parseRowText('050-09 Flight hazards: 12 of 300 answered')).toMatchObject({
      id: '050-09',
      seen: 12,
      total: 300,
      correctPct: undefined,
    });
    expect(parseRowText('050-09 no numbers')).toBeNull();
  });

  it('collects rows from a page', () => {
    document.body.innerHTML = `<table>
      <tr><td>050-09-01</td><td>Icing</td><td>40/115</td><td>82,5 %</td></tr>
      <tr><td>050-09-02</td><td>Turbulence</td><td>0/16</td><td>-</td></tr>
      <tr><td>Total</td><td>40/131</td></tr></table>`;
    const rows = parseStats(document);
    expect(rows.map((r) => r.id)).toEqual(['050-09-01', '050-09-02']);
    expect(rows[0].correctPct).toBe(82.5);
  });
});
