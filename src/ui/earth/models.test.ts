import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FLEET } from '../../engine/fleet';

const dir = 'src/ui/earth/models';
const files = readdirSync(dir).filter((x) => x.endsWith('.bin'));

describe('aircraft models', () => {
  it('belong to a type of the fleet and come with their licence', () => {
    for (const f of files) expect(FLEET.map((x) => `${x.id}.bin`)).toContain(f);
    expect(readFileSync(`${dir}/LICENSE`, 'utf8')).toContain('GNU GENERAL PUBLIC LICENSE');
  });
  it('have the length and span of the type', () => {
    for (const f of files) {
      const b = readFileSync(`${dir}/${f}`);
      const points = b.readUInt32LE(0);
      const step = b.readFloatLE(8);
      const type = FLEET.find((x) => `${x.id}.bin` === f)!;
      let long = 0;
      let wide = 0;
      for (let i = 0; i < points; i++) {
        long = Math.max(long, Math.abs(b.readInt16LE(16 + 780 + i * 12)) * step * 2);
        wide = Math.max(wide, Math.abs(b.readInt16LE(16 + 780 + i * 12 + 2)) * step * 2);
      }
      expect(Math.abs(long / type.length - 1), `${f} long ${long}`).toBeLessThan(0.05);
      expect(Math.abs(wide / type.span - 1), `${f} wide ${wide}`).toBeLessThan(0.05);
      expect(b.length).toBe(16 + 780 + points * 12 + b.readUInt32LE(4) * 2);
    }
  });
});
