import { describe, expect, it } from 'vitest';
import { STREET_DEPTH } from '../city/geometry';
import { generateCity } from '../city/layout';
import { createDemoSnapshot } from '../mock/demo';
import { beaconLevel } from './animation';
import { clampCamera, viewSize, worldBounds, zoomLimits } from './camera';
import { createSurface, type View } from './canvas';
import { drawFrame, drawFrameGlows, type Actors, type FrameState } from './frame';
import { reflectionScratch } from './layers/weather';
import { BEACON, PEOPLE, SKY, STREET_COLORS } from './palette';
import { buildScene, type Scene } from './scene';
import { whereabouts, type Cyclist, type Passerby, type Walker } from './street-life';
import { blankAtlas, changedPixels, createTestCanvas, isOpaque, pixelAt } from './test-canvas';

const demo = createDemoSnapshot();
const layout = generateCity({ ...demo, repos: demo.repos.slice(0, 12) });
const scene = buildScene(layout, { atlas: blankAtlas, createCanvas: createTestCanvas });
const nobody: Scene = { ...scene, life: { ...scene.life, walkers: { far: [], near: [] }, cyclists: { far: [], near: [] } } };
/** Stands in for a glow, to switch it off. */
const dark = createTestCanvas(1, 1);

function draw(view: View, frame: Partial<FrameState> = {}, from: Scene = scene): HTMLCanvasElement {
  const state: FrameState = { time: 0, animate: true, rain: false, ...frame };
  const target = createSurface(createTestCanvas, view.w, view.h);
  drawFrame(target, from, view, state, undefined, state.rain ? reflectionScratch(null, view, createTestCanvas) : null);
  return target.canvas;
}

/** A dry frame with its glows on top, like the finished picture. */
function drawLit(view: View, from: Scene = scene, actors?: Actors): HTMLCanvasElement {
  const state: FrameState = { time: 0, animate: true, rain: false };
  const target = createSurface(createTestCanvas, view.w, view.h);
  drawFrame(target, from, view, state, actors);
  drawFrameGlows(target.ctx, createSurface(createTestCanvas, view.w, view.h), from, view, 1, state, actors);
  return target.canvas;
}

describe('people on the street', () => {
  const { life } = scene;
  const walkers = [...life.walkers.far, ...life.walkers.near];
  const cyclists = [...life.cyclists.far, ...life.cyclists.near];
  /** The whole loop everyone follows, from above their heads down to the curb. */
  const street: View = { x: life.left - 20, y: -20, w: life.length + 40, h: 68 };

  /** How many pixels of `color` there are around someone at time `t`. */
  function pixelsAround(frame: HTMLCanvasElement, person: Passerby, t: number, color: string): number {
    const cx = Math.round(whereabouts(life, person, t).x - street.x);
    let count = 0;
    for (let y = person.base - 19; y < person.base; y++) {
      for (let x = cx - 9; x < cx + 9; x++) {
        if (y >= street.y && pixelAt(frame, x, y - street.y) === color) count++;
      }
    }
    return count;
  }

  it.each([0, 23.4, 600])('shows every cyclist, %s seconds in', (time) => {
    const frame = draw(street, { time });
    expect.hasAssertions();
    for (const cyclist of cyclists) {
      const { top, frame: bike } = PEOPLE.riders[cyclist.rider];
      expect(pixelsAround(frame, cyclist, time, top)).toBeGreaterThan(6);
      expect(pixelsAround(frame, cyclist, time, bike)).toBeGreaterThan(6);
    }
  });

  it.each([0, 23.4, 600])('shows nearly every walker, %s seconds in', (time) => {
    const frame = draw(street, { time });
    // Someone may be passing behind a pole or another person.
    const seen = walkers.filter((walker) => pixelsAround(frame, walker, time, PEOPLE.outfits[walker.outfit].top) > 4);
    expect(seen.length / walkers.length).toBeGreaterThan(0.85);
  });

  it('puts umbrellas up when it rains', () => {
    const underUmbrella = (rain: boolean) => {
      const frame = draw(street, { rain });
      return [...walkers, ...cyclists].filter((person) => pixelsAround(frame, person, 0, PEOPLE.umbrellas[person.umbrella].rim) > 4).length;
    };
    expect(underUmbrella(false)).toBe(0);
    expect(underUmbrella(true) / (walkers.length + cyclists.length)).toBeGreaterThan(0.85);
  });

  it('holds everyone still when animation is off', () => {
    const still = draw(street, { animate: false, time: 0 });
    const later = draw(street, { animate: false, time: 45 });
    expect(changedPixels(later, still)).toBe(0);
    expect(changedPixels(draw(street, { time: 45 }), still)).toBeGreaterThan(1000);
    expect(pixelsAround(still, cyclists[0], 0, PEOPLE.riders[cyclists[0].rider].top)).toBeGreaterThan(6);
  });
});

