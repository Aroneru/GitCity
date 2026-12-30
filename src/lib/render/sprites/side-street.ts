import type { Rng } from '../../city/seed';
import type { Span } from '../../city/types';
import { createSurface, type CanvasFactory, type Glow, type Sprite } from '../canvas';
import { disc, dither, hline, lightPool, px, rect, vline } from '../draw';
import { rectGlow } from '../glow';
import { BACK_STREET as B, LANTERN, NOREN, PROPS, SHRINE, STREET_COLORS as C, WOOD } from '../palette';

/**
 * A side street, looking down it from across the main road. Like everything
 * else it is seen straight on and a little from above, so the lane runs
 * straight up the picture until it meets a quiet back street. The buildings
 * there are a step smaller, darker and plainer than the front row, which
 * makes them look further away.
 */

export interface SideStreetArt {
  sprite: Sprite;
  glows: Glow[];
}

type Ctx = CanvasRenderingContext2D;

/** How far the lane runs before it meets the back street. */
const LANE = 24;
/** The back street's own road and sidewalk, at the top of the lane. */
const BACK_ROAD = 11;
/** The back street goes on a little behind the buildings next to the crossing. */
const WING = 14;
const TALLEST = 64;
const FLOOR = 8;
const GROUND_FLOOR = 13;
/** Sidewalk along both sides of the lane. */
const VERGE = 3;

interface Scene {
  ctx: Ctx;
  rng: Rng;
  /** Where the back street's buildings meet the ground. */
  base: number;
  /** The middle of the lane. */
  center: number;
  glow(x: number, y: number, w: number, h: number, color: string, radius: number, alpha: number): void;
}

export function drawSideStreet(crossing: Span, rng: Rng, createCanvas: CanvasFactory): SideStreetArt {
  const w = crossing.width + WING * 2;
  const { canvas, ctx } = createSurface(createCanvas, w, TALLEST + LANE);
  const sprite = { canvas, x: crossing.x - WING, y: -canvas.height };
  const glows: Glow[] = [];
  const scene: Scene = {
    ctx,
    rng,
    base: TALLEST,
    center: w / 2,
    glow: (x, y, gw, gh, color, radius, alpha) => {
      glows.push(rectGlow({ x: sprite.x + x, y: sprite.y + y }, gw, gh, color, radius, alpha, createCanvas));
    },
  };

  drawGround(scene, w);
  // Something with its lights on at the end of the lane, between darker neighbours.
  const left = WING + rng.int(5, 9);
  const right = w - WING - rng.int(5, 9);
  drawFlats(scene, 0, left);
  drawFlats(scene, right, w - right);
  rng.pick([drawBar, drawVendingCorner, drawShrineGate])(scene, left, right - left);
  return { sprite, glows };
}

function drawGround({ ctx, base }: Scene, w: number): void {
  const bottom = base + LANE;
  rect(ctx, 0, base, w, LANE, C.road);
  dither(ctx, 0, base, w, LANE, C.roadGrain, 0.1);
  dither(ctx, 0, base, w, BACK_ROAD, C.sideStreet, 0.5);
  // The far side of the back street.
  rect(ctx, 0, base, w, 2, C.sidewalk);
  hline(ctx, 0, base + 2, w, C.curbShade);
  // Sidewalks on both sides of the lane, with rounded corners.
  const corner = base + BACK_ROAD;
  for (const [x, vergeW, curbX, inner] of [
    [0, WING + VERGE, WING + VERGE - 1, -1],
    [w - WING - VERGE, WING + VERGE, w - WING - VERGE, 1],
  ]) {
    rect(ctx, x, corner, vergeW, bottom - corner, C.sidewalk);
    hline(ctx, x, corner, vergeW, C.curb);
    vline(ctx, curbX, corner, bottom - corner, C.curb);
    px(ctx, curbX, corner, C.road);
    px(ctx, curbX + inner, corner + 1, C.curb);
  }
  // Drivers wait here for the main road, keeping left: on the right as they face us.
  const center = Math.floor(w / 2);
  rect(ctx, center + 1, bottom - 3, w - WING - VERGE - center - 3, 2, C.crosswalkWorn);
}

