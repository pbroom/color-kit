import type { Oklab, LinearRgb } from '../types.js';
import {
  LINEAR_SRGB_TO_LMS,
  LMS_TO_LINEAR_SRGB,
  LMS_TO_OKLAB,
  OKLAB_TO_LMS,
} from './matrices.js';

// Matrix rows are read inside each kernel rather than destructured at module
// scope: bundlers keep top-level destructuring (and property reads) even when
// nothing uses the result, which would pin all four matrices into any bundle
// that needs only one direction.

/**
 * Convert linear sRGB to OKLab, writing into `out` (allocation-free).
 * Based on Björn Ottosson's OKLab model, using the CSS Color 4 matrices
 * recalculated in float64 for a consistent D65 reference white.
 * https://bottosson.github.io/posts/oklab/
 *
 * @param out - Object to write the result into
 * @param rgb - Linear-light sRGB color (unclamped)
 * @returns `out`
 * @see {@link linearRgbToOklab}
 *
 * @example
 * ```ts
 * import { linearRgbToOklabInto } from '@pbroom/color-kit';
 *
 * const lab = { L: 0, a: 0, b: 0, alpha: 1 };
 * linearRgbToOklabInto(lab, { r: 1, g: 0, b: 0, alpha: 1 });
 * lab.L; // → ≈ 0.628
 * ```
 */
export function linearRgbToOklabInto(out: Oklab, rgb: LinearRgb): Oklab {
  // Read every input field before writing `out` (see conversion/into.ts).
  const r = rgb.r;
  const g = rgb.g;
  const b = rgb.b;
  const alpha = rgb.alpha;
  // Rows are indexed, not destructured: array destructuring runs the
  // iterator protocol, which V8 does not fully optimize away here.
  const M1R = LINEAR_SRGB_TO_LMS[0];
  const M1G = LINEAR_SRGB_TO_LMS[1];
  const M1B = LINEAR_SRGB_TO_LMS[2];
  const M2L = LMS_TO_OKLAB[0];
  const M2A = LMS_TO_OKLAB[1];
  const M2B = LMS_TO_OKLAB[2];

  // Linear sRGB to LMS
  const l = M1R[0] * r + M1R[1] * g + M1R[2] * b;
  const m = M1G[0] * r + M1G[1] * g + M1G[2] * b;
  const s = M1B[0] * r + M1B[1] * g + M1B[2] * b;

  // Cube root (non-linear response)
  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  out.L = M2L[0] * l_ + M2L[1] * m_ + M2L[2] * s_;
  out.a = M2A[0] * l_ + M2A[1] * m_ + M2A[2] * s_;
  out.b = M2B[0] * l_ + M2B[1] * m_ + M2B[2] * s_;
  out.alpha = alpha;
  return out;
}

/**
 * Convert linear-light sRGB to OKLab.
 *
 * Based on Björn Ottosson's OKLab model, using the CSS Color 4 matrices
 * recalculated in float64 for a consistent D65 reference white
 * (https://bottosson.github.io/posts/oklab/). Inputs are not clamped, so
 * out-of-gamut linear values convert exactly.
 *
 * @param rgb - Linear-light sRGB color
 * @returns A new {@link Oklab}
 * @see {@link oklabToLinearRgb}
 * @see {@link linearRgbToOklabInto}
 *
 * @example
 * ```ts
 * import { linearRgbToOklab } from '@pbroom/color-kit';
 *
 * linearRgbToOklab({ r: 1, g: 0, b: 0, alpha: 1 });
 * // → ≈ { L: 0.628, a: 0.2249, b: 0.1258, alpha: 1 }
 * ```
 */
export function linearRgbToOklab(rgb: LinearRgb): Oklab {
  return linearRgbToOklabInto({ L: 0, a: 0, b: 0, alpha: 1 }, rgb);
}

/**
 * Convert OKLab to linear sRGB, writing into `out` (allocation-free). The
 * result is unclamped, so out-of-gamut colors keep channels outside `[0, 1]`.
 *
 * @param out - Object to write the result into
 * @param lab - OKLab color
 * @returns `out`
 * @see {@link oklabToLinearRgb}
 *
 * @example
 * ```ts
 * import { oklabToLinearRgbInto } from '@pbroom/color-kit';
 *
 * const linear = { r: 0, g: 0, b: 0, alpha: 1 };
 * oklabToLinearRgbInto(linear, { L: 0.7, a: 0.1, b: 0.1, alpha: 1 });
 * linear.r; // → ≈ 0.785
 * ```
 */
export function oklabToLinearRgbInto(out: LinearRgb, lab: Oklab): LinearRgb {
  // Read every input field before writing `out` (see conversion/into.ts).
  return oklabChannelsToLinearRgbInto(out, lab.L, lab.a, lab.b, lab.alpha);
}

/**
 * {@link oklabToLinearRgbInto} on scalar OKLab channels, for callers that
 * already have them (`toLinearSrgbInto` skips its OKLab scratch object).
 * Internal.
 */
export function oklabChannelsToLinearRgbInto(
  out: LinearRgb,
  L: number,
  a: number,
  b: number,
  alpha: number,
): LinearRgb {
  // OKLAB_TO_LMS has an all-ones first column, so only the a/b terms are
  // needed. Rows are indexed, not destructured (see linearRgbToOklabInto).
  const LMS = OKLAB_TO_LMS;
  const RL = LMS_TO_LINEAR_SRGB[0];
  const GL = LMS_TO_LINEAR_SRGB[1];
  const BL = LMS_TO_LINEAR_SRGB[2];

  // OKLAB to LMS (cube roots)
  const l_ = L + LMS[0][1] * a + LMS[0][2] * b;
  const m_ = L + LMS[1][1] * a + LMS[1][2] * b;
  const s_ = L + LMS[2][1] * a + LMS[2][2] * b;

  // Cube (undo non-linearity)
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  // LMS to linear sRGB
  out.r = RL[0] * l + RL[1] * m + RL[2] * s;
  out.g = GL[0] * l + GL[1] * m + GL[2] * s;
  out.b = BL[0] * l + BL[1] * m + BL[2] * s;
  out.alpha = alpha;
  return out;
}

/**
 * Convert OKLab to linear-light sRGB. The result is unclamped, so
 * out-of-gamut colors keep channels outside `[0, 1]`.
 *
 * @param lab - OKLab color
 * @returns A new {@link LinearRgb}
 * @see {@link linearRgbToOklab}
 * @see {@link oklabToLinearRgbInto}
 *
 * @example
 * ```ts
 * import { oklabToLinearRgb } from '@pbroom/color-kit';
 *
 * oklabToLinearRgb({ L: 0.7, a: 0.1, b: 0.1, alpha: 1 });
 * // → ≈ { r: 0.785, g: 0.2117, b: 0.0769, alpha: 1 }
 * ```
 */
export function oklabToLinearRgb(lab: Oklab): LinearRgb {
  return oklabToLinearRgbInto({ r: 0, g: 0, b: 0, alpha: 1 }, lab);
}
