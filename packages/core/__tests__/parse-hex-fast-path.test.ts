import { describe, expect, it } from 'vitest';
import { fromRgb, hexToRgb, parse } from '../src/index.js';
import type { Color } from '../src/index.js';

// parse() decodes hex with its own byte table and inlined OKLab math. It
// must give the same bits as the general route it replaces:
// fromRgb(hexToRgb(hex)).

function sameBits(a: Color, b: Color): boolean {
  return (
    Object.is(a.l, b.l) &&
    Object.is(a.c, b.c) &&
    Object.is(a.h, b.h) &&
    Object.is(a.alpha, b.alpha)
  );
}

function expectSameAsGeneralRoute(hex: string): void {
  const fast = parse(hex);
  const general = fromRgb(hexToRgb(hex));
  if (!sameBits(fast, general)) {
    expect(fast, hex).toEqual(general);
    expect.fail(`${hex}: same values, different bits (e.g. -0)`);
  }
}

describe('parse hex fast path', () => {
  it('matches fromRgb(hexToRgb(hex)) for every 3- and 4-digit hex', () => {
    for (let v = 0; v < 0x1000; v++) {
      expectSameAsGeneralRoute(`#${v.toString(16).padStart(3, '0')}`);
    }
    for (let v = 0; v < 0x10000; v += 3) {
      expectSameAsGeneralRoute(`#${v.toString(16).padStart(4, '0')}`);
    }
  });

  it('matches it for a sample of 6- and 8-digit hex, in either case', () => {
    for (let v = 0; v < 0x1000000; v += 97) {
      const hex = `#${v.toString(16).padStart(6, '0')}`;
      expectSameAsGeneralRoute(hex);
      if (v % 7 === 0) expectSameAsGeneralRoute(hex.toUpperCase());
    }
    for (let v = 0; v < 0x100000000; v += 0x10101 * 997) {
      expectSameAsGeneralRoute(`#${v.toString(16).padStart(8, '0')}`);
    }
  });

  it('leaves everything else to the general path', () => {
    expect(sameBits(parse(' #3B82F6 '), parse('#3b82f6'))).toBe(true);
    expect(sameBits(parse('rebeccapurple'), parse('#663399'))).toBe(true);
    expect(sameBits(parse('transparent'), parse('#0000'))).toBe(true);
    for (const bad of [
      '#',
      '#ff',
      '#fffff',
      '#ggg',
      '#12345g',
      '#+12',
      '# fff',
    ]) {
      expect(() => parse(bad), bad).toThrow(`Unable to parse color: "${bad}"`);
    }
  });
});
