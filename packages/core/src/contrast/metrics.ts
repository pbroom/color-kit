import type { Color, LinearRgb } from '../types.js';
import type { Gamut, GamutTransfer } from '../gamut/spec.js';
import { assertGamut } from '../gamut/target.js';
import { decodeTransfer, encodeTransfer } from '../gamut/transfer.js';
import { toLinearSrgbInto } from '../conversion/into.js';
import { applyMatrix3Into } from '../conversion/rec2020.js';
import {
  clamp,
  linearToSrgbChannel,
  srgbToLinearChannel,
} from '../utils/index.js';

/**
 * Channel precision for contrast metrics.
 *
 * - `'exact'` (default): unrounded channel values, so the result is a
 *   continuous function of the color (and agrees with colorjs.io for
 *   in-gamut colors).
 * - `'8bit'`: quantize the gamma-encoded channels to 8 bits first, the way
 *   hex-based tools (WebAIM, browser devtools) measure. Channels are
 *   quantized in the display gamut's own encoding (its transfer curve). For
 *   the sRGB gamut this reproduces color-kit 0.1 results bit for bit.
 */
export type ContrastPrecision = 'exact' | '8bit';

/**
 * Options shared by {@link relativeLuminance}, {@link contrastRatio},
 * {@link contrastAPCA}, {@link meetsAA} and {@link meetsAAA}.
 */
export interface ContrastOptions {
  /**
   * Gamut the colors are shown in: an imported descriptor such as
   * `displayP3` or `rec2020`. Channels are clipped to this gamut before
   * luminance is measured, so out-of-gamut colors are measured as the
   * display would render them by clipping. Contrast regions and
   * `ensureContrast` with the same `gamut` use the same model.
   * @defaultValue `srgb`
   */
  gamut?: Gamut;
  /**
   * Channel precision; see {@link ContrastPrecision}.
   * @defaultValue `'exact'`
   */
  precision?: ContrastPrecision;
}

// Shared scratch: every metric reads its inputs into DISPLAYED before
// returning a number, so nothing escapes and no call allocates.
const DISPLAYED: LinearRgb = { r: 0, g: 0, b: 0, alpha: 1 };

/**
 * One linear-light channel clipped to `[0, 1]` in its own gamut, optionally
 * quantized to 8 bits in that gamut's encoding.
 *
 * `transfer` is `undefined` for sRGB, which uses the sRGB transfer
 * functions directly and can return the gamma-encoded value (`encoded`).
 * Any other gamut is quantized with its descriptor's transfer curve and
 * returns linear light.
 */
function displayChannel(
  linear: number,
  quantize: boolean,
  encoded: boolean,
  transfer: GamutTransfer | undefined,
): number {
  // Clipping before encoding rounds to the same byte as clipping the
  // encoded value (the curves are monotonic and fix 0 and 1).
  let value = clamp(linear, 0, 1);
  if (quantize) {
    value =
      Math.round(
        (transfer
          ? encodeTransfer(transfer, value)
          : linearToSrgbChannel(value)) * 255,
      ) / 255;
    // Only sRGB asks for the encoded value: the quantized one, as is.
    if (encoded) return value;
    value = transfer
      ? decodeTransfer(transfer, value)
      : srgbToLinearChannel(value);
  }
  return encoded ? linearToSrgbChannel(value) : value;
}

/**
 * The sRGB channels of `color` as displayed in `options.gamut`: clipped to
 * that gamut and (with `precision: '8bit'`) quantized in its encoding, never
 * otherwise rounded. Writes linear-light sRGB, or gamma-encoded sRGB when
 * `encoded` is set. For a gamut other than sRGB the values are
 * extended-range sRGB (they may fall outside `[0, 1]`).
 *
 * This is the single display model behind every contrast metric and every
 * contrast region field, for every gamut descriptor, so a color inside a
 * region passes the matching check. sRGB (no `gamut`, or one whose id is
 * `'srgb'`) is measured without reading a descriptor; any other gamut by
 * the matrices and transfer numbers of the descriptor passed in.
 */
function displayedSrgb(
  color: Color,
  options: ContrastOptions | undefined,
  encoded: boolean,
): LinearRgb {
  const quantize = options?.precision === '8bit';
  let gamut = options?.gamut;
  assertGamut(gamut, 'contrast');
  if (gamut?.id === 'srgb') gamut = undefined;
  const out = toLinearSrgbInto(DISPLAYED, color);
  if (gamut?.fromLinearSrgb) applyMatrix3Into(out, gamut.fromLinearSrgb, out);
  // sRGB channels are encoded in the same step; another gamut's are encoded
  // after the conversion back to sRGB.
  const direct = encoded && !gamut;
  const transfer = gamut?.transfer;
  out.r = displayChannel(out.r, quantize, direct, transfer);
  out.g = displayChannel(out.g, quantize, direct, transfer);
  out.b = displayChannel(out.b, quantize, direct, transfer);
  if (gamut) {
    if (gamut.toLinearSrgb) applyMatrix3Into(out, gamut.toLinearSrgb, out);
    if (encoded) {
      out.r = linearToSrgbChannel(out.r);
      out.g = linearToSrgbChannel(out.g);
      out.b = linearToSrgbChannel(out.b);
    }
  }
  return out;
}