describe('people in front of a light', () => {
  const shop = layout.fixtures.find((fixture) => fixture.kind === 'konbini')!;
  const still = { dir: 1, speed: 0, pause: null, umbrella: 'clear' } as const;
  const walker: Walker = { ...still, x: shop.x + 20, base: 7, outfit: 'office' };
  const cyclist: Cyclist = { ...still, x: shop.x + 45, base: 13, rider: 'red' };
  const view: View = { x: shop.x, y: -30, w: shop.width, h: 60 };

  it.each([
    ['walker', { walkers: { far: [walker], near: [] } }],
    ['cyclist', { cyclists: { far: [cyclist], near: [] } }],
  ])('block it: a shop glows around a %s, not through them', (_, passing) => {
    const passerby: Scene = { ...nobody, life: { ...nobody.life, ...passing }, people: { ...scene.people, bikeGlow: { right: dark, left: dark } } };
    const [street, litStreet] = [draw(view, {}, nobody), drawLit(view, nobody)];
    const [person, litPerson] = [draw(view, {}, passerby), drawLit(view, passerby)];
    let inFront = 0;
    let shoneThrough = 0;
    let lostAround = 0;
    for (let y = 0; y < view.h; y++) {
      for (let x = 0; x < view.w; x++) {
        const lit = pixelAt(litStreet, x, y) !== pixelAt(street, x, y);
        if (pixelAt(person, x, y) === pixelAt(street, x, y)) {
          if (pixelAt(litPerson, x, y) !== pixelAt(litStreet, x, y)) lostAround++;
        } else if (lit) {
          inFront++;
          if (pixelAt(litPerson, x, y) !== pixelAt(person, x, y)) shoneThrough++;
        }
      }
    }
    expect(inFront).toBeGreaterThan(50);
    expect(shoneThrough).toBe(0);
    expect(lostAround).toBe(0);
  });
});

describe('a rainy night', () => {
  it('mirrors what stands on the wet street without washing over it', () => {
    const view: View = { x: 0, y: -100, w: layout.width, h: 148 };
    const frame = draw(view, { rain: true });
    let same = 0;
    let total = 0;
    for (const sprite of [...scene.props, ...scene.poles]) {
      for (let y = Math.max(0, -sprite.y); y < sprite.canvas.height; y++) {
        for (let x = 0; x < sprite.canvas.width; x++) {
          if (!isOpaque(sprite.canvas, x, y)) continue;
          total++;
          if (pixelAt(frame, sprite.x + x - view.x, sprite.y + y - view.y) === pixelAt(sprite.canvas, x, y)) same++;
        }
      }
    }
    expect(total).toBeGreaterThan(100);
    // A few pixels are behind raindrops or someone passing by.
    expect(same / total).toBeGreaterThan(0.85);
  });
});

