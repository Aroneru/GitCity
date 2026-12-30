import { createSurface, mirrored, type CanvasFactory } from '../canvas';
import { hline, line, px, rect, stamp, vline } from '../draw';
import { glowOffset, makeGlow } from '../glow';
import { PEOPLE } from '../palette';
import type { Outfit, Rider, Umbrella } from '../street-life';
import { wheel } from './props';

/**
 * People out on the street: walkers in a few outfits and cyclists on city
 * bikes, with umbrellas for rainy nights. Everything is drawn facing right,
 * one picture per step, then mirrored. Pictures are centered on the person,
 * with the ground along their bottom edge.
 */

/** The same picture facing either way. */
export interface Facing {
  right: HTMLCanvasElement;
  left: HTMLCanvasElement;
}

/** A light's top edge above the ground, and its near edge ahead of the person's middle. */
interface LightSpot {
  ahead: number;
  y: number;
}

export interface WalkerArt {
  /** One full stride. */
  walk: Facing[];
  stand: Facing;
  /** Where the phone they stop to look at lights up; null for those without one. */
  phone: LightSpot | null;
}

export interface PeopleArt {
  walkers: Record<Outfit, WalkerArt>;
  /** One full turn of the pedals. */
  cyclists: Record<Rider, Facing[]>;
  umbrellas: Record<Umbrella, Facing>;
  phoneGlow: HTMLCanvasElement;
  /** The headlight and its beam. */
  bikeGlow: Facing;
}

export const WALKER_HEIGHT = 14;
export const CYCLIST = { w: 18, h: 17, lamp: { ahead: 7, y: -6 } } as const;
/** Everyone holds their umbrella just ahead of them, its top this far from the top of their head. */
export const HAND = { ahead: 2, umbrellaTop: -4 } as const;
const UMBRELLA = { w: 14, h: 13 } as const;
const GLOW_RADIUS = 2;
/** Glow pictures reach this far past the light on every side. */
export const GLOW_PAD = glowOffset(GLOW_RADIUS);

const BODY_WIDTH = 10;
/** Heads and bodies; the legs go underneath. h hair, f skin, t top, s its shade (an arm), a accent, b bag, p legs. */
const BODIES: Record<Outfit, readonly string[]> = {
  // Suit, white collar and a briefcase.
  office: [
    '...hhhh...',
    '...hhhh...',
    '...hfff...',
    '....ff....',
    '...ttaa...',
    '...ttta...',
    '...tstt...',
    '...tstt...',
    '...tstt...',
    '....f.....',
    '..bbbb....',
    '..bbbb....',
  ],
  // Long coat, long hair and a scarf.
  coat: [
    '...hhhh...',
    '..hhhhh...',
    '..hhfff...',
    '..hhff....',
    '..haaaa...',
    '...tttt...',
    '...tstt...',
    '..ttstt...',
    '..btstt...',
    '..bbfttt..',
    '..tttttt..',
  ],
  // Hoodie, headphones and a backpack.
  hoodie: [
    '...hhhh...',
    '...hahh...',
    '...haff...',
    '..ttff....',
    '..tttt....',
    '.bbtttt...',
    '.bbtstt...',
    '.bbtstt...',
    '..btstt...',
    '....f.....',
  ],
  // Cap, padded jacket and a bag from the konbini.
  parka: [
    '...aaaa...',
    '...aaaaa..',
    '...hfff...',
    '....ff....',
    '..ttttt...',
    '..ttttt...',
    '..ttstt...',
    '..ttstt...',
    '..ttstt...',
    '....f.....',
    '...bbb....',
    '...bbb....',
  ],
  // Hair up, cardigan over a long skirt.
  cardigan: [
    '..hh......',
    '..hhhhh...',
    '...hfff...',
    '....ff....',
    '...ttaa...',
    '...ttta...',
    '...tstt...',
    '...tstt...',
    '..bpfpp...',
    '..bpppp...',
    '..pppppp..',
    '..pppppp..',
  ],
  // Bucket hat, out with the dog.
  elder: [
    '...aaaa...',
    '..aaaaaa..',
    '...hfff...',
    '....ff....',
    '...tttt...',
    '..ttttt...',
    '..ttstt...',
    '..ttsssf..',
    '...tttt...',
  ],
};

