/**
 * CIE XYZ, CIE Lab (D50) and the CSS Color 4 predefined RGB spaces that are
 * only needed for parsing (`lab()`, `lch()` and `color()`) and for the
 * CIELAB-based color difference (`deltaE2000`).
 *
 * Matrices are the full float64 values from CSS Color 4 (sample code in
 * https://www.w3.org/TR/css-color-4/#color-conversion-code), which colorjs.io
 * uses too: RGB -> XYZ matrices are derived from each space's primaries and
 * white point, and D50 <-> D65 adaptation is linear Bradford.
 */

import type { Color, LinearRgb } from '../types.js';
import { fromLinearSrgbInto } from './into.js';
import { decodeMatrix3, type Matrix3 } from './matrices.js';
import { applyMatrix3Into } from './rec2020.js';

export type Vec3 = [number, number, number];

/** CIE XYZ (D65) -> linear sRGB. */
export const XYZ_D65_TO_LINEAR_SRGB: Matrix3 = /* @__PURE__ */ decodeMatrix3(
  // 3.2409699419045226, -1.537383177570094, -0.4986107602930034
  // -0.9692436362808796, 1.8759675015077202, 0.04155505740717559
  // 0.05563007969699366, -0.20397695888897652, 1.0569715142428786
  'QAntgaYeZD2/+JkfGlFYiL/f6T0bORjnv+8ECzr11wQ//gP2f7VaET+lRrRZGC1yP6x7i7nx5nW/yhvqv8hojT/w6Vr2Z6DR',
);

/** Linear sRGB -> CIE XYZ (D65); the inverse of the matrix above. */
export const LINEAR_SRGB_TO_XYZ_D65: Matrix3 = /* @__PURE__ */ decodeMatrix3(
  // 0.41239079926595934, 0.357584339383878, 0.1804807884018343
  // 0.21263900587151027, 0.715168678767756, 0.07219231536073371
  // 0.01933081871559182, 0.11919477979462598, 0.9505321522496607
  'P9pknGEBMK4/1uKpbM3LGD/HGf6V3v+SP8s3wUQJOjM/5uKpbM3LGD+yezIRfzLbP5PLdUjA5Hw/voOMkRJkHj/uasJndq5f',
);

/** CIE XYZ (D65) -> CIE XYZ (D50), linear Bradford chromatic adaptation. */
export const XYZ_D65_TO_XYZ_D50: Matrix3 = /* @__PURE__ */ decodeMatrix3(
  // 1.0479297925449969, 0.022946870601609652, -0.05019226628920524
  // 0.02962780877005599, 0.9904344267538799, -0.017073799063418826
  // -0.009243040646204504, 0.015055191490298152, 0.7518742814281371
  'P/DEUge3wdk/l39iax4qDr+pssz8ctIuP55WwJbgzR4/77Gjifexib+Re8tCYijwv4LuA+pUEHo/jtVBmK/RHD/oD1qnLf7D',
);

/** CIE XYZ (D50) -> CIE XYZ (D65), linear Bradford chromatic adaptation. */
export const XYZ_D50_TO_XYZ_D65: Matrix3 = /* @__PURE__ */ decodeMatrix3(
  // 0.955473421488075, -0.02309845494876471, 0.06325924320057072
  // -0.0283697093338637, 1.0099953980813041, 0.021041441191917323
  // 0.012314014864481998, -0.020507649298898964, 1.330365926242124
  'P+6TPP8vode/l6cfEl9OvD+wMcH8t1Zev50M8vck1XY/8Cjw7z3qTT+Vi+M3HrZEP4k4FxkA1fC/lP/1DDn3jD/1SS3IDsNC',
);

// Rec. 2020 is also a gamut target, so its matrices live with the sRGB and
// Display P3 ones.
export { LINEAR_REC2020_TO_XYZ_D65 } from './matrices.js';

/** Linear A98 RGB -> CIE XYZ (D65). */
export const LINEAR_A98_RGB_TO_XYZ_D65: Matrix3 = /* @__PURE__ */ decodeMatrix3(
  // 0.5766690429101305, 0.1855582379065463, 0.1882286462349947
  // 0.29734497525053605, 0.6273635662554661, 0.07529145849399788
  // 0.02703136138641234, 0.07068885253582723, 0.9913375368376388
  'P+J0EqL9RKk/x8BfUafvvj/IF+BT3/S4P9MHszgVLs4/5BNcwfic7T+zRk0P5l1gP5uuG/R75vU/shiqJdVI9z/vuQl/gHmv',
);

/** Linear ProPhoto RGB -> CIE XYZ (D50). */
export const LINEAR_PROPHOTO_RGB_TO_XYZ_D50: Matrix3 =
  /* @__PURE__ */ decodeMatrix3(
    // 0.7977666449006423, 0.13518129740053308, 0.0313477341283922
    // 0.2880748288194013, 0.711835234241873, 0.00008993693872564
    // 0, 0, 0.8251046025104602
    'P+mHTeo2A08/wU2e6a7dqD+gDM9pxTIQP9Jv0WglIMw/5sdar2ay8j8Xk5DXlOirAAAAAAAAAAAAAAAAAAAAAD/qZ0HEcffc',
  );

/** D50 reference white (CIE XYZ, Y = 1), from its xy chromaticity. */
const D50_X = 0.3457 / 0.3585;
const D50_Z = (1 - 0.3457 - 0.3585) / 0.3585;

/** CIE Lab constants: κ = 29³/3³ and ε = 6³/29³. */
const KAPPA = 24389 / 27;
const EPSILON = 216 / 24389;

/**
 * Convert CIE Lab (D50; L 0-100) to CIE XYZ (D50), returned with X, Y and Z
 * in the `r`, `g` and `b` fields so it can go straight to
 * {@link fromXyzInto}.
 */
export function labToXyzD50(
  L: number,
  a: number,
  b: number,
  alpha: number,
): LinearRgb {
  const fy = (L + 16) / 116;
  const fx = a / 500 + fy;
  const fz = fy - b / 200;
  // `t > 6 / 29` is `t³ > ε`, written as colorjs.io / CSS Color 4 do.
  const f = (t: number) => (t > 6 / 29 ? t ** 3 : (116 * t - 16) / KAPPA);
  return {
    r: f(fx) * D50_X,
    g: L > KAPPA * EPSILON ? fy ** 3 : L / KAPPA,
    b: f(fz) * D50_Z,
    alpha,
  };
}

/**
 * Convert CIE XYZ (D50; X, Y and Z in the `r`, `g` and `b` fields) to CIE
 * Lab (D50; L 0-100). Inputs are not clamped, so out-of-gamut (including
 * negative) XYZ goes through the linear segment.
 */
export function xyzD50ToLab(xyz: LinearRgb): Vec3 {
  const f = (t: number) =>
    t > EPSILON ? Math.cbrt(t) : (KAPPA * t + 16) / 116;
  const fx = f(xyz.r / D50_X);
  const fy = f(xyz.g);
  const fz = f(xyz.b / D50_Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/**
 * Convert CIE XYZ (D65, or D50 when `d50` is set) to a Color, writing into
 * `out`. X, Y and Z are read from `xyz.r`, `xyz.g` and `xyz.b`, and `xyz` is
 * overwritten (it ends up holding linear sRGB).
 */
export function fromXyzInto(out: Color, xyz: LinearRgb, d50: boolean): Color {
  if (d50) applyMatrix3Into(xyz, XYZ_D50_TO_XYZ_D65, xyz);
  return fromLinearSrgbInto(
    out,
    applyMatrix3Into(xyz, XYZ_D65_TO_LINEAR_SRGB, xyz),
  );
}