describe('lights behind the city', () => {
  const tower = layout.buildings.reduce((best, b) => (b.height > best.height ? b : best));
  const facade = (view: View) => ({ x: tower.x - view.x, y: -tower.height - view.y, w: tower.width, h: tower.height });

  it('keeps moonlight in the sky, behind the buildings', () => {
    const moonless = { ...scene, sky: { ...scene.sky, moonGlow: dark } };
    // The moon sits at 76% of the view's width, near its top: here, right behind the tower.
    const behind: View = { x: Math.round(tower.x + tower.width / 2 - 304), y: -tower.height, w: 400, h: 120 };
    expect(changedPixels(drawLit(behind), drawLit(behind, moonless), facade(behind))).toBe(0);

    const open: View = { ...behind, y: -tower.height - 400 };
    expect(changedPixels(drawLit(open), drawLit(open, moonless))).toBeGreaterThan(1000);
  });

  it('keeps the train’s lights on the railway, behind the buildings', () => {
    const lightless = { ...scene, train: { ...scene.train, glowRight: dark, glowLeft: dark } };
    const view: View = { x: Math.round(tower.x + tower.width / 2 - 200), y: -160, w: 400, h: 160 };
    expect(tower.height).toBeGreaterThan(120);
    // The train rides in the background's own coordinates, which move at 0.7 of the street's.
    const actors: Actors = { train: { x: view.x * 0.7 + 90, dir: 1 }, vehicles: [] };
    expect(changedPixels(drawLit(view, scene, actors), drawLit(view, lightless, actors), facade(view))).toBe(0);
    expect(changedPixels(drawLit(view, scene, actors), drawLit(view, lightless, actors))).toBeGreaterThan(100);
  });
});

describe('red beacons', () => {
  const lamp = scene.lamps[0];
  const around: View = { x: lamp.x - 20, y: lamp.y - 20, w: 40, h: 40 };
  /** The lamp's color, and how much light it adds around it, at time `t`. */
  const look = (time: number, animate = true) => {
    const dry = { time, animate, rain: false };
    const target = createSurface(createTestCanvas, around.w, around.h);
    drawFrame(target, nobody, around, dry);
    const color = pixelAt(target.canvas, lamp.x - around.x, lamp.y - around.y + lamp.h - 1);
    const unlit = pixelAt(target.canvas, lamp.x - around.x - 2, lamp.y - around.y);
    drawFrameGlows(target.ctx, createSurface(createTestCanvas, around.w, around.h), nobody, around, 1, dry);
    return { color, glows: pixelAt(target.canvas, lamp.x - around.x - 2, lamp.y - around.y) !== unlit };
  };
  const when = (level: number) => Array.from({ length: 1000 }, (_, i) => i / 50).find((t) => beaconLevel(lamp, t) === level)!;

  it('go dark and light up again, and their glow with them', () => {
    expect(look(when(0))).toEqual({ color: BEACON.off, glows: false });
    expect(look(when(1))).toEqual({ color: BEACON.on, glows: true });
  });

  it('stay lit when animation is off', () => {
    expect(look(when(0), false)).toEqual({ color: BEACON.on, glows: true });
  });
});

describe('the road', () => {
  it('runs off both edges of the widest screens, even past an empty lot', () => {
    const lot = generateCity({ ...demo, repos: [] });
    const quiet: Scene = { ...buildScene(lot, { atlas: blankAtlas, createCanvas: createTestCanvas }), life: nobody.life };
    const screen = { width: 5120, height: 1440, dpr: 1 };
    const camera = clampCamera({ x: 0, y: 0, scale: zoomLimits(screen.dpr).min }, screen, worldBounds(lot));
    const { w } = viewSize(screen, camera.scale);
    const frame = draw({ x: Math.round(camera.x), y: 0, w, h: STREET_DEPTH }, {}, quiet);
    const edgeLine = 12; // The unbroken line along the far side of the road.
    expect([0, w / 2, w - 1].map((x) => pixelAt(frame, x, edgeLine))).toEqual(Array(3).fill(STREET_COLORS.line));
  });
});

describe('the night sky', () => {
  it('has stars all the way up, however far out the view is', () => {
    const view: View = { x: 0, y: -1300, w: 512, h: 1348 };
    const frame = draw(view);
    const stars = new Set<string>([SKY.star, SKY.starDim, SKY.starBright]);
    const starsBetween = (top: number, bottom: number) => {
      let count = 0;
      for (let y = top - view.y; y < bottom - view.y; y++) for (let x = 0; x < view.w; x++) if (stars.has(pixelAt(frame, x, y))) count++;
      return count;
    };
    const justBelow = starsBetween(-420, -350);
    for (let top = -1300; top < -420; top += 80) {
      expect(starsBetween(top, top + 70)).toBeGreaterThan(justBelow * 0.3);
      expect(starsBetween(top, top + 70)).toBeLessThan(justBelow * 2);
    }
  });
});
