import { describe, expect, it } from 'vitest';
import { contrastAPCA, parse, srgb, toLinearSrgbInto } from '../src/index.js';
import { contrastAPCAWithOptions } from '../src/plane/index.js';
import type { Color } from '../src/index.js';

// contrastAPCA without options takes a fast path (no display-model
// dispatch, clipped channels answered without pow). It must give the same
// bits as the general path, which `{}` and `{ gamut: srgb }` still take.

/** Deterministic values in [0, 1). */
function* random(count: number, seed = 1): Generator<number> {
  let state = seed;
  for (let i = 0; i < count; i++) {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    yield state / 2 ** 32;
  }
}

function colors(): Color[] {
  const list = [
    '#ffffff',
    '#000000',
    '#3b82f6',
    '#808080',
    '#ff0000',
    '#fffffe',
  ].map(parse);
  const r = random(8000, 9);
  for (let i = 0; i < 2000; i++) {
    const l = r.next().value! * 1.2 - 0.1;
    const c = r.next().value! < 0.1 ? 0 : r.next().value! * 0.45;
    list.push({ l, c, h: r.next().value! * 360, alpha: 1 });
  }
  list.push(
    { l: Number.NaN, c: 0, h: 0, alpha: 1 },
    { l: Number.POSITIVE_INFINITY, c: 0, h: 0, alpha: 1 },
    { l: 0.5, c: Number.NaN, h: 0, alpha: 1 },
  );
  return list;
}

describe('contrastAPCA option-less fast path', () => {
  it('matches the options path bit for bit', () => {
    const list = colors();
    for (let i = 0; i + 1 < list.length; i++) {
      const [a, b] = [list[i], list[i + 1]];
      const fast = contrastAPCA(a, b);
      for (const options of [
        {},
        { gamut: srgb },
        { precision: 'exact' as const },
      ]) {
        expect(Object.is(fast, contrastAPCA(a, b, options))).toBe(true);
        expect(Object.is(fast, contrastAPCAWithOptions(a, b, options))).toBe(
          true,
        );
      }
    }
  });

  // White's channels land a few ULPs below 1, where the fast path reads a
  // table instead of calling pow. Every gray and every near-white channel,
  // as text and as background, must still give the general path's bits.
  it('matches the options path for grays and near-white channels', () => {
    const ULP = 2 ** -53;
    const list: Color[] = [];
    for (let i = 0; i < 256; i++) {
      const hex = i.toString(16).padStart(2, '0');
      list.push(parse(`#${hex}${hex}${hex}`));
    }
    for (const css of ['#fff', 'white', 'oklch(1 0 0)', 'hsl(0 0% 100%)']) {
      list.push(parse(css));
    }
    // OKLCH grays: hue 0, -0 and NaN; zero and residual chroma, up to the
    // achromatic threshold.
    const chromas = [0, -0, 1e-17, 1e-16, 5e-16, 1e-15, 1e-12, 4e-6];
    for (let i = 0; i <= 400; i++) {
      for (const c of chromas) {
        for (const h of [0, -0, Number.NaN, 90, 200]) {
          list.push({ l: i / 400, c, h, alpha: 1 });
        }
      }
    }
    list.push({ l: -0, c: 0, h: 0, alpha: 1 });
    // Lightness a few ULPs either side of 1, so channels sweep the table.
    for (let k = -40; k <= 120; k++) {
      for (const c of chromas) {
        for (const h of [0, 45, 110, 200, 300]) {
          list.push({ l: 1 - k * ULP, c, h, alpha: 1 });
        }
      }
    }

    // Which table entries the list reaches (k = 0 for channels at or above 1).
    const hit = new Set<number>();
    const linear = { r: 0, g: 0, b: 0, alpha: 1 };
    for (const color of list) {
      toLinearSrgbInto(linear, color);
      for (const v of [linear.r, linear.g, linear.b]) {
        if (v > 1 - 16 * ULP) hit.add(Math.max(0, (1 - v) / ULP));
      }
    }
    expect([...hit].sort((x, y) => x - y)).toEqual(
      Array.from({ length: 16 }, (_, k) => k),
    );

    const partners = [
      '#ffffff',
      '#000000',
      '#777777',
      '#fffffe',
      '#3b82f6',
      '#1e293b',
    ].map(parse);
    let mismatches = 0;
    for (const color of list) {
      for (const partner of partners) {
        for (const [text, bg] of [
          [color, partner],
          [partner, color],
        ]) {
          const fast = contrastAPCA(text, bg);
          if (!Object.is(fast, contrastAPCAWithOptions(text, bg, {}))) {
            mismatches++;
          }
        }
      }
    }
    expect(mismatches).toBe(0);
  });
});
