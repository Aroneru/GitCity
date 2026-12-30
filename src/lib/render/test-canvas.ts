import type { CanvasFactory } from './canvas';
import { hexToRgb } from './glow';
import type { GlyphAtlas } from './glyphs';
import type { Rect } from './hit-test';

/**
 * A small in-memory Canvas 2D for tests, covering what the pixel layers use:
 * rectangles, images, transparency, adding and cutting out, and mirroring. It keeps
 * real pixels, so a test can draw a city and look at the result. There is no
 * text, smoothing or resizing.
 */
export const createTestCanvas: CanvasFactory = (width, height) => {
  const data = new Uint8ClampedArray(width * height * 4);
  const identity = { x: 0, y: 0, scaleX: 1, scaleY: 1 };
  let transform = identity;
  const saved: Array<{ transform: typeof identity; alpha: number; mode: string }> = [];

  const blend = (x: number, y: number, r: number, g: number, b: number, alpha: number) => {
    const source = alpha * ctx.globalAlpha;
    if (x < 0 || y < 0 || x >= width || y >= height || source <= 0) return;
    const i = (y * width + x) * 4;
    const under = data[i + 3] / 255;
    if (ctx.globalCompositeOperation === 'destination-out') {
      data[i + 3] = under * (1 - source) * 255;
      return;
    }
    const add = ctx.globalCompositeOperation === 'lighter';
    const kept = add ? under : under * (1 - source);
    const out = Math.min(1, source + kept);
    data[i] = (r * source + data[i] * kept) / out;
    data[i + 1] = (g * source + data[i + 1] * kept) / out;
    data[i + 2] = (b * source + data[i + 2] * kept) / out;
    data[i + 3] = out * 255;
  };

  /** Visit every pixel whose center is inside a rectangle, with its position in the caller's coordinates. */
  const cover = (x: number, y: number, w: number, h: number, visit: (px: number, py: number, ux: number, uy: number) => void) => {
    const { x: tx, y: ty, scaleX, scaleY } = transform;
    const xs = [tx + x * scaleX, tx + (x + w) * scaleX].sort((a, b) => a - b);
    const ys = [ty + y * scaleY, ty + (y + h) * scaleY].sort((a, b) => a - b);
    for (let py = Math.max(0, Math.round(ys[0])); py < Math.min(height, Math.round(ys[1])); py++) {
      for (let px = Math.max(0, Math.round(xs[0])); px < Math.min(width, Math.round(xs[1])); px++) {
        visit(px, py, (px + 0.5 - tx) / scaleX, (py + 0.5 - ty) / scaleY);
      }
    }
  };

  const ctx = {
    fillStyle: '#000000',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    imageSmoothingEnabled: false,
    save: () => void saved.push({ transform, alpha: ctx.globalAlpha, mode: ctx.globalCompositeOperation }),
    restore: () => {
      const last = saved.pop();
      if (last) [transform, ctx.globalAlpha, ctx.globalCompositeOperation] = [last.transform, last.alpha, last.mode];
    },
    translate: (x: number, y: number) => {
      transform = { ...transform, x: transform.x + x * transform.scaleX, y: transform.y + y * transform.scaleY };
    },
    scale: (x: number, y: number) => {
      transform = { ...transform, scaleX: transform.scaleX * x, scaleY: transform.scaleY * y };
    },
    fillRect: (x: number, y: number, w: number, h: number) => {
      const [r, g, b] = hexToRgb(ctx.fillStyle);
      cover(x, y, w, h, (px, py) => blend(px, py, r, g, b, 1));
    },
    clearRect: (x: number, y: number, w: number, h: number) => {
      cover(x, y, w, h, (px, py) => data.fill(0, (py * width + px) * 4, (py * width + px) * 4 + 4));
    },
    drawImage: (image: HTMLCanvasElement, ...at: number[]) => {
      const [sx, sy, sw, sh, dx, dy, dw, dh] = at.length === 8 ? at : [0, 0, image.width, image.height, at[0], at[1], at[2] ?? image.width, at[3] ?? image.height];
      // A canvas drawn onto itself reads what was there before.
      const source = readPixels(image).slice();
      cover(dx, dy, dw, dh, (px, py, ux, uy) => {
        const x = sx + Math.floor(((ux - dx) / dw) * sw);
        const y = sy + Math.floor(((uy - dy) / dh) * sh);
        if (x < 0 || y < 0 || x >= image.width || y >= image.height) return;
        const i = (y * image.width + x) * 4;
        blend(px, py, source[i], source[i + 1], source[i + 2], source[i + 3] / 255);
      });
    },
    createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: () => ({ width, height, data: data.slice() }),
    putImageData: (image: ImageData) => data.set(image.data),
  };
  return { width, height, data, getContext: () => ctx } as unknown as HTMLCanvasElement;
};

function readPixels(canvas: HTMLCanvasElement): Uint8ClampedArray {
  return (canvas as unknown as { data: Uint8ClampedArray }).data;
}

/** How many pixels differ between two canvases of the same size, within `area` if given. */
export function changedPixels(a: HTMLCanvasElement, b: HTMLCanvasElement, area: Rect = { x: 0, y: 0, w: a.width, h: a.height }): number {
  const [before, after] = [a, b].map((canvas) => new Uint32Array(readPixels(canvas).buffer));
  let changed = 0;
  for (let y = Math.max(0, area.y); y < Math.min(a.height, area.y + area.h); y++) {
    for (let x = Math.max(0, area.x); x < Math.min(a.width, area.x + area.w); x++) {
      if (before[y * a.width + x] !== after[y * a.width + x]) changed++;
    }
  }
  return changed;
}

/** The color of one pixel, as #rrggbb. */
export function pixelAt(canvas: HTMLCanvasElement, x: number, y: number): string {
  const i = (y * canvas.width + x) * 4;
  return `#${[...readPixels(canvas).slice(i, i + 3)].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

export function isOpaque(canvas: HTMLCanvasElement, x: number, y: number): boolean {
  return readPixels(canvas)[(y * canvas.width + x) * 4 + 3] === 255;
}

/** Signs without lettering, since the test canvas has no fonts. */
export const blankAtlas: GlyphAtlas = {
  glyph: () => ({ advance: 16, bits: new Uint8Array(16 * 16) }),
};
