---
'@pbroom/color-kit': patch
---

8-bit rounding in `toRgb`, `toHex`, `rgbToHex`, `linearToSrgb` and `linearToSrgbInto` rounds half up, and a channel up to `1e-9` below a `.5` tie now counts as the tie. Conversion round trips land exact ties up to about `1e-11` low, so the sRGB midpoint of black and white gave `#807f80` instead of `#808080`.

This intentionally changes output: a channel that lands just below a `.5` tie now rounds up by one. That covers most sRGB midpoints of adjacent bytes, and anything else that sits on a tie in sRGB. Values more than `1e-9` from a tie round as before.