/**
 * Returns the WCAG 2.1 relative luminance of a color, from 0 (black) to 1
 * (white).
 *
 * Measured from the unrounded sRGB channels, clipped to the display gamut
 * (`options.gamut`, default sRGB). Pass `{ precision: '8bit' }` to measure
 * the 8-bit hex value instead. Allocation-free.
 *
 * @param color - Color to measure.
 * @param options - Display gamut and channel precision.
 * @returns Relative luminance in `[0, 1]`.
 * @throws {TypeError} When `options.gamut` is not a `Gamut` descriptor (a
 *   gamut name such as `'display-p3'` throws).
 * @see https://www.w3.org/TR/WCAG21/#dfn-relative-luminance
 * @see {@link contrastRatio}
 *
 * @example
 * ```ts
 * import { parse, relativeLuminance } from '@pbroom/color-kit';
 *
 * relativeLuminance(parse('#777')); // → ≈ 0.1845
 * ```
 */
export function relativeLuminance(
  color: Color,
  options?: ContrastOptions,
): number {
  const linear = displayedSrgb(color, options, false);
  return 0.2126 * linear.r + 0.7152 * linear.g + 0.0722 * linear.b;
}

/**
 * WCAG relative luminance of displayed linear sRGB channels, by the same
 * arithmetic as `relativeLuminance()` (kept separate so it adds nothing to
 * that function's bundle). Internal: the contrast-region solver measures
 * samples with it.
 */
