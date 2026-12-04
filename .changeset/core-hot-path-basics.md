---
'@pbroom/color-kit': patch
---

Speed up the conversions under most calls, with bit-identical results: `normalizeHue` skips its two float remainders for hues within one turn, the OKLab kernels index matrix rows instead of destructuring them, the finiteness check behind `toHex` / `toCss` / `rgbToHex` takes fixed arguments, and `rgbToHex` writes all six digits with one `String.fromCharCode` call. Formatting a parsed color as hex is about 1.5x faster.