/** An apartment block with a few lights still on. */
function drawFlats({ ctx, rng, base }: Scene, x: number, w: number): void {
  const wall = rng.pick(B.walls);
  const floors = rng.int(3, 5);
  const top = base - GROUND_FLOOR - floors * FLOOR - 3;
  rect(ctx, x, top, w, base - top, wall.base);
  vline(ctx, x, top, base - top, wall.shade);
  vline(ctx, x + w - 1, top, base - top, wall.light);
  rect(ctx, x, top, w, 2, wall.trim);
  for (let floor = 0; floor < floors; floor++) {
    const y = top + 3 + floor * FLOOR;
    for (let wx = x + 2; wx + 3 <= x + w - 1; wx += 5) {
      const lit = rng.chance(0.3);
      rect(ctx, wx, y + 1, 3, 4, lit ? rng.pick([B.warm, B.warm, B.cool]) : B.dark);
      if (lit) hline(ctx, wx, y + 4, 3, B.warmLo);
    }
    hline(ctx, x + 1, y + 6, w - 2, wall.shade);
  }
  rect(ctx, x + 1, base - GROUND_FLOOR + 2, w - 2, GROUND_FLOOR - 2, wall.shade);
  hline(ctx, x, base - 1, w, B.dark);
}

/** Two wooden floors under a tiled roof. */
function drawTimberHouse({ ctx, rng, base, glow }: Scene, x: number, w: number): void {
  const top = base - GROUND_FLOOR - 11;
  rect(ctx, x, top, w, base - top, WOOD.shade);
  rect(ctx, x, top, w, 11, WOOD.plaster);
  vline(ctx, x, top, base - top, WOOD.dark);
  vline(ctx, x + w - 1, top, base - top, WOOD.dark);
  // Roof and eave.
  for (let row = 0; row < 5; row++) hline(ctx, x + 3 - row, top - 5 + row, w - 6 + row * 2, row % 2 ? WOOD.tile : WOOD.tileHi);
  rect(ctx, x - 1, base - GROUND_FLOOR - 1, w + 2, 2, WOOD.tile);
  hline(ctx, x - 1, base - GROUND_FLOOR - 1, w + 2, WOOD.tileHi);
  // Someone is still up.
  const winX = x + Math.floor(w / 2) - 5;
  const lit = rng.chance(0.65);
  rect(ctx, winX - 1, top + 2, 12, 6, WOOD.dark);
  rect(ctx, winX, top + 3, 10, 4, lit ? B.warm : B.dark);
  for (const bar of [3, 6]) vline(ctx, winX + bar, top + 3, 4, WOOD.dark);
  if (lit) glow(winX, top + 3, 10, 4, B.warm, 2, 0.25);
}

/** A tiny bar: a lit door behind a noren, and a red lantern. */
function drawBar(scene: Scene, x: number, w: number): void {
  const { ctx, rng, base, center, glow } = scene;
  const doorW = 12;
  const doorX = center - doorW / 2;
  lightPool(ctx, doorX + doorW / 2, base + 1, 19, 13, C.poolWarm, 0.9);
  lightPool(ctx, doorX + doorW / 2, base, 10, 7, C.poolWarmHi, 0.8);
  drawTimberHouse(scene, x, w);
  const top = base - 11;
  rect(ctx, doorX - 1, top, doorW + 2, 11, WOOD.dark);
  rect(ctx, doorX, top + 1, doorW, 10, WOOD.paper);
  hline(ctx, doorX, base - 2, doorW, WOOD.paperHi);
  for (let bar = 3; bar < doorW; bar += 3) vline(ctx, doorX + bar, top + 1, 10, WOOD.light);
  const noren = rng.pick(NOREN);
  rect(ctx, doorX, top + 1, doorW, 4, noren.cloth);
  hline(ctx, doorX, top + 1, doorW, noren.hi);
  for (let slit = 3; slit < doorW; slit += 4) vline(ctx, doorX + slit, top + 3, 2, WOOD.dark);
  glow(doorX, top + 1, doorW, 10, B.warm, 4, 0.4);
  const side = rng.pick([-1, 1]);
  const lanternX = side < 0 ? doorX - 5 : doorX + doorW + 1;
  rect(ctx, lanternX, top + 2, 4, 5, LANTERN.body);
  hline(ctx, lanternX + 1, top + 1, 2, LANTERN.cap);
  hline(ctx, lanternX + 1, top + 7, 2, LANTERN.cap);
  vline(ctx, lanternX + 2, top + 3, 2, LANTERN.hi);
  glow(lanternX, top + 2, 4, 5, LANTERN.glow, 3, 0.7);
  drawMirror(scene, -side);
}

