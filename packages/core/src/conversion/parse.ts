/**
 * CSS Color 4 string parser.
 *
 * The input is split into a function name and its component tokens, and every
 * token is validated against the CSS `<number>` grammar before conversion, so
 * malformed input throws instead of producing `NaN` channels.
 */

import type { Color, LinearRgb } from '../types.js';
import {
  LINEAR_P3_TO_LINEAR_SRGB,
  LINEAR_SRGB_TO_LMS,
  LMS_TO_OKLAB,
  type Matrix3,
} from './matrices.js';
import {
  clamp,
  degToRad,
  isAchromatic,
  normalizeHue,
  radToDeg,
  srgbToLinearChannel,
} from '../utils/index.js';
import { hslToRgbUnrounded } from './hsl.js';
import { fromLinearSrgbInto, fromRgbInto } from './into.js';
import { namedColorHex } from './named-colors.js';
import { oklabToOklchInto } from './oklch.js';
import { applyMatrix3Into } from './rec2020.js';
import {
  fromXyzInto,
  labToXyzD50,
  LINEAR_A98_RGB_TO_XYZ_D65,
  LINEAR_PROPHOTO_RGB_TO_XYZ_D50,
  LINEAR_REC2020_TO_XYZ_D65,
} from './xyz.js';

/** CSS `<number>` with an optional `%` or angle unit. */
const TOKEN =
  /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(%|deg|g?rad|turn)?$/;

/** Degrees per angle unit. */
const DEGREES: Record<string, number> = {
  deg: 1,
  grad: 0.9,
  rad: 180 / Math.PI,
  turn: 360,
};

/** Component kind for hues: a number (degrees) or an angle. */
const HUE = 0;

