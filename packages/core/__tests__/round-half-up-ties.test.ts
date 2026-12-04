import { describe, expect, it } from 'vitest';
import {
  fromRgb,
  linearToSrgb,
  mix,
  parse,
  rgbToHex,
  srgbToLinearChannel,
  toHex,
  toRgb,
} from '../src/index.js';

// 8-bit rounding is round half up, and a value up to 1e-9 below a `.5` tie
// counts as the tie: conversion round trips land exact ties a few ulps low.

const BYTES = Array.from({ length: 255 }, (_, k) => k);

describe('8-bit rounding at .5 ties', () => {
  it('gives #808080 for the sRGB midpoint of black and white', () => {
    const midpoint = mix(parse('#000'), parse('#fff'), 0.5, { space: 'srgb' });
    expect(toHex(midpoint)).toBe('#808080');
    expect(toRgb(midpoint)).toEqual({ r: 128, g: 128, b: 128, alpha: 1 });
  });

  it('rounds every sRGB midpoint of adjacent bytes up, through OKLCH', () => {
    const misses: string[] = [];
    for (const k of BYTES) {
      for (const other of [0, 77, 200, 255]) {
        const lo = fromRgb({ r: k, g: other, b: 255 - k, alpha: 1 });
        const hi = fromRgb({ r: k + 1, g: other, b: 254 - k, alpha: 1 });
        const rgb = toRgb(mix(lo, hi, 0.5, { space: 'srgb' }));
        // r ties at k + 0.5 (up to k + 1); b ties at 254.5 - k (up to 255 - k).
        if (rgb.r !== k + 1 || rgb.g !== other || rgb.b !== 255 - k) {
          misses.push(`${k}/${other}: ${JSON.stringify(rgb)}`);
        }
      }
    }
    expect(misses).toEqual([]);
  });

  it('rounds exact and near ties up in rgbToHex and linearToSrgb', () => {
    for (const k of BYTES) {
      const up = k + 1;
      const hex = `#${up.toString(16).padStart(2, '0').repeat(3)}`;
      for (const value of [k + 0.5, k + 0.5 - 1e-11, k + 0.5 - 5e-10]) {
        expect(rgbToHex({ r: value, g: value, b: value, alpha: 1 })).toBe(hex);
      }
      const linear = srgbToLinearChannel((k + 0.5) / 255);
      expect(
        linearToSrgb({ r: linear, g: linear, b: linear, alpha: 1 }),
      ).toEqual({ r: up, g: up, b: up, alpha: 1 });
    }
  });

  it('leaves values clearly below a tie rounding down', () => {
    for (const k of BYTES) {
      const hex = `#${k.toString(16).padStart(2, '0').repeat(3)}`;
      for (const value of [k + 0.5 - 1e-6, k + 0.4999, k + 1e-9, k]) {
        expect(rgbToHex({ r: value, g: value, b: value, alpha: 1 })).toBe(hex);
      }
    }
  });
});
