import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateCity } from '../../lib/city/layout';
import { createDemoSnapshot } from '../../lib/mock/demo';
import { CityRenderer } from '../../lib/render/renderer';
import { buildScene } from '../../lib/render/scene';
import { blankAtlas, createTestCanvas } from '../../lib/render/test-canvas';
import { attachControls } from './controls';

const scene = buildScene(generateCity(createDemoSnapshot()), { atlas: blankAtlas, createCanvas: createTestCanvas });
const stage = { width: 800, height: 600 };

/** A canvas that receives input, driving a real renderer. */
function openCity() {
  const input = new EventTarget();
  const canvas = Object.assign(createTestCanvas(stage.width, stage.height), {
    style: {},
    setPointerCapture: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, ...stage }),
    addEventListener: input.addEventListener.bind(input),
    removeEventListener: input.removeEventListener.bind(input),
  }) as unknown as HTMLCanvasElement;
  const renderer = new CityRenderer(canvas, scene, createTestCanvas);
  renderer.resize(stage.width, stage.height, 1);

  const state = { hovered: null as number | null, selected: null as number | null };
  attachControls(canvas, renderer, {
    current: { onHover: (index) => (state.hovered = index), onSelect: (index) => (state.selected = index) },
  });
  const fire = (type: string, props: object) => input.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props));
  const pointer = (type: string, x: number, y: number, props: object = {}) =>
    fire(type, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: y, ...props });
  const touch = (type: string, pointerId: number, x: number, y: number) => pointer(type, x, y, { pointerId, pointerType: 'touch' });

  // Ten art pixels above the pavement, which sits 48 above the bottom edge.
  const wall = () => stage.height - 58 * renderer.scale;
  /** Where on screen a building starts. */
  const leftEdge = (index: number) => {
    for (let x = 0; x < stage.width; x++) if (renderer.pick(x, wall()) === index) return x;
    throw new Error(`Building ${index} is not on screen`);
  };
  return { renderer, state, fire, pointer, touch, wall, leftEdge };
}

beforeEach(() => {
  vi.stubGlobal('window', { devicePixelRatio: 1 });
  vi.stubGlobal('WheelEvent', { DOM_DELTA_LINE: 1 });
  // Frames are never drawn: only where the camera goes matters here.
  vi.stubGlobal('requestAnimationFrame', () => 1);
});
afterEach(() => vi.unstubAllGlobals());

describe('hovering', () => {
  it('lets go of a building when the keyboard moves the city', () => {
    const { state, pointer, fire, wall } = openCity();
    pointer('pointermove', 400, wall());
    expect(state.hovered).not.toBeNull();
    fire('keydown', { key: 'ArrowRight' });
    expect(state.hovered).toBeNull();
  });

  it.each([
    ['swiping sideways', { deltaX: 300, deltaY: 0 }],
    ['zooming out at the end of the street', { deltaX: 0, deltaY: 170 }],
  ])('follows what is under the pointer after %s', (_how, wheel) => {
    const { renderer, state, pointer, fire, wall } = openCity();
    renderer.zoomTo(5, 400, 600);
    renderer.panBy(99_999, 0);
    const y = wall();
    pointer('pointermove', 600, y);
    const before = state.hovered;
    fire('wheel', { deltaMode: 0, clientX: 600, clientY: y, ...wheel });
    expect(renderer.pick(600, y)).not.toBe(before);
    expect(state.hovered).toBe(renderer.pick(600, y));
  });
});

describe('the keyboard', () => {
  it.each([
    ['zooming the page', { key: '+', ctrlKey: true }],
    ['zooming the page on a Mac', { key: '-', metaKey: true }],
    ['going back a page', { key: 'ArrowLeft', altKey: true }],
  ])('leaves %s to the browser', (_what, keys) => {
    const { renderer, fire, wall } = openCity();
    const look = () => [renderer.scale, ...[100, 300, 500, 700].map((x) => renderer.pick(x, wall()))];
    const before = look();
    // dispatchEvent returns false when a listener has claimed the key for itself.
    expect(fire('keydown', keys)).toBe(true);
    expect(look()).toEqual(before);
  });

  it('zooms the city with plain + and −', () => {
    const { renderer, fire } = openCity();
    const before = renderer.scale;
    expect(fire('keydown', { key: '+' })).toBe(false);
    expect(renderer.scale).toBeGreaterThan(before);
    fire('keydown', { key: '-' });
    expect(renderer.scale).toBe(before);
  });
});

describe('pinching', () => {
  it('lets the finger that stays down go on dragging', () => {
    const { renderer, touch, wall, leftEdge } = openCity();
    touch('pointerdown', 1, 300, 500);
    touch('pointerdown', 2, 500, 500);
    touch('pointermove', 2, 520, 500);
    touch('pointerup', 2, 520, 500);
    const building = renderer.pick(400, wall())!;
    const before = leftEdge(building);
    touch('pointermove', 1, 360, 500);
    expect(leftEdge(building) - before).toBe(60);
  });

  it('does not count lifting the last finger as a tap', () => {
    const { state, touch, wall } = openCity();
    touch('pointerdown', 1, 300, wall());
    touch('pointerdown', 2, 500, wall());
    touch('pointerup', 2, 500, wall());
    touch('pointerup', 1, 300, wall());
    expect(state.selected).toBeNull();
  });
});

describe('tapping', () => {
  it('selects the building under the finger', () => {
    const { renderer, state, touch, wall } = openCity();
    touch('pointerdown', 1, 300, wall());
    touch('pointerup', 1, 301, wall());
    expect(state.selected).toBe(renderer.pick(301, wall()));
    expect(state.selected).not.toBeNull();
  });
});
