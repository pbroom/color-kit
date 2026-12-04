import { describe, expect, it } from 'vitest';
import { contrastAPCA, parse, srgb } from '../src/index.js';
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
});
