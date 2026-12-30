import { beaconLevel, neonLevel, noise, windowFlipped } from '../animation';
import { spriteVisible, type View } from '../canvas';
import { hline, px, rect } from '../draw';
import { addLight } from '../glow';
import { BEACON, WINDOW } from '../palette';
import type { Scene } from '../scene';
import type { Lamp } from '../sprites/beacon';
import type { WindowCell } from '../sprites/building';
import type { MovingSprite, VehicleArt, VehicleKind } from '../sprites/vehicles';
import { MIDGROUND_PARALLAX, RAIL_DECK_Y } from './skyline';

/**
 * The effects layer: everything that changes over time on top of the baked
 * scene. Lights flicker and blink, windows switch on and off, steam rises,
 * and the train and street traffic pass by. With `animate` off (reduced
 * motion, or a PNG export) it all holds still.
 */

export interface Clock {
  /** Seconds. */
  time: number;
  animate: boolean;
}

/** A train on the elevated railway; `x` is its left edge in the midground's own coordinates. */
export interface TrainActor {
  x: number;
  dir: 1 | -1;
}

export type Lane = 'far' | 'near';

/** A car on the street; `x` is its left edge in world space. */
export interface VehicleActor {
  kind: VehicleKind;
  x: number;
  dir: 1 | -1;
  lane: Lane;
}

/**
 * Where each lane's wheels touch the road (world y). Japan drives on the
 * left, so seen from this sidewalk the far lane heads right and the near
 * lane heads left.
 */
const LANE_BASE: Readonly<Record<Lane, number>> = { far: 24, near: 37 };

/** Each sign lit or dark for this instant. */
export function drawSigns(ctx: CanvasRenderingContext2D, scene: Scene, view: View, clock: Clock): void {
  scene.signs.forEach((sign, i) => {
    if (!spriteVisible(sign, view)) return;
    const { off, seed, behavior } = scene.signStates[i];
    const dark = clock.animate && off !== null && neonLevel(seed, behavior, clock.time) < 0.5;
    ctx.drawImage(dark && off ? off : sign.canvas, Math.round(sign.x - view.x), Math.round(sign.y - view.y));
  });
}

/** A few windows at a time go dark or light up, as people come and go. */
export function drawWindowFlips(ctx: CanvasRenderingContext2D, windows: readonly WindowCell[], view: View, clock: Clock): void {
  if (!clock.animate) return;
  for (const cell of windows) {
    if (cell.x + cell.w < view.x || cell.x > view.x + view.w || cell.y + cell.h < view.y || cell.y > view.y + view.h) continue;
    if (!windowFlipped(cell.seed, clock.time)) continue;
    const x = Math.round(cell.x - view.x);
    const y = Math.round(cell.y - view.y);
    if (cell.lit) {
      rect(ctx, x, y, cell.w, cell.h, WINDOW.dark);
      px(ctx, x + cell.w - 1, y, WINDOW.darkHi);
    } else {
      rect(ctx, x, y, cell.w, cell.h, WINDOW.warm);
      hline(ctx, x, y, cell.w, WINDOW.warmHi);
    }
  }
}

/** Red rooftop lamps, each dimming to its own rhythm. */
export function drawBeacons(ctx: CanvasRenderingContext2D, lamps: readonly Lamp[], view: View, clock: Clock): void {
  if (!clock.animate) return;
  for (const lamp of lamps) {
    const level = beaconLevel(lamp, clock.time);
    if (level > 0.7) continue;
    rect(ctx, Math.round(lamp.x - view.x), Math.round(lamp.y - view.y), lamp.w, lamp.h, level > 0.3 ? BEACON.half : BEACON.off);
  }
}

/** Puffs of steam rising from the food stall's pot. */
export function drawSteam(ctx: CanvasRenderingContext2D, sources: ReadonlyArray<{ x: number; y: number }>, view: View, clock: Clock): void {
  const t = clock.animate ? clock.time : 0;
  ctx.fillStyle = '#e6e9f8';
  sources.forEach((source, s) => {
    for (let i = 0; i < 6; i++) {
      const p = (t * 0.38 + i / 6 + noise(s + 1, i) * 0.1) % 1;
      const size = 2 + Math.floor(p * 3);
      ctx.globalAlpha = 0.6 * (1 - p);
      ctx.fillRect(
        Math.round(source.x - view.x + Math.sin(p * 5 + i) * 1.5 + p * 4),
        Math.round(source.y - view.y - p * 22),
        size,
        size,
      );
    }
  });
  ctx.globalAlpha = 1;
}

/** The train rides on the viaduct deck, in the midground's parallax, its windows lighting up the track. */
export function drawTrain(ctx: CanvasRenderingContext2D, art: MovingSprite, train: TrainActor, view: View): void {
  const x = Math.round(train.x - Math.round(view.x * MIDGROUND_PARALLAX));
  const y = Math.round(RAIL_DECK_Y - art.h - view.y);
  const [picture, glow, at] = train.dir === 1 ? [art.right, art.glowRight, art.glowAt.right] : [art.left, art.glowLeft, art.glowAt.left];
  ctx.drawImage(picture, x, y);
  addLight(ctx, glow, x + at.x, y + at.y, 0.6);
}

/** Traffic, back lane first so nearer cars pass in front. */
export function drawVehicles(ctx: CanvasRenderingContext2D, art: VehicleArt, vehicles: readonly VehicleActor[], view: View): void {
  for (const lane of ['far', 'near'] as const) {
    for (const vehicle of vehicles) {
      if (vehicle.lane !== lane) continue;
      const sprite = art[vehicle.kind];
      ctx.drawImage(
        vehicle.dir === 1 ? sprite.right : sprite.left,
        Math.round(vehicle.x - view.x),
        Math.round(LANE_BASE[lane] - sprite.h - view.y),
      );
    }
  }
}

/** The traffic's lamps and headlight beams. */
export function drawVehicleGlows(ctx: CanvasRenderingContext2D, art: VehicleArt, vehicles: readonly VehicleActor[], view: View): void {
  ctx.globalAlpha = 0.75;
  for (const vehicle of vehicles) {
    const sprite = art[vehicle.kind];
    const [glow, at] = vehicle.dir === 1 ? [sprite.glowRight, sprite.glowAt.right] : [sprite.glowLeft, sprite.glowAt.left];
    ctx.drawImage(glow, Math.round(vehicle.x - view.x) + at.x, Math.round(LANE_BASE[vehicle.lane] - sprite.h - view.y) + at.y);
  }
}