const LEGS_TOP = 9;
/** Four steps of 2 pixels each, so the foot on the ground stays put. p near leg, q far leg, k shoes. */
const STRIDE: ReadonlyArray<readonly string[]> = [
  ['....pp....', '...qpp....', '...q.pp...', '..q...p...', '..kk..kk..'],
  ['....pp....', '....pp....', '...qpp....', '...kpp....', '....kkk...'],
  ['....pp....', '...ppq....', '...p.qq...', '..p...q...', '..kk..kk..'],
  ['....pp....', '....pq....', '...ppq....', '...kqq....', '....kkk...'],
];
const STANDING: readonly string[] = ['....pp....', '....pp....', '....pp....', '....pp....', '....kkk...'];

/** A shiba trotting ahead on its leash. o coat, w white, e eye. */
const DOG = [
  '.....o.o.',
  'oo...oooo',
  '.o.oooeww',
  '..oooooow',
  '..owwwo..',
] as const;
const DOG_LEGS = ['..o..o...', '...oo....'] as const;
/** Where the dog's picture starts, ahead of the person's middle. */
const DOG_AHEAD = 8;

export function buildPeople(createCanvas: CanvasFactory): PeopleArt {
  const facing = (right: HTMLCanvasElement): Facing => ({ right, left: mirrored(right, createCanvas) });
  const each = <K extends string, V>(items: Readonly<Record<K, unknown>>, build: (key: K) => V) =>
    Object.fromEntries((Object.keys(items) as K[]).map((key) => [key, build(key)])) as Record<K, V>;

  return {
    walkers: each(PEOPLE.outfits, (outfit) => ({
      walk: STRIDE.map((_, step) => facing(drawWalker(outfit, step, createCanvas))),
      stand: facing(drawWalker(outfit, null, createCanvas)),
      phone: outfit === 'elder' ? null : { ahead: 3, y: -9 },
    })),
    cyclists: each(PEOPLE.riders, (rider) => PEDALS.map((_, turn) => facing(drawCyclist(rider, turn, createCanvas)))),
    umbrellas: each(PEOPLE.umbrellas, (umbrella) => facing(drawUmbrella(umbrella, createCanvas))),
    phoneGlow: buildPhoneGlow(createCanvas),
    bikeGlow: facing(buildBikeGlow(createCanvas)),
  };
}

/** One step of a walker's stride, or standing still when `step` is null. */
function drawWalker(outfit: Outfit, step: number | null, createCanvas: CanvasFactory): HTMLCanvasElement {
  const hasDog = outfit === 'elder';
  const w = hasDog ? (DOG_AHEAD + DOG[0].length) * 2 : BODY_WIDTH;
  const { canvas, ctx } = createSurface(createCanvas, w, WALKER_HEIGHT);
  const left = (w - BODY_WIDTH) / 2;
  const c = PEOPLE.outfits[outfit];
  const colors = { h: c.hair, f: c.skin, t: c.top, s: c.shade, a: c.accent, b: c.bag, p: c.legs, q: c.legsShade, k: c.shoes };
  stamp(ctx, left, LEGS_TOP, step === null ? STANDING : STRIDE[step], colors);
  stamp(ctx, left, 0, BODIES[outfit], colors);

  if (hasDog) {
    const x = w / 2 + DOG_AHEAD;
    const y = WALKER_HEIGHT - DOG.length - 1;
    line(ctx, left + 8, 8, x + 4, y + 3, PEOPLE.dog.leash);
    stamp(ctx, x, y, [...DOG, DOG_LEGS[(step ?? 0) % 2]], PEOPLE.dog);
  } else if (step === null) {
    // Looking at their phone, held up in the far hand.
    px(ctx, left + 7, 6, c.skin);
    rect(ctx, left + 8, 5, 1, 2, PEOPLE.phone);
  }
  return canvas;
}

/** The near foot at each quarter turn, and where that puts the knee. The far foot is half a turn away. */
const PEDALS = [
  { foot: [10, 13], knee: [10, 10] },
  { foot: [8, 15], knee: [9, 12] },
  { foot: [6, 13], knee: [9, 11] },
  { foot: [8, 11], knee: [10, 9] },
] as const;

