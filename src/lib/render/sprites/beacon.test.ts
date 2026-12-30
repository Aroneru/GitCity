import { describe, expect, it } from 'vitest';
import { GEOMETRY } from '../../city/geometry';
import { generateCity } from '../../city/layout';
import { createRng } from '../../city/seed';
import type { PlacedBuilding } from '../../city/types';
import { createDemoSnapshot, toRepoSnapshot } from '../../mock/demo';
import { createSurface } from '../canvas';
import { BEACON } from '../palette';
import { changedPixels, createTestCanvas, isOpaque, pixelAt } from '../test-canvas';
import { BEACON_KINDS, beaconKind, drawBeacon } from './beacon';
import { drawBuilding } from './building';

/** Buildings for popular repos with these names. */
function popular(names: string[]): PlacedBuilding[] {
  const repos = names.map((name) => ({
    ...toRepoSnapshot({ name, description: null, language: 'Go', commits: 900, stars: 5000, sizeKb: 2000, pushed: 3, created: 900 }),
  }));
  return generateCity({ ...createDemoSnapshot(), repos }).buildings;
}

const names = Array.from({ length: 80 }, (_, i) => `repo-${i}`);

describe('drawBeacon', () => {
  const headroom = GEOMETRY.rooftopExtra.beacon - GEOMETRY.rooftopExtra.billboard + 10;
  const cases = BEACON_KINDS.flatMap((kind) => [28, 40, 48].map((width) => [kind, width] as const));

  it.each(cases)('keeps the %s above a board %s pixels wide, within the space a roof has', (kind, width) => {
    for (let seed = 0; seed < 6; seed++) {
      const { canvas, ctx } = createSurface(createTestCanvas, width + 40, headroom + 40);
      const board = { x: 20, y: headroom + 20, w: width };
      const lamps = drawBeacon(ctx, kind, board, createRng(seed));
      expect(lamps.length).toBeGreaterThan(0);
      let outside = 0;
      for (let y = 0; y < canvas.height; y++) {
        for (let x = 0; x < canvas.width; x++) {
          const inside = x >= board.x && x < board.x + board.w && y >= board.y - headroom && y < board.y;
          if (!inside && isOpaque(canvas, x, y)) outside++;
        }
      }
      expect(outside).toBe(0);
      for (const lamp of lamps) {
        // Lit when drawn, and resting on something.
        expect(pixelAt(canvas, lamp.x, lamp.y + lamp.h - 1)).toBe(BEACON.on);
        const below = Array.from({ length: lamp.w }, (_, i) => isOpaque(canvas, lamp.x + i, lamp.y + lamp.h));
        expect(below).toContain(true);
      }
    }
  });
});

describe('beacons on buildings', () => {
  it('come in every kind, picked by the name of the repo', () => {
    const kinds = popular(names).map((b) => beaconKind(b.seed));
    expect(new Set(kinds)).toEqual(new Set(BEACON_KINDS));
    expect(popular([...names].reverse()).map((b) => beaconKind(b.seed))).toEqual(kinds);
  });

  it('look the same every time', () => {
    for (const building of popular(names.slice(0, 10))) {
      const [a, b] = [drawBuilding(building, createTestCanvas), drawBuilding(building, createTestCanvas)];
      expect(changedPixels(a.sprite.canvas, b.sprite.canvas)).toBe(0);
      expect(a.lamps).toEqual(b.lamps);
    }
  });

  it('have their lamps where the picture shows them, each with a glow', () => {
    for (const building of popular(names)) {
      const { sprite, lamps, glows } = drawBuilding(building, createTestCanvas);
      expect(lamps.length).toBeGreaterThan(0);
      for (const lamp of lamps) expect(pixelAt(sprite.canvas, lamp.x - sprite.x, lamp.y - sprite.y + lamp.h - 1)).toBe(BEACON.on);
      expect(glows.filter((glow) => glow.pulse?.kind === 'beacon')).toHaveLength(lamps.length);
    }
  });

  it('are only for repos with 1000 stars or more', () => {
    const [building] = popular(['repo']);
    expect(drawBuilding({ ...building, rooftop: 'billboard' }, createTestCanvas).lamps).toEqual([]);
  });
});
