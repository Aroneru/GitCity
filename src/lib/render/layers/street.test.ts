import { describe, expect, it } from 'vitest';
import { STREET } from '../../city/geometry';
import { generateCity } from '../../city/layout';
import { makeRepo, makeSnapshot } from '../../city/test-helpers';
import { STREET_COLORS as C } from '../palette';
import { changedPixels, createTestCanvas, isOpaque, pixelAt } from '../test-canvas';
import { buildStreet } from './street';

const city = generateCity(makeSnapshot(Array.from({ length: 90 }, (_, i) => makeRepo({ name: `repo-${i}`, commitCount: (i * 37) % 900 }))));
const street = buildStreet(city, [], createTestCanvas);

describe('side streets', () => {
  it('are found all along a long street', () => {
    expect(city.crossings.length).toBeGreaterThan(4);
    expect(street.sideStreets).toHaveLength(city.crossings.length);
  });

  it('run back to a row of buildings, without the background showing through anywhere', () => {
    street.sideStreets.forEach((sprite, i) => {
      const { x: left, width } = city.crossings[i];
      let holes = 0;
      for (let y = -48; y < 0; y++) {
        for (let x = left; x < left + width; x++) if (!isOpaque(sprite.canvas, x - sprite.x, y - sprite.y)) holes++;
      }
      expect(holes).toBe(0);
    });
  });

  it('look different from one crossing to the next, but the same on every visit', () => {
    const again = buildStreet(city, [], createTestCanvas).sideStreets;
    street.sideStreets.forEach((sprite, i) => {
      expect(changedPixels(sprite.canvas, again[i].canvas)).toBe(0);
      if (i > 0) expect(changedPixels(sprite.canvas, street.sideStreets[i - 1].canvas)).toBeGreaterThan(100);
    });
  });

  it('open onto the main road, with a crosswalk for people passing by', () => {
    const edgeLine = STREET.sidewalk + 2;
    const at = (x: number, y: number) => pixelAt(street.canvas, x - street.left, y);
    for (const { x, width } of city.crossings) {
      expect(at(x - 4, edgeLine)).toBe(C.line);
      expect(at(x + width + 4, edgeLine)).toBe(C.line);
      const sidewalk = Array.from({ length: width }, (_, i) => at(x + i, 4));
      const mouth = Array.from({ length: width - 12 }, (_, i) => at(x + 6 + i, edgeLine));
      expect(mouth).not.toContain(C.line);
      expect(sidewalk.filter((color) => color === C.crosswalk || color === C.crosswalkWorn).length).toBeGreaterThan(width / 4);
    }
  });

  it('interrupt the dashes down the middle of the road, without cutting one short', () => {
    const row = Array.from({ length: city.width }, (_, x) => (pixelAt(street.canvas, x - street.left, STREET.sidewalk + 14) === C.lineBright ? '-' : ' ')).join('');
    for (const { x, width } of city.crossings) expect(row.slice(x, x + width).trim()).toBe('');
    // The first and last may run off the edge of this stretch of road.
    const dashes = row.trim().split(/ +/).slice(1, -1);
    expect(dashes.length).toBeGreaterThan(50);
    expect(new Set(dashes)).toEqual(new Set(['-'.repeat(8)]));
  });
});
