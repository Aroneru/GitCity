import { describe, expect, it } from 'vitest';
import { generateCity } from '../city/layout';
import { makeRepo, makeSnapshot } from '../city/test-helpers';
import { createDemoSnapshot } from '../mock/demo';
import { populateStreet, whereabouts, type Passerby } from './street-life';

const demo = generateCity(createDemoSnapshot());
const life = populateStreet(demo);
const walkers = [...life.walkers.far, ...life.walkers.near];
const cyclists = [...life.cyclists.far, ...life.cyclists.near];
const everyone = [...walkers, ...cyclists];

/** How many of `people` are within a view `width` wide, starting at `left`, at time `t`. */
function countInView(people: Passerby[], left: number, width: number, t: number): number {
  return people.filter((person) => {
    const { x } = whereabouts(life, person, t);
    return x >= left && x < left + width;
  }).length;
}

describe('populateStreet', () => {
  it('puts the same people in the same city', () => {
    expect(populateStreet(generateCity(createDemoSnapshot()))).toEqual(life);
  });

  it('puts different people in a different city', () => {
    expect(populateStreet({ ...demo, seed: demo.seed + 1 })).not.toEqual(life);
  });

  it('keeps people spread out along the street, however long the night', () => {
    const view = 360;
    let fewest = Infinity;
    let most = 0;
    for (let t = 0; t < 3 * 3600; t += 293) {
      for (let left = 0; left + view <= demo.width; left += 60) {
        const count = countInView(walkers, left, view, t);
        fewest = Math.min(fewest, count);
        most = Math.max(most, count);
      }
    }
    expect(fewest).toBeGreaterThanOrEqual(1);
    expect(most).toBeLessThanOrEqual(11);
  });

  it('dresses them differently', () => {
    expect(new Set(walkers.map((walker) => walker.outfit)).size).toBeGreaterThanOrEqual(4);
    expect(new Set(walkers.map((walker) => walker.umbrella)).size).toBeGreaterThanOrEqual(3);
  });

  it('has more office workers than dog walkers out this late', () => {
    const outfits = Array.from({ length: 30 }, (_, seed) => populateStreet({ ...demo, seed }))
      .flatMap((street) => [...street.walkers.far, ...street.walkers.near])
      .map((walker) => walker.outfit);
    const share = (outfit: string) => outfits.filter((other) => other === outfit).length / outfits.length;
    expect(share('office')).toBeGreaterThan(0.2);
    expect(share('elder')).toBeGreaterThan(0.02);
    expect(share('elder')).toBeLessThan(0.12);
  });

  it('has cyclists keep left, like the cars', () => {
    expect(new Set(life.cyclists.far.map((cyclist) => cyclist.dir))).toEqual(new Set([1]));
    expect(new Set(life.cyclists.near.map((cyclist) => cyclist.dir))).toEqual(new Set([-1]));
  });

  it('brings people and cyclists to an empty lot, too', () => {
    const empty = populateStreet(generateCity(makeSnapshot([])));
    expect(empty.walkers.far.length).toBeGreaterThan(0);
    expect(empty.cyclists.near.length).toBeGreaterThan(0);
  });
});

describe('whereabouts', () => {
  it('starts everyone where they were placed', () => {
    expect.hasAssertions();
    for (const person of everyone) expect(whereabouts(life, person, 0).x).toBeCloseTo(person.x);
  });

  it('keeps everyone on the street all night', () => {
    expect.hasAssertions();
    for (const person of everyone) {
      const places = Array.from({ length: 48 }, (_, i) => whereabouts(life, person, i * 611).x);
      expect(Math.min(...places)).toBeGreaterThanOrEqual(life.left);
      expect(Math.max(...places)).toBeLessThan(life.left + life.length);
    }
  });

  it('only ever moves people forward, at their own pace', () => {
    expect.hasAssertions();
    const dt = 0.1;
    for (const person of everyone) {
      const steps = Array.from({ length: 1200 }, (_, i) => {
        const step = (whereabouts(life, person, (i + 1) * dt).x - whereabouts(life, person, i * dt).x) * person.dir;
        return step < -life.length / 2 ? step + life.length : step; // came round again at the far end of the loop
      });
      expect(Math.min(...steps)).toBeGreaterThanOrEqual(-1e-6);
      expect(Math.max(...steps)).toBeLessThanOrEqual(person.speed * dt + 1e-6);
    }
  });

  it('comes round again out of sight, even on the widest screens', () => {
    for (const city of [demo, generateCity(makeSnapshot([makeRepo({ name: 'solo' })])), generateCity(makeSnapshot([]))]) {
      const { left, length } = populateStreet(city);
      // Zoomed all the way out, a small city sits in the middle of the screen with street on both sides.
      const beside = Math.max(0, (5120 - city.width) / 2);
      expect(left).toBeLessThan(-beside - 20);
      expect(left + length).toBeGreaterThan(city.width + beside + 20);
    }
  });

  it('lets a few people stop for a moment, standing still', () => {
    let stopped = 0;
    let samples = 0;
    for (const walker of walkers) {
      for (let t = 0; t < 600; t += 1.7) {
        const now = whereabouts(life, walker, t);
        samples++;
        if (!now.stopped) continue;
        stopped++;
        const justAfter = whereabouts(life, walker, t + 0.01);
        if (justAfter.stopped) expect(justAfter.x).toBe(now.x);
      }
    }
    expect(stopped / samples).toBeGreaterThan(0.02);
    expect(stopped / samples).toBeLessThan(0.2);
  });
});

describe('cyclists', () => {
  /** The longest anyone looking at one spot waits between cyclists, in seconds. */
  function longestWait(viewWidth: number): number {
    let longest = 0;
    for (let left = 0; left + viewWidth <= demo.width; left += 97) {
      let wait = 0;
      for (let t = 0; t < 900; t += 0.5) {
        wait = countInView(cyclists, left, viewWidth, t) > 0 ? 0 : wait + 0.5;
        longest = Math.max(longest, wait);
      }
    }
    return longest;
  }

  it('pass by often enough to notice on a phone', () => {
    expect(longestWait(195)).toBeLessThanOrEqual(45);
  });

  it('are nearly always somewhere on a desktop screen', () => {
    expect(longestWait(720)).toBeLessThanOrEqual(20);
  });

  it('never ride through each other', () => {
    expect.hasAssertions();
    for (const lane of [life.cyclists.far, life.cyclists.near]) {
      for (let t = 0; t < 3600; t += 97) {
        const xs = lane.map((cyclist) => whereabouts(life, cyclist, t).x).sort((a, b) => a - b);
        for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThan(200);
      }
    }
  });
});