// `[\s\S]*` (not `.*`) so the arguments may span lines: CSS whitespace
// (space, tab, LF, CR, FF) is valid between components.
const FUNCTION = /^(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(([\s\S]*)\)$/;

function fail(input: string, reason = ''): never {
  throw new Error(`Unable to parse color: "${input}"${reason}`);
}

/** Linear-light value of each 8-bit sRGB channel, built on first use. */
let byteToLinear: Float64Array | undefined;

/**
 * Decode the hex digits of `s` from index `start` (3, 4, 6 or 8 of them) to
 * a Color, or return undefined when they are not valid hex. Bit-identical to
 * `fromRgbInto(out, hexToRgb(...))`: the table holds exactly
 * `srgbToLinearChannel(byte / 255)`, and the rest is linearRgbToOklabInto
 * then oklabToOklchInto, the same operations in the same order on locals.
 */
function parseHexDigits(s: string, start: number): Color | undefined {
  const n = s.length - start;
  const short = n === 3 || n === 4;
  if (!short && n !== 6 && n !== 8) return undefined;
  // Every channel as a byte: short forms repeat each digit (`a` is `aa`).
  const shift = short ? 8 : 4;
  const scale = short ? 17 : 1;
  let v = 0;
  for (let i = start; i < s.length; i++) {
    let d = s.charCodeAt(i);
    // 0-9, then a-f in either case (`| 32` lowercases ASCII letters).
    d = d >= 48 && d <= 57 ? d - 48 : (d | 32) >= 97 ? (d | 32) - 87 : 16;
    if (d > 15) return undefined;
    v = (v << shift) | (d * scale);
  }
  let alpha = 1;
  // 4 and 8 digits carry alpha (the only valid lengths divisible by 4).
  if (!(n & 3)) {
    alpha = (v & 255) / 255;
    v >>>= 8;
  }
  let lut = byteToLinear;
  if (!lut) {
    lut = byteToLinear = new Float64Array(256);
    for (let i = 0; i < 256; i++) lut[i] = srgbToLinearChannel(i / 255);
  }
  const r = lut[v >> 16];
  const g = lut[(v >> 8) & 255];
  const b = lut[v & 255];
  // linearRgbToOklabInto, then oklabToOklchInto, on locals: writing through
  // their scratch objects costs about a third of this function's time.
  const M1R = LINEAR_SRGB_TO_LMS[0];
  const M1G = LINEAR_SRGB_TO_LMS[1];
  const M1B = LINEAR_SRGB_TO_LMS[2];
  const M2 = LMS_TO_OKLAB;
  const l_ = Math.cbrt(M1R[0] * r + M1R[1] * g + M1R[2] * b);
  const m_ = Math.cbrt(M1G[0] * r + M1G[1] * g + M1G[2] * b);
  const s_ = Math.cbrt(M1B[0] * r + M1B[1] * g + M1B[2] * b);
  const A = M2[1][0] * l_ + M2[1][1] * m_ + M2[1][2] * s_;
  const B = M2[2][0] * l_ + M2[2][1] * m_ + M2[2][2] * s_;
  const c = Math.sqrt(A * A + B * B);
  return {
    l: M2[0][0] * l_ + M2[0][1] * m_ + M2[0][2] * s_,
    c,
    h: isAchromatic(c) ? 0 : normalizeHue(radToDeg(Math.atan2(B, A))),
    alpha,
  };
}

/** Sign-preserving power, the transfer shape of the `color()` RGB spaces. */
function signedPow(value: number, exponent: number): number {
  return Math.sign(value) * Math.abs(value) ** exponent;
}

/**
 * Parse a CSS color string into a Color.
 *
 * Supports CSS Color 4: hex (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`), the
 * 148 named colors and `transparent`, `rgb()` / `rgba()` and `hsl()` /
 * `hsla()` (modern space syntax and legacy comma syntax), `hwb()`, `lab()`,
 * `lch()`, `oklab()`, `oklch()`, and `color()` with `srgb`, `srgb-linear`,
 * `display-p3`, `rec2020`, `a98-rgb`, `prophoto-rgb`, `xyz`, `xyz-d65` and
 * `xyz-d50`. Components accept numbers, percentages, and `none` (a missing
 * component, which CSS treats as `0`; not allowed in legacy comma syntax).
 * Hues accept `deg`, `grad`, `rad` and `turn`, and the result's hue is
 * normalized to `[0, 360)`. Input is trimmed and case-insensitive. Colors
 * outside sRGB (wide-gamut `color()`, `oklch()`, `lab()`, ...) keep their
 * full chroma; nothing is gamut mapped.
 *
 * Use {@link tryParse} to get `null` instead of an exception.
 *
 * @param input - CSS color string
 * @returns A new OKLCH {@link Color}
 * @throws {Error} When `input` is not a supported, well-formed CSS color:
 *   unknown names or functions, invalid hex digits or lengths, the wrong
 *   number of components, malformed numbers (`1.2.3`), units a component
 *   does not accept, and values that overflow to `Infinity` as written or
 *   after conversion
 * @throws {TypeError} When `input` is not a string
 * @see {@link toCss}
 *
 * @example
 * ```ts
 * import { parse, toCss, toHex } from '@pbroom/color-kit';
 *
 * parse('oklch(0.7 0.15 30)'); // → { l: 0.7, c: 0.15, h: 30, alpha: 1 }
 * toCss(parse('rebeccapurple'), 'oklch'); // → 'oklch(0.4403 0.1603 303.37)'
 * parse('rgb(59 130 246 / 50%)').alpha; // → 0.5
 * toHex(parse('color(display-p3 1 0 0)')); // → '#ff0000' (clipped by toHex)
 * parse('not-a-color'); // throws Error: Unable to parse color: "not-a-color"
 * ```
 */
export function parse(input: string): Color {
  // Fast path for a bare hex literal: no trim, lowercase or name lookup.
  // Anything it rejects (surrounding whitespace, bad digits) takes the
  // general path below, which accepts or throws exactly as before.
  if (typeof input === 'string' && input.charCodeAt(0) === 35) {
    const hex = parseHexDigits(input, 1);
    if (hex) return hex;
  }
  const str = input.trim().toLowerCase();
  const out: Color = { l: 0, c: 0, h: 0, alpha: 1 };

  if (str[0] === '#') return parseHexDigits(str, 1) ?? fail(input);
  const named = namedColorHex(str);
  if (named) return parseHexDigits(named, 0) ?? fail(input);

  const fn = FUNCTION.exec(str);
  if (!fn) fail(input);
  const name = fn[1];
  const body = fn[2].trim();
  const legacy = body.includes(',');

  let parts: string[];
  let alphaToken: string | undefined;
  if (legacy) {
    // Legacy comma syntax: `rgb(r, g, b[, a])`, `hsl(h, s, l[, a])`.
    if (!/^(rgb|hsl)/.test(name)) fail(input);
    parts = body.split(',').map((part) => part.trim());
    if (parts.length === 4) alphaToken = parts.pop();
  } else {
    const slash = body.split('/');
    if (slash.length > 2) fail(input);
    parts = slash[0].trim().split(/\s+/);
    if (slash.length === 2) alphaToken = slash[1].trim();
  }
  const space = name === 'color' ? parts.shift() : name;
  // `color(<space> c1 c2 c3)`: only the predefined spaces below are valid
  // (without this check `color(rgb 1 0 0)` would dispatch to the top-level
  // `rgb()` handler). Each space decodes its transfer function, then
  // reaches linear sRGB directly (`xyz` 0) or through CIE XYZ D65 (1) or
  // D50 (2).
  let decode: ((c: number) => number) | undefined;
  let matrix: Matrix3 | undefined;
  let xyz = 0;
  if (name === 'color') {
    switch (space) {
      case 'srgb':
        // Sign-extended sRGB transfer function (CSS Color 4).
        decode = srgbToLinearChannel;
        break;
      case 'srgb-linear':
        break;
      case 'display-p3':
        decode = srgbToLinearChannel;
        matrix = LINEAR_P3_TO_LINEAR_SRGB;
        break;
      case 'rec2020':
        // BT.1886 reference EOTF (pure 2.4 gamma), as in CSS Color 4.
        decode = (c) => signedPow(c, 2.4);
        matrix = LINEAR_REC2020_TO_XYZ_D65;
        xyz = 1;
        break;
      case 'a98-rgb':
        decode = (c) => signedPow(c, 563 / 256);
        matrix = LINEAR_A98_RGB_TO_XYZ_D65;
        xyz = 1;
        break;
      case 'prophoto-rgb':
        decode = (c) => (Math.abs(c) < 16 / 512 ? c / 16 : signedPow(c, 1.8));
        matrix = LINEAR_PROPHOTO_RGB_TO_XYZ_D50;
        xyz = 2;
        break;
      case 'xyz-d50':
        xyz = 2;
        break;
      case 'xyz':
      case 'xyz-d65':
        xyz = 1;
        break;
      default:
        fail(input);
    }
  }
  if (parts.length !== 3) fail(input);
  if (legacy) {
    // Legacy comma syntax is stricter than the modern one: rgb() channels
    // are all numbers or all percentages, and hsl() saturation and lightness
    // are percentages.
    const [p0, p1, p2] = parts.map((part) => part.endsWith('%'));
    if (name[0] === 'r' ? p0 !== p1 || p1 !== p2 : !(p1 && p2)) fail(input);
  }

  /**
   * Parse one component. `kind` is the value `100%` maps to, or `HUE` for a
   * hue (number of degrees or an angle). Throws for malformed numbers, units
   * the component does not accept, `none` in legacy syntax, and values that
   * overflow to `Infinity`.
   */
  const component = (token: string, kind: number): number => {
    if (token === 'none' && !legacy) return 0;
    const match = TOKEN.exec(token);
    if (!match) fail(input);
    const unit = match[2];
    let value = +match[1];
    if (unit === '%') {
      if (kind === HUE) fail(input);
      value = (value / 100) * kind;
    } else if (unit) {
      if (kind !== HUE) fail(input);
      value *= DEGREES[unit];
    }
    if (!Number.isFinite(value)) fail(input, ' (non-finite component)');
    return value;
  };

  const alpha =
    alphaToken === undefined ? 1 : clamp(component(alphaToken, 1), 0, 1);
  out.alpha = alpha;
  const [x, y, z] = parts;

  switch (space) {
    case 'rgb':
    case 'rgba':
      fromRgbInto(out, {
        r: clamp(component(x, 255), 0, 255),
        g: clamp(component(y, 255), 0, 255),
        b: clamp(component(z, 255), 0, 255),
        alpha,
      });
      break;
    case 'hsl':
    case 'hsla':
      fromRgbInto(
        out,
        hslToRgbUnrounded({
          h: component(x, HUE),
          // CSS Color 4 clamps negative saturation to 0% at parse time.
          s: Math.max(0, component(y, 100)),
          l: component(z, 100),
          alpha,
        }),
      );
      break;
    case 'hwb': {
      // CSS Color 4 hwbToRgb: scale the pure hue by (1 - w - b), then add w;
      // when w + b >= 1 the result is the gray w / (w + b).
      const pure = hslToRgbUnrounded({
        h: component(x, HUE),
        s: 100,
        l: 50,
        alpha,
      });
      const white = component(y, 100) / 100;
      const black = component(z, 100) / 100;
      const sum = white + black;
      const mix = (channel: number) =>
        sum >= 1 ? (white / sum) * 255 : channel * (1 - sum) + white * 255;
      fromRgbInto(out, {
        r: mix(pure.r),
        g: mix(pure.g),
        b: mix(pure.b),
        alpha,
      });
      break;
    }
    case 'lab':
    case 'lch': {
      // CSS clamps lightness to [0, 100] and chroma to >= 0 at parse time.
      const L = clamp(component(x, 100), 0, 100);
      let a: number;
      let b: number;
      if (space === 'lab') {
        a = component(y, 125);
        b = component(z, 125);
      } else {
        const C = Math.max(0, component(y, 150));
        const H = degToRad(component(z, HUE));
        a = C * Math.cos(H);
        b = C * Math.sin(H);
      }
      fromXyzInto(out, labToXyzD50(L, a, b, alpha), true);
      break;
    }
    case 'oklab':
      oklabToOklchInto(out, {
        L: clamp(component(x, 1), 0, 1),
        a: component(y, 0.4),
        b: component(z, 0.4),
        alpha,
      });
      break;
    case 'oklch':
      out.l = clamp(component(x, 1), 0, 1);
      out.c = Math.max(0, component(y, 0.4));
      out.h = component(z, HUE);
      break;
    default: {
      // color(<space> c1 c2 c3): numbers or percentages (100% = 1).
      const v: LinearRgb = {
        r: component(x, 1),
        g: component(y, 1),
        b: component(z, 1),
        alpha,
      };
      if (decode) {
        v.r = decode(v.r);
        v.g = decode(v.g);
        v.b = decode(v.b);
      }
      if (matrix) applyMatrix3Into(v, matrix, v);
      if (xyz) fromXyzInto(out, v, xyz > 1);
      else fromLinearSrgbInto(out, v);
    }
  }

  out.h = normalizeHue(out.h);
  // Finite components can still overflow inside a conversion (for example
  // `color(srgb 1e300 0 0)`), so check the result too. `h >= 0` rejects NaN.
  if (!(Number.isFinite(out.l) && Number.isFinite(out.c) && out.h >= 0)) {
    fail(input, ' (non-finite component)');
  }
  return out;
}

/**
 * Like {@link parse}, but returns `null` instead of throwing when `input` is
 * not a supported, well-formed CSS color (or not a string). Never throws.
 *
 * @param input - CSS color string
 * @returns The parsed {@link Color}, or `null`
 * @see {@link parse}
 *
 * @example
 * ```ts
 * import { toHex, tryParse } from '@pbroom/color-kit';
 *
 * const color = tryParse('#3b82f6');
 * color && toHex(color); // → '#3b82f6'
 * tryParse('#gggggg'); // → null
 * ```
 */
export function tryParse(input: string): Color | null {
  try {
    return parse(input);
  } catch {
    return null;
  }
}
