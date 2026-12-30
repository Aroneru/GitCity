import type { View } from '../canvas';
import type { Scene } from '../scene';
import { CYCLIST, GLOW_PAD, HAND, WALKER_HEIGHT, type Facing } from '../sprites/people';
import { whereabouts, type BothSides, type Passerby } from '../street-life';
import type { Clock } from './effects';

/**
 * The people layer: walkers on the two sidewalks and cyclists along the
 * edges of the road, each drawn where street-life.ts says they are by now.
 */

type Side = keyof BothSides<unknown>;

/** How far each picture of a stride, and of a quarter turn of the pedals, carries someone. */
const STEP = 2;
const PEDAL = 7;
/** Nothing about a person, dog and umbrella included, reaches further than this from their middle. */
const REACH = 32;

export function drawWalkers(ctx: CanvasRenderingContext2D, scene: Scene, side: Side, view: View, clock: Clock, rain: boolean): void {
  for (const walker of scene.life.walkers[side]) {
    const at = place(scene, walker, view, clock);
    if (!at) continue;
    const { walk, stand } = scene.people.walkers[walker.outfit];
    const top = at.ground - WALKER_HEIGHT;
    blit(ctx, at.stopped ? stand : walk[Math.floor(at.travelled / STEP) % walk.length], walker.dir, at.x, top);
    if (rain) drawUmbrella(ctx, scene, walker, at.x, top);
  }
}

export function drawCyclists(ctx: CanvasRenderingContext2D, scene: Scene, side: Side, view: View, clock: Clock, rain: boolean): void {
  for (const cyclist of scene.life.cyclists[side]) {
    const at = place(scene, cyclist, view, clock);
    if (!at) continue;
    const turn = scene.people.cyclists[cyclist.rider];
    const top = at.ground - CYCLIST.h;
    blit(ctx, turn[Math.floor(at.travelled / PEDAL) % turn.length], cyclist.dir, at.x, top);
    if (rain) drawUmbrella(ctx, scene, cyclist, at.x, top);
  }
}

/** Phone screens and bicycle lights. */
export function drawPeopleGlows(ctx: CanvasRenderingContext2D, scene: Scene, view: View, clock: Clock): void {
  const { walkers, cyclists } = scene.life;
  const { phoneGlow, bikeGlow, walkers: art } = scene.people;
  /** `ahead` and `y` place the light itself, relative to someone's middle and the ground. */
  const glow = (canvas: HTMLCanvasElement, person: Passerby, at: Spot, ahead: number, y: number, alpha: number) => {
    ctx.globalAlpha = alpha;
    ctx.drawImage(canvas, person.dir === 1 ? at.x + ahead - GLOW_PAD : at.x - ahead + GLOW_PAD - canvas.width, at.ground + y - GLOW_PAD);
  };
  for (const cyclist of [...cyclists.far, ...cyclists.near]) {
    const at = place(scene, cyclist, view, clock);
    if (at) glow(cyclist.dir === 1 ? bikeGlow.right : bikeGlow.left, cyclist, at, CYCLIST.lamp.ahead, CYCLIST.lamp.y, 0.75);
  }
  for (const walker of [...walkers.far, ...walkers.near]) {
    const at = place(scene, walker, view, clock);
    const { phone } = art[walker.outfit];
    if (at?.stopped && phone) glow(phoneGlow, walker, at, phone.ahead, phone.y, 0.5);
  }
}

interface Spot {
  /** Their middle, and the ground under them, in view pixels. */
  x: number;
  ground: number;
  travelled: number;
  stopped: boolean;
}

/** Where someone is in the view right now, or null when they are out of it. */
function place(scene: Scene, person: Passerby, view: View, clock: Clock): Spot | null {
  const { x, travelled, stopped } = whereabouts(scene.life, person, clock.animate ? clock.time : 0);
  if (x < view.x - REACH || x > view.x + view.w + REACH) return null;
  return { x: Math.round(x - view.x), ground: Math.round(person.base - view.y), travelled, stopped };
}

/** Draw a picture centered on `x`. */
function blit(ctx: CanvasRenderingContext2D, picture: Facing, dir: 1 | -1, x: number, top: number): void {
  const canvas = dir === 1 ? picture.right : picture.left;
  ctx.drawImage(canvas, x - canvas.width / 2, top);
}

function drawUmbrella(ctx: CanvasRenderingContext2D, scene: Scene, person: Passerby, x: number, top: number): void {
  blit(ctx, scene.people.umbrellas[person.umbrella], person.dir, x + HAND.ahead * person.dir, top + HAND.umbrellaTop);
}
