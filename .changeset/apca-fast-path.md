---
'@pbroom/color-kit': patch
---

`contrastAPCA` called without options measures each color on a dedicated sRGB path. It reads linear sRGB with no display-model dispatch, and a channel clipped at 0 or 1 skips both `pow` calls (white usually lands a rounding error above 1). Results are bit-identical, and APCA of `#3b82f6` on white is about 1.15x faster. `toLinearSrgbInto` also passes OKLab channels to the linear-sRGB kernel as numbers instead of through a scratch object, which speeds up `toHex` and other conversions with the same results.

`@pbroom/color-kit/plane` exports `contrastAPCAWithOptions`: `contrastAPCA` for callers that always pass options. The plane hooks use it so their bundles skip the option-less path.
