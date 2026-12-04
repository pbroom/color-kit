---
'@pbroom/color-kit': patch
---

`parse` decodes a bare hex literal (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`) on a fast path: digits are read with `charCodeAt`, channels are linearized through a 256-entry table built on first use, and the OKLab and OKLCH steps run on locals. Results are bit-identical to before; `parse('#3b82f6')` is about 6x faster. Named colors take the same decoder, and anything else (surrounding whitespace, invalid digits, functions) takes the general path unchanged.