export function wcagLuminanceOfLinear(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Returns the WCAG 2.1 contrast ratio between two colors, from 1 (identical
 * luminance) to 21 (black on white).
 *
 * Symmetric in its arguments. Colors are measured as in
 * {@link relativeLuminance}; the result is unrounded, so black on white is
 * `20.999999999999986` rather than exactly `21`.
 *
 * @param color1 - First color (order does not matter).
 * @param color2 - Second color.
 * @param options - Display gamut and channel precision.
 * @returns Contrast ratio in `[1, 21]`.
 * @throws {TypeError} When `options.gamut` is not a `Gamut` descriptor.
 * @see https://www.w3.org/TR/WCAG21/#dfn-contrast-ratio
 * @see {@link meetsAA}
 * @see {@link contrastAPCA}
 *
 * @example
 * ```ts
 * import { contrastRatio, parse } from '@pbroom/color-kit';
 *
 * contrastRatio(parse('#777'), parse('#fff')); // → ≈ 4.478
 * contrastRatio(parse('#000'), parse('#fff')).toFixed(2); // → '21.00'
 * ```
 */
export function contrastRatio(
  color1: Color,
  color2: Color,
  options?: ContrastOptions,
): number {
  const l1 = relativeLuminance(color1, options);
  const l2 = relativeLuminance(color2, options);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

// APCA-W3 0.0.98G-4g constants (https://github.com/Myndex/apca-w3).
const APCA_MAIN_TRC = 2.4;
const APCA_SR_COEFF = 0.2126729;
const APCA_SG_COEFF = 0.7151522;
const APCA_SB_COEFF = 0.072175;
const APCA_NORM_BG = 0.56;
const APCA_NORM_TXT = 0.57;
const APCA_REV_TXT = 0.62;
const APCA_REV_BG = 0.65;
const APCA_BLK_THRS = 0.022;
const APCA_BLK_CLMP = 1.414;
const APCA_SCALE_BOW = 1.14;
const APCA_SCALE_WOB = 1.14;
const APCA_LO_BOW_OFFSET = 0.027;
const APCA_LO_WOB_OFFSET = 0.027;
const APCA_DELTA_Y_MIN = 0.0005;
const APCA_LO_CLIP = 0.1;

/** Sign-preserving `x ** 2.4`, as colorjs.io applies to extended sRGB. */
function apcaChannel(encoded: number): number {
  return encoded < 0
    ? -((-encoded) ** APCA_MAIN_TRC)
    : encoded ** APCA_MAIN_TRC;
}

/**
 * The APCA response of the linear sRGB channel `1 - k * 2^-53`, indexed by
 * `k` (0 to 15): 1 and the 15 floats just below it. White's channels land
 * within a few ULPs of 1 (`#fff` has one 7 ULPs below), so a white text or
 * background would otherwise spend two `pow` calls on a channel that is 1 in
 * all but rounding. The entries are computed by the general path's own
 * functions, so a lookup returns the bits the general path would.
 */
const APCA_NEAR_ONE = /* @__PURE__ */ Array.from({ length: 16 }, (_, k) =>
  apcaChannel(linearToSrgbChannel(1 - k / 9007199254740992)),
);

/**
 * {@link apcaClippedSrgbChannel} for `linear > 1 - 16 * 2^-53`. Its own
 * function so the common case's inlined code stays small: V8 inlines by
 * bytecode size, and a larger channel function cost chromatic pairs about
 * 3%.
 */
function apcaNearOneChannel(linear: number): number {
  // Below 1, `1 - linear` is exact: `k * 2^-53`. From 1 up (clipped to 1)
  // it is not positive, which selects entry 0.
  return APCA_NEAR_ONE[Math.max(0, (1 - linear) * 9007199254740992)];
}

/**
 * `apcaChannel(displayChannel(linear, false, true, undefined))`: clip a
 * linear sRGB channel to `[0, 1]`, encode it and apply the APCA power. Black
 * (0 and below) and white (less than 16 ULPs below 1, or above) are
 * answered without a `pow`.
 */
function apcaClippedSrgbChannel(linear: number): number {
  if (linear <= 0) return 0;
  // 1 - 16 * 2^-53, as a literal: esbuild keeps `2 ** n` expressions.
  if (linear > 0.9999999999999982) return apcaNearOneChannel(linear);
  return linearToSrgbChannel(linear) ** APCA_MAIN_TRC;
}

/**
 * {@link apcaScreenLuminance} with no options (sRGB, exact precision), the
 * same arithmetic without the display-model dispatch.
 */
function apcaDefaultLuminance(color: Color): number {
  const linear = toLinearSrgbInto(DISPLAYED, color);
  return (
    APCA_SR_COEFF * apcaClippedSrgbChannel(linear.r) +
    APCA_SG_COEFF * apcaClippedSrgbChannel(linear.g) +
    APCA_SB_COEFF * apcaClippedSrgbChannel(linear.b)
  );
}

/**
 * APCA "screen luminance" of the displayed sRGB color. APCA intentionally
 * uses a simple 2.4 power curve here rather than the piecewise sRGB EOTF.
 * Internal: the contrast-region solver measures the reference with it.
 */
export function apcaScreenLuminance(
  color: Color,
  options: ContrastOptions | undefined,
): number {
  const encoded = displayedSrgb(color, options, true);
  return apcaLuminanceOfEncoded(encoded.r, encoded.g, encoded.b);
}

/**
 * APCA screen luminance of displayed gamma-encoded sRGB channels. Internal:
 * shared with the contrast-region solver (see `wcagLuminanceOfLinear`).
 */
export function apcaLuminanceOfEncoded(
  r: number,
  g: number,
  b: number,
): number {
  return (
    APCA_SR_COEFF * apcaChannel(r) +
    APCA_SG_COEFF * apcaChannel(g) +
    APCA_SB_COEFF * apcaChannel(b)
  );
}

/**
 * Returns the APCA (Advanced Perceptual Contrast Algorithm) lightness
 * contrast of text on a background, as a normalized Lc value roughly between
 * -1.08 and 1.06 (multiply by 100 for the conventional APCA Lc scale).
 *
 * Positive values mean dark text on a light background (normal polarity);
 * negative values mean light text on a dark background (reverse polarity).
 * Very low contrasts are clipped to `0` (APCA's low-contrast clip), so any
 * nonzero result has a magnitude of at least 0.073. Unlike
 * {@link contrastRatio}, argument order matters.
 *
 * Implements APCA-W3 0.0.98G-4g (`APCAcontrast(sRGBtoY(text), sRGBtoY(bg))`).
 * Colors are measured from unrounded channels clipped to the display gamut,
 * as in {@link relativeLuminance}; the result is continuous in the inputs.
 * Pass `{ precision: '8bit' }` to measure the 8-bit hex values instead.
 *
 * @param textColor - Foreground (text) color.
 * @param bgColor - Background color.
 * @param options - Display gamut and channel precision.
 * @returns Normalized Lc contrast.
 * @throws {TypeError} When `options.gamut` is not a `Gamut` descriptor.
 * @see https://github.com/Myndex/apca-w3
 *
 * @example
 * ```ts
 * import { contrastAPCA, parse } from '@pbroom/color-kit';
 *
 * contrastAPCA(parse('#777'), parse('#fff')); // → ≈ 0.7111 (Lc 71.1)
 * contrastAPCA(parse('#fff'), parse('#000')); // → ≈ -1.0788 (reverse polarity)
 * ```
 */
export function contrastAPCA(
  textColor: Color,
  bgColor: Color,
  options?: ContrastOptions,
): number {
  return options === undefined
    ? apcaContrastOfLuminances(
        apcaDefaultLuminance(textColor),
        apcaDefaultLuminance(bgColor),
      )
    : contrastAPCAWithOptions(textColor, bgColor, options);
}

/**
 * {@link contrastAPCA} for callers that always pass display options, as the
 * contrast-region solver and the plane hooks do: the same result bit for
 * bit, without the option-less fast path, so their bundles do not carry it.
 * Most code should call {@link contrastAPCA}.
 *
 * @param textColor - Foreground (text) color.
 * @param bgColor - Background color.
 * @param options - Display gamut and channel precision.
 * @returns Normalized Lc contrast, as {@link contrastAPCA} returns it.
 * @throws {TypeError} When `options.gamut` is not a `Gamut` descriptor.
 */
export function contrastAPCAWithOptions(
  textColor: Color,
  bgColor: Color,
  options: ContrastOptions,
): number {
  return apcaContrastOfLuminances(
    apcaScreenLuminance(textColor, options),
    apcaScreenLuminance(bgColor, options),
  );
}

/**
 * APCA Lc of text and background screen luminances. Internal: shared by
 * `contrastAPCA` and the contrast-region solver, so both decide pass/fail
 * from the same arithmetic.
 */
export function apcaContrastOfLuminances(txtY: number, bgY: number): number {
  // Soft clamp of near-black luminance (flare compensation)
  if (txtY <= APCA_BLK_THRS) {
    txtY += (APCA_BLK_THRS - txtY) ** APCA_BLK_CLMP;
  }
  if (bgY <= APCA_BLK_THRS) {
    bgY += (APCA_BLK_THRS - bgY) ** APCA_BLK_CLMP;
  }

  // Noise gate for (near-)identical luminances
  if (Math.abs(bgY - txtY) < APCA_DELTA_Y_MIN) {
    return 0;
  }

  if (bgY > txtY) {
    // Dark text on light bg (normal polarity)
    const sapc = (bgY ** APCA_NORM_BG - txtY ** APCA_NORM_TXT) * APCA_SCALE_BOW;
    return sapc < APCA_LO_CLIP ? 0 : sapc - APCA_LO_BOW_OFFSET;
  }

  // Light text on dark bg (reverse polarity)
  const sapc = (bgY ** APCA_REV_BG - txtY ** APCA_REV_TXT) * APCA_SCALE_WOB;
  return sapc > -APCA_LO_CLIP ? 0 : sapc + APCA_LO_WOB_OFFSET;
}

/**
 * Returns whether two colors meet WCAG 2.1 level AA: a contrast ratio of at
 * least 4.5:1, or 3:1 when `largeText` is `true`.
 *
 * @param color1 - First color (order does not matter).
 * @param color2 - Second color.
 * @param largeText - Apply the large-text threshold (3:1).
 * @param options - Display gamut and channel precision, as for
 *   {@link contrastRatio}.
 * @throws {TypeError} When `options.gamut` is not a `Gamut` descriptor.
 * @see {@link meetsAAA}
 *
 * @example
 * ```ts
 * import { meetsAA, parse } from '@pbroom/color-kit';
 *
 * meetsAA(parse('#777'), parse('#fff')); // → false (≈ 4.48:1)
 * meetsAA(parse('#777'), parse('#fff'), true); // → true
 * ```
 */
export function meetsAA(
  color1: Color,
  color2: Color,
  largeText: boolean = false,
  options?: ContrastOptions,
): boolean {
  const ratio = contrastRatio(color1, color2, options);
  return largeText ? ratio >= 3 : ratio >= 4.5;
}

/**
 * Returns whether two colors meet WCAG 2.1 level AAA: a contrast ratio of at
 * least 7:1, or 4.5:1 when `largeText` is `true`.
 *
 * @param color1 - First color (order does not matter).
 * @param color2 - Second color.
 * @param largeText - Apply the large-text threshold (4.5:1).
 * @param options - Display gamut and channel precision, as for
 *   {@link contrastRatio}.
 * @throws {TypeError} When `options.gamut` is not a `Gamut` descriptor.
 * @see {@link meetsAA}
 *
 * @example
 * ```ts
 * import { meetsAAA, parse } from '@pbroom/color-kit';
 *
 * meetsAAA(parse('#595959'), parse('#fff')); // → true
 * meetsAAA(parse('#666'), parse('#fff')); // → false
 * meetsAAA(parse('#666'), parse('#fff'), true); // → true
 * ```
 */
export function meetsAAA(
  color1: Color,
  color2: Color,
  largeText: boolean = false,
  options?: ContrastOptions,
): boolean {
  const ratio = contrastRatio(color1, color2, options);
  return largeText ? ratio >= 4.5 : ratio >= 7;
}
