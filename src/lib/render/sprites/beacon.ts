import { createRng, type Rng } from '../../city/seed';
import type { BeaconRhythm, BeaconTiming } from '../animation';
import { line, rect } from '../draw';
import { BEACON, ROOF } from '../palette';

/**
 * The red beacons on repos with 1000+ stars. They come in several kinds,
 * each with its own lamps and rhythm, and stand on the roof's billboard. A
 * repo's name decides which one it gets, so a building always keeps its own.
 */

/** A red lamp. The picture shows it lit, and each frame dims it from there. */
export interface Lamp extends BeaconTiming {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Board {
  x: number;
  /** Top edge. */
  y: number;
  w: number;
}

/**
 * Drawing upward from the billboard: `x` counts from its left edge (or from
 * its right, on beacons that face the other way) and `up` from its top.
 */
interface Stand {
  w: number;
  box(x: number, up: number, w: number, h: number, color: string): void;
  wire(x0: number, up0: number, x1: number, up1: number, color: string): void;
  lamp(x: number, up: number, w: number, h: number, rhythm: BeaconRhythm, turn?: number): void;
}

const KINDS = {
  /** A slim pole with rungs. */
  mast({ box, lamp }: Stand, rng: Rng) {
    const height = rng.int(16, 22);
    box(5, 0, 1, height, ROOF.metalHi);
    for (let up = height - 4; up >= 0; up -= 4) box(4, up, 3, 1, ROOF.metal);
    lamp(4, height, 3, 2, 'blink');
  },

  /** A ladder with three lamps that light up one after another, climbing. */
  ladder({ box, lamp }: Stand) {
    box(4, 0, 1, 22, ROOF.metalHi);
    box(7, 0, 1, 22, ROOF.metal);
    for (let up = 1; up < 22; up += 4) box(5, up, 2, 1, ROOF.metal);
    [6, 14, 22].forEach((up, i) => lamp(5, up, 2, 2, 'chase', i * 0.25));
  },

  /** A low frame along the billboard with a slow wave running over its lamps. */
  gantry({ w, box, lamp }: Stand) {
    const posts = [3, Math.floor(w / 2) - 1, w - 5];
    box(3, 3, w - 6, 1, ROOF.rail);
    box(3, 6, w - 6, 1, ROOF.metal);
    for (const x of posts) {
      box(x, 0, 1, 7, ROOF.metalHi);
      box(x + 1, 0, 1, 7, ROOF.metal);
    }
    posts.forEach((x, i) => lamp(x, 7, 2, 2, 'breathe', i * 0.15));
  },

  /** Two aerials with a wire between them, taking turns. */
  pair({ w, box, wire, lamp }: Stand, rng: Rng) {
    const tall = rng.int(17, 21);
    const short = tall - 7;
    const far = w - 6;
    wire(6, tall - 4, far - 1, short - 4, ROOF.rail);
    for (const [x, height] of [
      [5, tall],
      [far, short],
    ]) {
      box(x, 0, 1, height, ROOF.metalHi);
      box(x - 2, height - 4, 5, 1, ROOF.metal);
    }
    lamp(4, tall, 3, 2, 'chase');
    lamp(far - 1, short, 3, 2, 'chase', 0.5);
  },

  /** A relay mast with two round dishes. */
  dishes({ box, lamp }: Stand, rng: Rng) {
    const height = rng.int(17, 20);
    box(6, 0, 1, height, ROOF.metalHi);
    box(7, 0, 1, height, ROOF.metal);
    for (const [x, up] of [
      [1, 5],
      [8, 10],
    ]) {
      box(x + 1, up, 3, 5, ROOF.tankHi);
      box(x, up + 1, 5, 3, ROOF.tankHi);
      box(x + 1, up, 3, 1, ROOF.tankShade);
      box(x + 4, up + 1, 1, 2, ROOF.tankShade);
      box(x + 2, up + 2, 1, 1, ROOF.metal);
    }
    lamp(6, height, 2, 2, 'double');
  },

  /** A little red and white broadcast tower with a lit observation deck. */
  tower({ box, lamp }: Stand) {
    const center = 7;
    const halfWidths = [5, 5, 4, 4, 4, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 0, 0, 0, 0];
    const paint = (up: number) => (Math.floor(up / 5) % 2 === 0 ? ROOF.towerRed : ROOF.towerWhite);
    halfWidths.forEach((half, up) => {
      box(center - half, up, 1, 1, paint(up));
      box(center + half, up, 1, 1, paint(up));
    });
    for (const up of [4, 8]) box(center - halfWidths[up] + 1, up, halfWidths[up] * 2 - 1, 1, paint(up));
    box(center - 3, 12, 7, 2, ROOF.towerWhite);
    for (const x of [-2, 0, 2]) box(center + x, 12, 1, 1, ROOF.hutLight);
    lamp(center - 1, halfWidths.length, 3, 2, 'breathe');
    lamp(center - 3, 14, 1, 1, 'breathe', 0.5);
    lamp(center + 3, 14, 1, 1, 'breathe', 0.5);
  },

  /** A turning light on a small platform: it sweeps past, then faces away. */
  dome({ box, wire, lamp }: Stand) {
    wire(5, 1, 9, 5, ROOF.rail);
    wire(9, 1, 5, 5, ROOF.rail);
    box(4, 0, 1, 6, ROOF.metal);
    box(10, 0, 1, 6, ROOF.metal);
    box(3, 6, 9, 1, ROOF.metalHi);
    box(4, 7, 7, 1, ROOF.metal);
    lamp(4, 8, 2, 3, 'chase');
    lamp(6, 8, 3, 4, 'chase', 0.25);
    lamp(9, 8, 2, 3, 'chase', 0.5);
  },
} satisfies Record<string, (stand: Stand, rng: Rng) => void>;

export type BeaconKind = keyof typeof KINDS;
export const BEACON_KINDS = Object.keys(KINDS) as BeaconKind[];

/** The kind of beacon a building carries. */
export function beaconKind(buildingSeed: number): BeaconKind {
  return createRng(buildingSeed).fork('beacon').pick(BEACON_KINDS);
}

/** Draw a beacon onto a billboard. Its lamps come back in the same coordinates. */
export function drawBeacon(ctx: CanvasRenderingContext2D, kind: BeaconKind, board: Board, rng: Rng): Array<Omit<Lamp, 'seed'>> {
  const lamps: Array<Omit<Lamp, 'seed'>> = [];
  const mirrored = rng.chance(0.5);
  const left = (x: number, w: number) => (mirrored ? board.x + board.w - x - w : board.x + x);
  const box: Stand['box'] = (x, up, w, h, color) => rect(ctx, left(x, w), board.y - up - h, w, h, color);
  KINDS[kind](
    {
      w: board.w,
      box,
      wire: (x0, up0, x1, up1, color) => line(ctx, left(x0, 1), board.y - up0 - 1, left(x1, 1), board.y - up1 - 1, color),
      lamp: (x, up, w, h, rhythm, turn = 0) => {
        box(x, up, w, h, BEACON.on);
        if (h > 1) box(x + (w >> 1), up + h - 1, 1, 1, BEACON.core);
        lamps.push({ x: left(x, w), y: board.y - up - h, w, h, rhythm, turn });
      },
    },
    rng,
  );
  return lamps;
}
