import type { CityRenderer } from '@/lib/render/renderer';

/**
 * Keep a renderer matched to its canvas: fitted to its size and the screen's
 * pixel density, and paused while it is scrolled out of view.
 * Returns a function that stops watching.
 */
export function trackCanvas(canvas: HTMLCanvasElement, renderer: CityRenderer, openingFocus: number | null = null): () => void {
  const fit = () => renderer.resize(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio || 1, openingFocus);
  const resizes = new ResizeObserver(fit);
  resizes.observe(canvas);

  // Moving to a screen with another pixel density doesn't resize the canvas, so it needs its own watch,
  // set anew each time because the query only matches the density it was made for.
  let density: MediaQueryList | null = null;
  const watchDensity = () => {
    density?.removeEventListener('change', watchDensity);
    density = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    density.addEventListener('change', watchDensity);
    fit();
  };
  watchDensity();

  const visibility = new IntersectionObserver(([entry]) => renderer.setVisible(entry.isIntersecting));
  visibility.observe(canvas);

  return () => {
    resizes.disconnect();
    density?.removeEventListener('change', watchDensity);
    visibility.disconnect();
  };
}
