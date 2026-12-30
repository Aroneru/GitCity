import { describe, expect, it } from 'vitest';
import { BEACON_RHYTHMS, beaconLevel, neonLevel, noise, windowFlipped } from './animation';

/** Share of `samples` evenly spaced times in [0, span) for which `test` holds. */
function share(test: (t: number) => boolean, span = 600, samples = 6000): number {
  let hits = 0;
  for (let i = 0; i < samples; i++) if (test((i / samples) * span)) hits++;
  return hits / samples;
}

describe('noise', () => {
  it('is deterministic and stays in [0, 1)', () => {
    for (let n = 0; n < 500; n++) {
      const value = noise(42, n);
      expect(value).toBe(noise(42, n));
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
    expect(noise(1, 5)).not.toBe(noise(2, 5));
  });
});

describe('neonLevel', () => {
  it('keeps steady signs fully lit', () => {
    expect(share((t) => neonLevel(7, 'steady', t) === 1)).toBe(1);
  });

  it('lets flickery signs stutter only briefly', () => {
    const lit = share((t) => neonLevel(7, 'flickery', t) === 1);
    expect(lit).toBeGreaterThan(0.95);
    expect(lit).toBeLessThan(1);
  });

  it('keeps broken signs dark for long spells, with some sputtering', () => {
    const lit = share((t) => neonLevel(7, 'broken', t) > 0);
    expect(lit).toBeGreaterThan(0.15);
    expect(lit).toBeLessThan(0.6);
  });

  it('gives every sign its own rhythm', () => {
    const pattern = (seed: number) => Array.from({ length: 200 }, (_, i) => neonLevel(seed, 'broken', i * 0.1)).join();
    expect(pattern(1)).not.toBe(pattern(2));
    expect(pattern(1)).toBe(pattern(1));
  });
});

describe('beaconLevel', () => {
  /** A lamp's levels over half a minute, 50 times a second. */
  const levels = (rhythm: (typeof BEACON_RHYTHMS)[number], { seed = 3, turn = 0 } = {}) =>
    Array.from({ length: 1500 }, (_, i) => beaconLevel({ seed, rhythm, turn }, i / 50));

  it('blinks on for a bit under half of each cycle', () => {
    const on = share((t) => beaconLevel({ seed: 3, rhythm: 'blink', turn: 0 }, t) > 0.5, 140, 14000);
    expect(on).toBeGreaterThan(0.35);
    expect(on).toBeLessThan(0.45);
  });

  it.each(BEACON_RHYTHMS)('goes fully dark and fully bright in every rhythm: %s', (rhythm) => {
    expect(Math.min(...levels(rhythm))).toBe(0);
    expect(Math.max(...levels(rhythm))).toBe(1);
  });

  it.each(BEACON_RHYTHMS)('never flashes more than three times a second, which can cause seizures: %s', (rhythm) => {
    const lit = levels(rhythm).map((level) => level > 0.5);
    const flashes = lit.map((on, i) => (on && !lit[i - 1] ? 1 : 0) as number);
    for (let i = 0; i + 50 <= flashes.length; i++) {
      expect(flashes.slice(i, i + 50).reduce((sum, n) => sum + n)).toBeLessThanOrEqual(3);
    }
  });

  it('swells and fades gradually when it breathes', () => {
    const steps = levels('breathe').map((level, i, all) => Math.abs(level - (all[i - 1] ?? level)));
    expect(Math.max(...steps)).toBeLessThan(0.1);
  });

  it('passes the light from lamp to lamp in a chase, one at a time', () => {
    const lamps = [0, 0.25, 0.5].map((turn) => levels('chase', { turn }));
    const order: number[] = [];
    for (let i = 0; i < 1500; i++) {
      const lit = lamps.flatMap((lamp, n) => (lamp[i] > 0.5 ? [n] : []));
      expect(lit.length).toBeLessThanOrEqual(1);
      if (lit.length === 1 && order.at(-1) !== lit[0]) order.push(lit[0]);
    }
    expect(order.length).toBeGreaterThan(9);
    order.forEach((lamp, i) => expect(lamp).toBe((order[0] + i) % 3));
  });

  it('gives every building its own moment', () => {
    expect(levels('blink', { seed: 1 }).join()).not.toBe(levels('blink', { seed: 2 }).join());
  });
});

describe('windowFlipped', () => {
  it('flips only a few windows at a time', () => {
    let flipped = 0;
    const windows = 4000;
    for (let seed = 0; seed < windows; seed++) if (windowFlipped(seed * 7919, 123.4)) flipped++;
    expect(flipped / windows).toBeGreaterThan(0.03);
    expect(flipped / windows).toBeLessThan(0.1);
  });
});
