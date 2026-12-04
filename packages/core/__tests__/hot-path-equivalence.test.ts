import { describe, expect, it } from 'vitest';
import { normalizeHue, rgbToHex } from '../src/index.js';

// The hot-path rewrites must match the formulas they replace bit for bit.
// These are those formulas, kept here as the reference.

function referenceNormalizeHue(hue: number): number {
  return ((hue % 360) + 360) % 360;
}

function referenceRgbToHex(r: number, g: number, b: number, alpha: number) {
  const byte = (value: number) =>
    Math.min(Math.max(Math.round(value), 0), 255)
      .toString(16)
      .padStart(2, '0');
  return `#${byte(r)}${byte(g)}${byte(b)}${alpha < 1 ? byte(alpha * 255) : ''}`;
}

/** Deterministic values in [0, 1). */
function* random(count: number, seed = 1): Generator<number> {
  let state = seed;
  for (let i = 0; i < count; i++) {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    yield state / 2 ** 32;
  }
}

describe('normalizeHue fast path', () => {
  it('matches ((h % 360) + 360) % 360 bit for bit', () => {
    const hues = [
      0,
      -0,
      180,
      -180,
      360,
      -360,
      720,
      -720,
      359.99999999999994,
      -359.99999999999994,
      -1e-300,
      1e-300,
      Number.MIN_VALUE,
      -Number.MIN_VALUE,
      1e20,
      -1e20,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ];
    for (const x of random(20000)) hues.push(x * 720 - 360);
    for (const x of random(2000, 7)) hues.push((x - 0.5) * 1e6);
    for (const hue of hues) {
      expect(
        Object.is(normalizeHue(hue), referenceNormalizeHue(hue)),
        String(hue),
      ).toBe(true);
    }
  });
});

describe('rgbToHex', () => {
  it('matches the per-channel formatter for every byte', () => {
    for (let v = 0; v < 256; v++) {
      expect(rgbToHex({ r: v, g: 255 - v, b: v ^ 0x5a, alpha: 1 })).toBe(
        referenceRgbToHex(v, 255 - v, v ^ 0x5a, 1),
      );
      expect(rgbToHex({ r: 0, g: 0, b: 0, alpha: v / 255 })).toBe(
        referenceRgbToHex(0, 0, 0, v / 255),
      );
    }
  });

  it('matches it for fractional and out-of-range channels', () => {
    const values = [...random(3000, 3)].map((x) => x * 300 - 20);
    for (let i = 0; i + 3 < values.length; i += 4) {
      const [r, g, b] = values.slice(i, i + 3);
      const alpha = values[i + 3] / 200;
      expect(rgbToHex({ r, g, b, alpha })).toBe(
        referenceRgbToHex(r, g, b, alpha),
      );
    }
  });
});
