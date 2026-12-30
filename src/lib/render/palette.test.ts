import { describe, expect, it } from 'vitest';
import { hexToRgb } from './glow';
import { PEOPLE, STREET_COLORS } from './palette';

/** WCAG contrast ratio between two colors, from 1 (the same) to 21. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, b] = hexToRgb(hex).map((channel) => {
      const c = channel / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('PEOPLE', () => {
  const dressed = [...Object.entries(PEOPLE.outfits), ...Object.entries(PEOPLE.riders)];

  it.each(dressed)('dresses %s in colors that show up on a dark street', (_name, clothes) => {
    for (const backdrop of [STREET_COLORS.road, STREET_COLORS.sidewalk]) {
      expect(contrast(clothes.top, backdrop)).toBeGreaterThanOrEqual(2.4);
      expect(contrast(clothes.legs, backdrop)).toBeGreaterThanOrEqual(1.6);
    }
  });
});
