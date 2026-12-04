/**
 * Throw a `RangeError` naming `caller` unless all four values are finite
 * numbers, so serializers never emit `NaN` / `Infinity` into color strings.
 * Fixed arity (no rest array) and the message is built only on failure:
 * this runs on every `toHex` call.
 */
export function assertFinite(
  caller: string,
  first: number,
  second: number,
  third: number,
  alpha: number,
): void {
  if (
    !Number.isFinite(first) ||
    !Number.isFinite(second) ||
    !Number.isFinite(third) ||
    !Number.isFinite(alpha)
  ) {
    throw new RangeError(
      `${caller}: non-finite channel in (${[first, second, third, alpha].join(', ')})`,
    );
  }
}
