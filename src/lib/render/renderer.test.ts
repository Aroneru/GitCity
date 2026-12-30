import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateCity } from '../city/layout';
import { createDemoSnapshot } from '../mock/demo';
import { CityRenderer } from './renderer';
import { buildScene } from './scene';
import { blankAtlas, createTestCanvas } from './test-canvas';

const scene = buildScene(generateCity(createDemoSnapshot()), { atlas: blankAtlas, createCanvas: createTestCanvas });

beforeEach(() => {
  // Frames are never drawn: only where the camera goes matters here.
  vi.stubGlobal('requestAnimationFrame', () => 1);
});
afterEach(() => vi.unstubAllGlobals());

describe('CityRenderer', () => {
  it('looks the same after moving to a screen with another pixel density', () => {
    const renderer = new CityRenderer(createTestCanvas(1, 1), scene, createTestCanvas);
    renderer.resize(800, 600, 1);
    renderer.zoomTo(4, 400, 600);
    const points = [50, 200, 350, 500, 650, 750].map((x) => ({ x, y: 600 - 58 * 4 }));
    const before = points.map(({ x, y }) => renderer.pick(x, y));
    expect(new Set(before).size).toBeGreaterThan(2);

    renderer.resize(800, 600, 1.5);
    expect(renderer.scale).toBe(6);
    expect(points.map(({ x, y }) => renderer.pick(x * 1.5, y * 1.5))).toEqual(before);
  });

  it('keeps its zoom through many small steps of browser zoom', () => {
    const renderer = new CityRenderer(createTestCanvas(1, 1), scene, createTestCanvas);
    renderer.resize(800, 600, 1);
    renderer.zoomTo(3, 400, 600);
    for (const dpr of [1.1, 1.25, 1.5, 1.75, 2]) renderer.resize(800 / dpr, 600 / dpr, dpr);
    expect(renderer.scale).toBe(6);
    for (const dpr of [1.75, 1.5, 1.25, 1.1, 1]) renderer.resize(800 / dpr, 600 / dpr, dpr);
    expect(renderer.scale).toBe(3);
  });
});