/** A closed shop whose vending machines are the only light. */
function drawVendingCorner(scene: Scene, x: number, w: number): void {
  const { ctx, rng, base, center, glow } = scene;
  const side = rng.pick([-1, 1]);
  const machines = 2;
  const first = side < 0 ? center - 14 : center - 3;
  lightPool(ctx, first + 9, base + 1, 19, 12, C.poolCool, 0.9);
  lightPool(ctx, first + 9, base, 11, 6, C.poolCoolHi, 0.8);
  drawTimberHouse(scene, x, w);
  rect(ctx, x + 2, base - 10, w - 4, 10, B.shutter);
  for (let y = base - 9; y < base; y += 2) hline(ctx, x + 2, y, w - 4, B.shutterLine);
  for (let i = 0; i < machines; i++) {
    const mx = first + i * 9;
    const color = rng.pick(PROPS.vending);
    rect(ctx, mx, base - 14, 8, 15, color.body);
    vline(ctx, mx + 7, base - 14, 15, color.shade);
    rect(ctx, mx + 1, base - 12, 6, 7, PROPS.vendingPanel);
    for (const y of [base - 11, base - 8]) for (let d = 2; d < 7; d += 2) px(ctx, mx + d, y, rng.pick(B.drinks));
    rect(ctx, mx + 1, base - 3, 5, 2, B.dark);
    glow(mx + 1, base - 12, 6, 7, PROPS.vendingPanel, 3, 0.5);
  }
  drawMirror(scene, -side);
}

/** Steps up to a small shrine among trees, behind its red gate. */
function drawShrineGate({ ctx, rng, base, center, glow }: Scene, x: number, w: number): void {
  lightPool(ctx, center, base + 1, 17, 9, C.poolWarm, 0.7);
  rect(ctx, x, base - 30, w, 30, SHRINE.tree);
  for (const at of [x + 5, center, x + w - 6]) {
    const cx = Math.round(at) + rng.int(-1, 1);
    const cy = base - 28 - rng.int(0, 7);
    disc(ctx, cx, cy, 9, SHRINE.tree);
    dither(ctx, cx - 6, cy - 6, 9, 9, SHRINE.treeMid, 0.35);
    dither(ctx, cx - 5, cy - 6, 5, 5, SHRINE.treeHi, 0.25);
  }
  // The shrine itself, at the top of the steps.
  rect(ctx, center - 6, base - 18, 12, 11, SHRINE.shrineWood);
  rect(ctx, center - 8, base - 21, 16, 3, SHRINE.shrineRoof);
  rect(ctx, center - 2, base - 15, 4, 5, SHRINE.light);
  glow(center - 2, base - 15, 4, 5, SHRINE.light, 3, 0.45);
  for (let step = 0; step < 4; step++) {
    rect(ctx, center - 5 - step, base - 8 + step * 2, 10 + step * 2, 1, SHRINE.stoneHi);
    rect(ctx, center - 5 - step, base - 7 + step * 2, 10 + step * 2, 1, SHRINE.stoneShade);
  }
  // The gate.
  for (const post of [center - 10, center + 8]) {
    rect(ctx, post, base - 20, 2, 21, SHRINE.torii);
    vline(ctx, post + 1, base - 20, 21, SHRINE.toriiShade);
  }
  rect(ctx, center - 14, base - 23, 28, 1, SHRINE.kasagi);
  rect(ctx, center - 13, base - 22, 26, 2, SHRINE.torii);
  rect(ctx, center - 11, base - 17, 22, 1, SHRINE.torii);
  // Stone lanterns on both sides.
  for (const lantern of [center - 16, center + 13]) {
    rect(ctx, lantern, base - 8, 3, 1, SHRINE.stoneHi);
    rect(ctx, lantern, base - 7, 3, 2, SHRINE.light);
    rect(ctx, lantern + 1, base - 5, 1, 5, SHRINE.stone);
    rect(ctx, lantern, base - 1, 3, 1, SHRINE.stoneShade);
    glow(lantern, base - 7, 3, 2, SHRINE.light, 2, 0.6);
  }
}

/** The round orange mirror that helps drivers see around the corner. It stands clear of the traffic lights. */
function drawMirror({ ctx, base, center }: Scene, side: number): void {
  const x = side < 0 ? center - 12 : center + 11;
  vline(ctx, x, base - 12, 14, B.mirrorPole);
  disc(ctx, x, base - 15, 3, B.mirrorPole);
  disc(ctx, x, base - 15, 2, B.mirror);
  px(ctx, x - 1, base - 16, B.mirrorHi);
}
