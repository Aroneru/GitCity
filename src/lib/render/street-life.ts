import { createRng, type Rng } from '../city/seed';
import type { CityLayout } from '../city/types';
import { STREET_PAD } from './layers/street';
import { PEOPLE } from './palette';

/**
 * Who is out tonight: people on both sidewalks, and cyclists along the edges
 * of the road. They belong to the street rather than to the view, so panning
 * finds them where they are. Like the rest of the animation, where someone is
 * depends only on who they are and the time. Everyone follows a loop that
 * reaches past both ends of the street, and starts over out of sight.
 */

export type Outfit = keyof typeof PEOPLE.outfits;
export type Umbrella = keyof typeof PEOPLE.umbrellas;
export type Rider = keyof typeof PEOPLE.riders;

/** Someone passing along the street. */
export interface Passerby {
  /** World x of their middle at time 0. */
  x: number;
  dir: 1 | -1;
  /** Art pixels per second, while moving. */
  speed: number;
  /** World y where their shoes or wheels touch the ground. */
  base: number;
  /** Move for a while, stop for a moment, and so on; null for those who never stop. */
  pause: { moveFor: number; stopFor: number; phase: number } | null;
  /** The one they put up when it rains. */
  umbrella: Umbrella;
}

export interface Walker extends Passerby {
  outfit: Outfit;
}

export interface Cyclist extends Passerby {
  rider: Rider;
}

/** The two sides of the road: `far` along the buildings, `near` along the bottom of the view. */
export interface BothSides<T> {
  far: T;
  near: T;
}

export interface StreetLife {
  /** The loop everyone follows: world x from `left` to `left + length`. */
  left: number;
  length: number;
  /** Per side, those nearest the viewer last. */
  walkers: BothSides<Walker[]>;
  cyclists: BothSides<Cyclist[]>;
}

/** People heading the same way along the same strip of street. */
interface Lane {
  dir: 1 | -1;
  /**
   * Average speed, the same for everyone in the lane. The gaps between them
   * last, so people don't bunch up and the next one is always on the way.
   */
  pace: number;
  /** Art pixels of street per person. */
  spacing: number;
  /** The rows they keep to: world y of their shoes or wheels. */
  bases: readonly number[];
}

/** On the far sidewalk people pass in front of the parked bicycles and behind the poles at the curb. */
const WALKER_LANES: BothSides<readonly Lane[]> = {
  far: [
    { dir: 1, pace: 11.5, spacing: 250, bases: [6, 7] },
    { dir: -1, pace: 10.5, spacing: 250, bases: [6, 7] },
  ],
  near: [
    { dir: 1, pace: 10, spacing: 350, bases: [46, 47] },
    { dir: -1, pace: 12, spacing: 350, bases: [46, 47] },
  ],
};

/** Cyclists keep left like the cars: the far edge of the road heads right, the near edge left. */
const CYCLIST_LANES: BothSides<Lane> = {
  far: { dir: 1, pace: 26, spacing: 1000, bases: [13] },
  near: { dir: -1, pace: 29, spacing: 1000, bases: [40] },
};

/** What people wear and carry; the repeats are likelier. This late it is mostly office workers heading home. */
const OUTFITS: readonly Outfit[] = [
  'office', 'office', 'office', 'office',
  'coat', 'coat', 'hoodie', 'hoodie', 'parka', 'parka', 'cardigan', 'cardigan',
  'elder',
];
const UMBRELLAS: readonly Umbrella[] = ['clear', 'clear', 'clear', 'red', 'navy', 'yellow', 'grey'];
const RIDERS: readonly Rider[] = ['red', 'mustard', 'mint'];

export function populateStreet(layout: CityLayout): StreetLife {
  const rng = createRng(layout.seed).fork('street-life');
  const left = -STREET_PAD;
  const length = layout.width + STREET_PAD * 2;
  const walkers = (side: keyof BothSides<unknown>) =>
    WALKER_LANES[side]
      .flatMap((lane) => placeWalkers(lane, left, length, rng.fork(`walkers:${side}:${lane.dir}`)))
      .sort((a, b) => a.base - b.base);
  return {
    left,
    length,
    walkers: { far: walkers('far'), near: walkers('near') },
    cyclists: {
      far: placeCyclists(CYCLIST_LANES.far, left, length, rng.fork('cyclists:far')),
      near: placeCyclists(CYCLIST_LANES.near, left, length, rng.fork('cyclists:near')),
    },
  };
}

function placeWalkers(lane: Lane, left: number, length: number, rng: Rng): Walker[] {
  return spreadOut(lane, length, 0.35, rng).flatMap((offset) => {
    const walker: Walker = {
      x: left + offset,
      dir: lane.dir,
      speed: lane.pace,
      base: rng.pick(lane.bases),
      pause: null,
      outfit: rng.pick(OUTFITS),
      umbrella: rng.pick(UMBRELLAS),
    };
    if (rng.chance(0.45)) {
      // Stops to check their phone, then walks a little faster to keep up.
      const moveFor = rng.float(25, 50);
      const stopFor = rng.float(4, 8);
      walker.pause = { moveFor, stopFor, phase: rng.float(0, moveFor + stopFor) };
      walker.speed = (lane.pace * (moveFor + stopFor)) / moveFor;
    }
    if (!rng.chance(0.2)) return [walker];
    // Out with a friend.
    const outfit = rng.pick(OUTFITS.filter((other) => other !== walker.outfit));
    return [walker, { ...walker, x: walker.x + 9, outfit, umbrella: rng.pick(UMBRELLAS) }];
  });
}

function placeCyclists(lane: Lane, left: number, length: number, rng: Rng): Cyclist[] {
  return spreadOut(lane, length, 0.15, rng).map((offset) => ({
    x: left + offset,
    dir: lane.dir,
    speed: lane.pace,
    base: rng.pick(lane.bases),
    pause: null,
    umbrella: rng.pick(UMBRELLAS),
    rider: rng.pick(RIDERS),
  }));
}

/** Offsets along the loop at even gaps, each shifted by up to `jitter` of a gap either way. */
function spreadOut(lane: Lane, length: number, jitter: number, rng: Rng): number[] {
  const count = Math.max(2, Math.round(length / lane.spacing));
  const gap = length / count;
  return Array.from({ length: count }, (_, i) => (i + 0.5 + rng.float(-jitter, jitter)) * gap);
}

/** Where someone is at time `t`, how far they have come (for their stride), and whether they have stopped. */
export function whereabouts(life: StreetLife, person: Passerby, t: number): { x: number; travelled: number; stopped: boolean } {
  const { seconds, stopped } = timeMoving(person, t);
  const moved = (seconds - timeMoving(person, 0).seconds) * person.speed;
  return { x: life.left + mod(person.x - life.left + person.dir * moved, life.length), travelled: seconds * person.speed, stopped };
}

/** Seconds spent on the move by time `t`, leaving out the stops. */
function timeMoving({ pause }: Passerby, t: number): { seconds: number; stopped: boolean } {
  if (!pause) return { seconds: t, stopped: false };
  const round = pause.moveFor + pause.stopFor;
  const rounds = Math.floor((t + pause.phase) / round);
  const into = t + pause.phase - rounds * round;
  return { seconds: rounds * pause.moveFor + Math.min(into, pause.moveFor), stopped: into > pause.moveFor };
}

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}
