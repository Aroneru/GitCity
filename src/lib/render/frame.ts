import { beaconOn, neonLevel } from './animation';
import { drawSprites, spriteVisible, type Glow, type Surface, type View } from './canvas';
import {
  drawBeacons,
  drawSigns,
  drawSteam,
  drawTrain,
  drawVehicleGlows,
  drawVehicles,
  drawWindowFlips,
  type Clock,
  type TrainActor,
  type VehicleActor,
} from './layers/effects';
import { drawCyclists, drawPeopleGlows, drawWalkers } from './layers/people';
import { drawSky } from './layers/sky';
import { drawStrip } from './layers/strip';
import { drawStreet } from './layers/street';
import { drawRain, drawRainHaze, drawReflections } from './layers/weather';
import type { Scene } from './scene';

/**
 * One frame of the city. The live view and the PNG export both draw
 * through here, so a rainy export looks like the rainy screen.
 *
 * Pixel layers, back to front: sky (moon, stars, clouds) → distant skyline
 * → midground and railway (with the train) → [rain haze] → street →
 * buildings (windows switching, beacons blinking) → wires → signs
 * (flickering) → steam → far sidewalk (furniture, people, poles) → [wet
 * reflections] → cyclists and cars → near sidewalk (people) → [rain]. Then,
 * after upscaling, the soft glows.
 */

export interface FrameState {
  /** Seconds, for animation. */
  time: number;
  /** False holds everything still: reduced motion, and exports. */
  animate: boolean;
  rain: boolean;
}

export interface Actors {
  train: TrainActor | null;
  vehicles: VehicleActor[];
}

export const NO_ACTORS: Actors = { train: null, vehicles: [] };

/** Draw the pixel layers of `view` into `target` at 1 art pixel per pixel. */
export function drawFrame(target: Surface, scene: Scene, view: View, frame: FrameState, actors: Actors = NO_ACTORS, scratch: Surface | null = null): void {
  const ctx = target.ctx;
  const clock: Clock = { time: frame.time, animate: frame.animate };
  ctx.imageSmoothingEnabled = false;

  drawSky(ctx, scene.sky, view, frame.animate ? frame.time : 0, frame.rain ? 0.18 : 0.35);
  drawStrip(ctx, scene.skyline, view);
  drawStrip(ctx, scene.midground, view);
  if (actors.train) drawTrain(ctx, scene.train, actors.train, view);
  if (frame.rain) drawRainHaze(ctx, view);

  drawSprites(ctx, scene.street.sideStreets, view);
  drawStreet(ctx, scene.street, view);
  drawSprites(ctx, scene.buildings, view);
  drawWindowFlips(ctx, scene.windows, view, clock);
  drawBeacons(ctx, scene.beacons, view, clock);
  // Wires pass behind the signs so they never cut through lettering.
  if (scene.wires) drawSprites(ctx, [scene.wires], view);
  drawSigns(ctx, scene, view, clock);
  drawSteam(ctx, scene.steam, view, clock);
  drawFarSidewalk(ctx, scene, view, clock, frame.rain);

  if (frame.rain && scratch) {
    drawReflections(target, scratch, view, clock);
    // The wet street mirrors what stands on it, but lies underneath.
    drawFarSidewalk(ctx, scene, view, clock, frame.rain);
  }
  drawCyclists(ctx, scene, 'far', view, clock, frame.rain);
  drawVehicles(ctx, scene.vehicles, actors.vehicles, view);
  drawCyclists(ctx, scene, 'near', view, clock, frame.rain);
  drawWalkers(ctx, scene, 'near', view, clock, frame.rain);
  if (frame.rain) drawRain(ctx, view, clock);
}

/** Street furniture and people along the buildings, and the poles at the curb in front of them. */
function drawFarSidewalk(ctx: CanvasRenderingContext2D, scene: Scene, view: View, clock: Clock, rain: boolean): void {
  drawSprites(ctx, scene.props, view);
  drawWalkers(ctx, scene, 'far', view, clock, rain);
  drawSprites(ctx, scene.poles, view);
}

/**
 * Add the soft glows onto an already upscaled frame. Glow sprites are
 * low-resolution blurs: they are gathered in `light`, at 1 art pixel per
 * pixel, and drawn with smoothing on, so they stay soft while the pixels
 * stay crisp. Flickering signs and blinking beacons dim with their lights.
 */
export function drawFrameGlows(
  ctx: CanvasRenderingContext2D,
  light: Surface,
  scene: Scene,
  view: View,
  scale: number,
  frame: FrameState,
  actors: Actors = NO_ACTORS,
): void {
  const sum = light.ctx;
  sum.clearRect(0, 0, view.w, view.h);
  sum.save();
  sum.globalCompositeOperation = 'lighter';
  for (const glow of scene.glows) {
    if (!spriteVisible(glow, view)) continue;
    const level = glowLevel(glow, frame);
    if (level <= 0) continue;
    sum.globalAlpha = Math.min(1, glow.alpha * level);
    sum.drawImage(glow.canvas, Math.round(glow.x - view.x), Math.round(glow.y - view.y));
  }
  // Whoever passes in front of a lit shop blocks its light. It doesn't reach the near side of the street.
  sum.globalAlpha = 1;
  sum.globalCompositeOperation = 'destination-out';
  drawWalkers(sum, scene, 'far', view, frame, frame.rain);
  drawCyclists(sum, scene, 'far', view, frame, frame.rain);
  sum.globalCompositeOperation = 'lighter';
  drawVehicleGlows(sum, scene.vehicles, actors.vehicles, view);
  drawPeopleGlows(sum, scene, view, frame);
  sum.restore();

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(light.canvas, 0, 0, view.w * scale, view.h * scale);
  ctx.restore();
}

function glowLevel(glow: Glow, frame: FrameState): number {
  if (!glow.pulse || !frame.animate) return 1;
  if (glow.pulse.kind === 'beacon') return beaconOn(glow.pulse.seed, frame.time) ? 1 : 0;
  return neonLevel(glow.pulse.seed, glow.pulse.behavior, frame.time);
}