/** Leaning over the handlebar; colors as for walkers. */
const RIDER = [
  '.......hhhh',
  '.......hhhh',
  '.......hfff',
  '........ff.',
  '......tttt.',
  '......tttt.',
  '.....ttsst.',
  '.....ttt.ss',
  '.....ttt...f',
] as const;

function drawCyclist(rider: Rider, turn: number, createCanvas: CanvasFactory): HTMLCanvasElement {
  const { canvas, ctx } = createSurface(createCanvas, CYCLIST.w, CYCLIST.h);
  const c = PEOPLE.riders[rider];
  const drawLeg = ({ foot, knee }: (typeof PEDALS)[number], color: string) => {
    line(ctx, 7, 9, knee[0], knee[1], color);
    line(ctx, knee[0], knee[1], foot[0], foot[1] - 1, color);
    hline(ctx, foot[0], foot[1], 2, c.shoes);
  };

  drawLeg(PEDALS[(turn + 2) % PEDALS.length], c.legsShade);
  // A city bike: wheels, a low frame, the fork, saddle and handlebar.
  for (const x of [3, 14]) wheel(ctx, x, 14, PEOPLE.tyre, PEOPLE.hub);
  line(ctx, 3, 14, 8, 13, c.frame);
  line(ctx, 8, 13, 6, 10, c.frame);
  line(ctx, 8, 13, 12, 10, c.frame);
  line(ctx, 12, 9, 14, 14, c.frame);
  hline(ctx, 5, 9, 3, PEOPLE.saddle);
  hline(ctx, 11, 8, 2, PEOPLE.hub);
  rect(ctx, 13, 8, 4, 3, PEOPLE.basket);
  hline(ctx, 13, 9, 4, PEOPLE.tyre);
  px(ctx, CYCLIST.w / 2 + CYCLIST.lamp.ahead, CYCLIST.h + CYCLIST.lamp.y, PEOPLE.headlight);
  px(ctx, 1, 11, PEOPLE.tailLight);

  drawLeg(PEDALS[turn], c.legs);
  stamp(ctx, 0, 0, RIDER, { h: c.hair, f: c.skin, t: c.top, s: c.shade });
  return canvas;
}

function drawUmbrella(umbrella: Umbrella, createCanvas: CanvasFactory): HTMLCanvasElement {
  const { canvas, ctx } = createSurface(createCanvas, UMBRELLA.w, UMBRELLA.h);
  const { rim, body, hi } = PEOPLE.umbrellas[umbrella];
  const middle = UMBRELLA.w / 2;
  // The shaft, with a hand near the bottom.
  vline(ctx, middle, 4, UMBRELLA.h - 4, PEOPLE.handle);
  px(ctx, middle, UMBRELLA.h - 2, PEOPLE.outfits.office.skin);
  if (body) {
    hline(ctx, 4, 0, 6, body);
    hline(ctx, 2, 1, 10, body);
    hline(ctx, 1, 2, 12, body);
    hline(ctx, 4, 1, 3, hi);
    hline(ctx, 2, 2, 2, hi);
  } else {
    // Clear vinyl: just the outline and the ribs.
    hline(ctx, 4, 0, 6, rim);
    for (const [x, y] of [[2, 1], [3, 1], [10, 1], [11, 1], [1, 2], [12, 2]]) px(ctx, x, y, rim);
    for (const x of [4, 7, 9]) vline(ctx, x, 1, 2, hi);
  }
  hline(ctx, 1, 3, 12, rim);
  px(ctx, middle, 0, PEOPLE.handle);
  return canvas;
}

function buildPhoneGlow(createCanvas: CanvasFactory): HTMLCanvasElement {
  const { canvas, ctx } = createSurface(createCanvas, 1, 2);
  rect(ctx, 0, 0, 1, 2, '#ffffff');
  return makeGlow(canvas, PEOPLE.phoneGlow, GLOW_RADIUS, createCanvas);
}

function buildBikeGlow(createCanvas: CanvasFactory): HTMLCanvasElement {
  const reach = 15;
  const { canvas, ctx } = createSurface(createCanvas, reach, 3);
  for (let d = 0; d < reach; d++) {
    ctx.globalAlpha = 1 - d / reach;
    px(ctx, d, Math.floor(d / 5), '#ffffff');
  }
  return makeGlow(canvas, PEOPLE.headlight, GLOW_RADIUS, createCanvas);
}
