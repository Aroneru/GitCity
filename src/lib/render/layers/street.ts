import { STREET, STREET_DEPTH } from '../../city/geometry';
import { createRng } from '../../city/seed';
import type { CityLayout } from '../../city/types';
import { createSurface, type CanvasFactory, type Glow, type Sprite, type View } from '../canvas';
import { dither, hline, lightPool, px, rect, vline } from '../draw';
import { STREET_COLORS as C } from '../palette';
import { drawSideStreet } from '../sprites/side-street';

/**
 * The street layer (parallax 1): far sidewalk, road with markings and
 * crosswalks, near sidewalk, pools of light from shops, and the mouths of
 * side streets at each crossing.
 */

/** How far the street extends past the city on both ends: enough to fill a screen 5120 pixels wide, zoomed all the way out. */
export const STREET_PAD = 2560;

export interface LightPool {
  /** Center x in world pixels. */
  x: number;
  /** Half-width of the pool. */
  radius: number;
  tone: 'warm' | 'cool';
  strength: number;
}

export interface StreetArt {
  /** Covers [-STREET_PAD, width + STREET_PAD] × [0, STREET_DEPTH]. */
  canvas: HTMLCanvasElement;
  left: number;
  /** What you see down each side street, drawn behind the buildings. */
  sideStreets: Sprite[];
  /** Lights down the side streets. */
  glows: Glow[];
}

const ROAD_TOP = STREET.sidewalk;
const ROAD_BOTTOM = STREET.sidewalk + STREET.road;
const CENTER_LINE = ROAD_TOP + 14;

export function buildStreet(layout: CityLayout, pools: LightPool[], createCanvas: CanvasFactory): StreetArt {
  const left = -STREET_PAD;
  const width = layout.width + STREET_PAD * 2;
  const { canvas, ctx } = createSurface(createCanvas, width, STREET_DEPTH);

  // Far sidewalk: offset paving slabs, darker where it meets the buildings.
  rect(ctx, 0, 0, width, STREET.sidewalk, C.sidewalk);
  hline(ctx, 0, 0, width, C.joint);
  hline(ctx, 0, 4, width, C.joint);
  for (let x = 0; x < width; x += 12) {
    vline(ctx, x, 1, 3, C.joint);
    vline(ctx, x + 6, 5, 3, C.joint);
  }
  hline(ctx, 0, STREET.sidewalk - 2, width, C.curb);
  hline(ctx, 0, STREET.sidewalk - 1, width, C.curbShade);

  // Road with a little grain, edge lines and a dashed center line.
  rect(ctx, 0, ROAD_TOP, width, STREET.road, C.road);
  dither(ctx, 0, ROAD_TOP, width, STREET.road, C.roadGrain, 0.1);
  hline(ctx, 0, ROAD_TOP + 2, width, C.line);
  hline(ctx, 0, ROAD_BOTTOM - 3, width, C.line);
  const atCrossing = (x: number) => layout.crossings.some((crossing) => x + left > crossing.x - 12 && x + left < crossing.x + crossing.width + 4);
  for (let x = 0; x < width; x += 16) if (!atCrossing(x)) hline(ctx, x, CENTER_LINE, 8, C.lineBright);

  // Near sidewalk, seen from just above.
  hline(ctx, 0, ROAD_BOTTOM, width, C.curbShade);
  hline(ctx, 0, ROAD_BOTTOM + 1, width, C.curb);
  rect(ctx, 0, ROAD_BOTTOM + 2, width, STREET.nearSidewalk - 2, C.sidewalk);
  for (let x = 0; x < width; x += 16) vline(ctx, x, ROAD_BOTTOM + 2, STREET.nearSidewalk - 2, C.joint);

  for (const pool of pools) {
    const cx = pool.x - left;
    const [color, hi] = pool.tone === 'warm' ? [C.poolWarm, C.poolWarmHi] : [C.poolCool, C.poolCoolHi];
    lightPool(ctx, cx, 2, pool.radius, 10, color, pool.strength);
    lightPool(ctx, cx, 1, pool.radius * 0.55, 5, hi, pool.strength * 0.8);
  }

  const sideStreets: Sprite[] = [];
  const glows: Glow[] = [];
  layout.crossings.forEach((crossing, i) => {
    const x = crossing.x - left;
    const mouth = { x: x + 3, w: crossing.width - 6 };
    // The side street cuts through the far sidewalk and opens onto the road, past rounded corners.
    rect(ctx, mouth.x, 0, mouth.w, ROAD_TOP + 3, C.road);
    dither(ctx, mouth.x, 0, mouth.w, ROAD_TOP + 3, C.roadGrain, 0.1);
    for (const [curb, outward] of [
      [mouth.x - 1, -1],
      [mouth.x + mouth.w, 1],
    ]) {
      vline(ctx, curb, 0, STREET.sidewalk - 2, C.curb);
      vline(ctx, curb, STREET.sidewalk - 2, 2, C.road);
      px(ctx, curb + outward, STREET.sidewalk - 1, C.road);
      px(ctx, curb, STREET.sidewalk - 2, C.curbShade);
    }
    // A crosswalk for people walking along the far side.
    for (let bar = mouth.x + 4; bar + 3 <= mouth.x + mouth.w - 3; bar += 6) rect(ctx, bar, 1, 3, 7, C.crosswalkWorn);
    // Zebra crossing over the main road, with a line on each side where cars stop.
    rect(ctx, x + 1, ROAD_TOP + 4, 2, CENTER_LINE - ROAD_TOP - 5, C.crosswalkWorn);
    rect(ctx, x + crossing.width - 3, CENTER_LINE + 2, 2, ROAD_BOTTOM - CENTER_LINE - 6, C.crosswalkWorn);
    for (let y = ROAD_TOP + 3; y < ROAD_BOTTOM - 3; y += 4) {
      rect(ctx, x + 7, y, crossing.width - 14, 2, C.crosswalk);
      dither(ctx, x + 7, y, crossing.width - 14, 2, C.crosswalkWorn, 0.2);
    }
    const view = drawSideStreet(crossing, createRng(layout.seed).fork(`side-street:${i}`), createCanvas);
    sideStreets.push(view.sprite);
    glows.push(...view.glows);
  });

  return { canvas, left, sideStreets, glows };
}

export function drawStreet(ctx: CanvasRenderingContext2D, street: StreetArt, view: View): void {
  ctx.drawImage(street.canvas, Math.round(street.left - view.x), Math.round(-view.y));
}
