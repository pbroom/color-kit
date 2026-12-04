# Changelog

## 0.1.1

### Patch Changes

- 18dfb87: `contrastAPCA` called without options skips both `pow` calls for a channel less than 16 ULPs below 1, where white lands (`#fff` has one channel 7 ULPs below 1). It reads that channel's APCA response from a 16-entry table computed by the general path's own functions, so results stay bit-identical. APCA of `#3b82f6` on white is about 1.2x faster, and white text on a dark background about 1.15x faster.

## 0.1.0

### Minor Changes

- c8af2e2: Adobe RGB (1998) is a built-in gamut.
  - New export `a98Rgb` from `@pbroom/color-kit` and `@pbroom/color-kit/plane`: a `Gamut` descriptor with `id: 'a98-rgb'`, the CSS `color()` name. Pass it wherever a `gamut` option is accepted (`maxChromaAt`, `maxChromaForHue`, `gamutBoundaryPath`, the contrast metrics, `ensureContrast` and every plane query) and to the generic `inGamut(color, a98Rgb)` and `toGamut(color, a98Rgb)`. There are no named helpers and no `toCss` format for it.
  - Primaries and D65 white per CSS Color 4, with its transfer curve, a sign-mirrored `563 / 256` power. Membership allows `GAMUT_EPSILON` on those encoded channels, so, as for Rec. 2020, its tolerance near black is much tighter than the sRGB and Display P3 one.
  - Its default `maxChroma` is `0.4`: Adobe RGB (1998) reaches about 0.395 OKLCH chroma, at its green primary.
  - Adobe RGB (1998) contains sRGB and lies inside Rec. 2020. It and Display P3 each hold colors the other lacks: P3 reaches more red chroma, Adobe RGB more green and cyan.
  - A bundle that does not import `a98Rgb` carries none of its data.

- 82a0a67: Add color-difference functions to the root entry.
  - `deltaEOK(a, b)`: Euclidean distance in OKLab, as CSS Color 4 defines it, with no scaling factor (black to white is 1).
  - `deltaE2000(a, b)`: CIEDE2000 in CIE Lab with the D50 white point and kL = kC = kH = 1, matching CSS Color 4 and colorjs.io (black to white is 100).

  Both ignore alpha and work on unclamped values, so colors outside sRGB compare by their real coordinates.

- 84b2087: Add contrast point solvers: find the nearest color that meets a contrast threshold.
  - `ensureContrast(color, reference, options)` (root entry) returns the closest color that meets a WCAG ratio or APCA Lc threshold against `reference` by changing OKLCH lightness only. Hue is kept, and chroma is kept wherever the target gamut (sRGB by default) can show it and otherwise reduced only as far as needed. Options: `metric`, `threshold` / `level` / `apcaPreset`, `apcaPolarity`, `apcaRole`, `gamut` and `direction` (`'nearest'`, `'lighter'` or `'darker'`). It throws a `RangeError` when no lightness reaches the threshold; `tryEnsureContrast()` returns `null` instead.
  - New plane query `contrastPoint`, available as `sense(plane).contrastPoint()`, `getPlaneContrastPoint()` (`@pbroom/color-kit/plane`), `runPlaneQuery()`, the query cache, tracing and the packed compute ABI. Given a start color or point, a reference color, a contrast target and an optional gamut, it returns the nearest point of the plane (Euclidean distance in normalized plane coordinates) that meets the threshold and is in gamut, with the color there, the achieved contrast and the distance. `status` is `'satisfied'` when the start already passes (returned unchanged), `'adjusted'` when it was moved, and `'unreachable'` (with `point: null`) when nothing in the plane window passes. It works on every plane model.
  - New types: `EnsureContrastOptions`, `EnsureContrastDirection`, `ContrastTargetOptions`, `PlaneContrastPointOptions`, `PlaneContrastPointQuery`, `PlaneContrastPointResult` and `PlaneContrastPointStatus`.

  Packed results gain a `contrastPoint` descriptor kind. Existing descriptors and buffers are unchanged, so the packed ABI version stays at 2; a decoder from an older build rejects the new kind as unknown.

- 16716ef: `@pbroom/color-kit/driver` keeps the color-specific channel math and drops the generic number-field helpers.

  Why: the driver's "color input" family was left over from the removed `ColorInput` component. Expression parsing, draft handling and key stepping are number-field behavior and belong to a component library such as control-kit; reading and writing one channel of a color is color-kit's part.

  Removed, with no replacement:
  - `parseColorInputExpression` and `ParseColorInputExpressionOptions` (the math-expression parser), `ColorInputPrimitiveExpressionOptions`
  - `resolveColorInputDraftValue` and `ResolveColorInputDraftValueOptions`
  - `colorFromColorInputKey` and `ColorInputKey`
  - `getColorInputChannelGlyph`
  - `getColorInputPrecisionFromStep`

  To step a channel from the keyboard, add a step from `resolveColorChannelSteps` to `getColorChannelValue`, pass the sum through `normalizeColorChannelValue`, and write it with `colorFromColorChannelValue`.

  Renamed, with no aliases (behavior unchanged):

  | Before                            | After                             |
  | --------------------------------- | --------------------------------- |
  | `getColorInputChannelValue`       | `getColorChannelValue`            |
  | `colorFromColorInputChannelValue` | `colorFromColorChannelValue`      |
  | `formatColorInputChannelValue`    | `formatColorChannelValue`         |
  | `normalizeColorInputValue`        | `normalizeColorChannelValue`      |
  | `resolveColorInputRange`          | `resolveColorChannelRange`        |
  | `resolveColorInputWrap`           | `resolveColorChannelWrap`         |
  | `resolveColorInputSteps`          | `resolveColorChannelSteps`        |
  | `getColorInputLabel`              | `getColorChannelLabel`            |
  | `getColorInputChangedChannel`     | `getChangedColorChannel`          |
  | `COLOR_INPUT_DEFAULT_RANGES`      | `COLOR_CHANNEL_DEFAULT_RANGES`    |
  | `ColorInputModel`                 | `ColorChannelModel`               |
  | `ColorInputChannel`               | `ColorModelChannel`               |
  | `ColorInputChannelFor`            | `ColorModelChannelFor`            |
  | `OklchColorInputChannel`          | `OklchColorModelChannel`          |
  | `RgbColorInputChannel`            | `RgbColorModelChannel`            |
  | `HslColorInputChannel`            | `HslColorModelChannel`            |
  | `ColorInputSpec`                  | `ColorChannelSpec`                |
  | `ColorInputStepConfig`            | `ColorChannelStepConfig`          |
  | `ResolveColorInputStepsOptions`   | `ResolveColorChannelStepsOptions` |

  `ColorChannel` (the OKLCH channels of picker state) is unchanged; `ColorModelChannel` is a channel of any of the three models. The error for a channel that does not belong to its model now reads `Invalid color channel "…" for "…" model.`

- ef2c619: Slim the root entry to the everyday toolkit plus the plane essentials.

  Breaking: these are no longer exported from `@pbroom/color-kit` (or `/core`):
  - Array interop (`to*Array`, `from*Array`, `packColors`, `unpackColors` and their types): import from `@pbroom/color-kit/interop`.
  - Advanced plane APIs (`runPlaneQuery`, `runPlaneQueries`, `getPlane*`, `PlaneQueryCache`, `runCachedPlaneQuery`, `createPlaneQueryKey`, `inspectPlaneQuery`, region operations and transforms, `PLANE_MODEL_*`, `resolvePlaneDefinition`, `samplePlaneGradient`, `colorAtPlanePoint`, `planeHue` and the `PlaneQueryTrace*` types): import from `@pbroom/color-kit/plane`.
  - `clamp`, `round` and `lerp`: removed from the public API.

  The root still exports `definePlane`, `definePlaneFromColor`, `sense`, `toSvgPath`, `toSvgCompoundPath`, `colorToPlane`, `planeToColor` and the plane query and result types.

- e6f6aa0: Gamuts are imported descriptor objects, and Rec. 2020 is one of them.

  **Breaking: a `gamut` option takes a `Gamut` object, never a string.** Import the gamut you want and pass it:

  ```ts
  import { displayP3, maxChromaAt, rec2020 } from '@pbroom/color-kit';
  import { sense } from '@pbroom/color-kit/plane';

  maxChromaAt(0.7, 150, { gamut: displayP3 }); // was { gamut: 'display-p3' }
  sense(plane).gamutBoundary({ gamut: rec2020 });
  ```

  - New exports from `@pbroom/color-kit` and `@pbroom/color-kit/plane`: the built-in gamuts `srgb`, `displayP3` and `rec2020`, the `Gamut` and `GamutTransfer` types, and `assertGamut()`.
  - Every `gamut` option takes a `Gamut` and defaults to `srgb`: `maxChromaAt`, `maxChromaForHue`, `gamutBoundaryPath`, `chromaBand`, `contrastRegionPaths`, the contrast metrics (`contrastRatio`, `contrastAPCA`, `relativeLuminance`, `meetsAA`, `meetsAAA`), `ensureContrast` / `tryEnsureContrast` and every plane query (`gamutBoundary`, `gamutRegion`, `fallbackPoint`, `chromaBand`, `contrastRegion`, `contrastBoundary`, `contrastPoint`).
  - A string such as `'display-p3'` now throws a `TypeError` that says to import a gamut. There is no string fallback.
  - A `Gamut` is plain data (an `id`, three matrices, transfer-curve numbers, linear membership bounds and a default chroma bound), so it survives `structuredClone` and `postMessage`. Your own object of that shape works everywhere a built-in does, for example `{ ...rec2020, id: 'my-gamut' }`. Gamuts are identified by `id`, which caches key on, so give a custom gamut an id of its own. The built-in ids are the CSS `color()` names `'srgb'`, `'display-p3'` and `'rec2020'`.
  - A bundle contains only the gamuts it imports. `contrastRatio(a, b)` no longer carries Display P3 data, and plane queries no longer carry every gamut's matrices.
  - Plane query results (`gamutBoundary`, `gamutRegion`, `fallbackPoint`) report `gamut` as the `Gamut` object that went in; read `result.gamut.id` for the name. Packed results carry the same object, and the packed ABI version is now 3.
  - New generic `inGamut(color, gamut)`, `toGamut(color, gamut, options?)` and `toGamutInto(out, color, gamut, options?)`. The named functions (`inSrgbGamut`, `toP3Gamut`, ...) are unchanged.
  - Removed: the `GamutTarget` type and `assertGamutTarget()`.

  **Rec. 2020.**
  - `rec2020` works with every function and query above, including the contrast metrics and `ensureContrast` (colors are measured clipped to Rec. 2020; `precision: '8bit'` quantizes in the gamut's own encoding).
  - New `inRec2020Gamut(color)`, `toRec2020Gamut(color, options?)` and `toRec2020GamutInto(out, color, options?)`, with the same options and allocation-free behavior as the sRGB and Display P3 functions.
  - `toCss(color, 'rec2020')` writes `color(rec2020 r g b)`. (Format names, plane `model` names and interpolation spaces are still strings.)
  - New `LINEAR_SRGB_TO_LINEAR_REC2020` matrix export.
  - The default `maxChroma` of chroma searches and contrast regions is the gamut's own `maxChroma`: `0.5` for `rec2020`, because Rec. 2020 reaches about 0.47 OKLCH chroma, and `0.4` for `srgb` and `displayP3`. sRGB and Display P3 results are unchanged.
  - Rec. 2020 membership allows `GAMUT_EPSILON` on Rec. 2020's own encoded channels (a 2.4 power curve, as in CSS Color 4 and colorjs.io), so its tolerance near black is much tighter than the sRGB and Display P3 one.
  - Rec. 2020 does not contain all of Display P3: two thin slivers of P3, around its red primary and around its cyan near white, are outside it by up to about 0.002 OKLCH chroma.

  **Driver and React keep string display gamuts.** `@pbroom/color-kit/driver` and `@pbroom/color-kit/react` still take `'srgb' | 'display-p3'` (`activeGamut`, the `gamut` option of the plane geometry hooks, `getColorArea*` options), because that is the browser's display vocabulary. `'rec2020'` and gamut objects throw a `TypeError` there.
  - New `DisplayGamut` type (`'srgb' | 'display-p3'`), exported from `@pbroom/color-kit/driver` and `@pbroom/color-kit/react`. It replaces the `GamutTarget` type those entries exported.
  - New in `@pbroom/color-kit/driver`: `assertDisplayGamut()` and `displayGamutDescriptor(name)`, which returns the core `Gamut` for a display gamut name. Use it to pass a picker's `activeGamut` to a core function.
  - `ColorAreaContrastRegionOptions` is the core `ContrastRegionPathOptions` with `gamut` typed as `DisplayGamut`.

### Patch Changes

- cdedf02: `contrastAPCA` called without options measures each color on a dedicated sRGB path. It reads linear sRGB with no display-model dispatch, and a channel clipped at 0 or 1 skips both `pow` calls (white usually lands a rounding error above 1). Results are bit-identical, and APCA of `#3b82f6` on white is about 1.15x faster. `toLinearSrgbInto` also passes OKLab channels to the linear-sRGB kernel as numbers instead of through a scratch object, which speeds up `toHex` and other conversions with the same results.

  `@pbroom/color-kit/plane` exports `contrastAPCAWithOptions`: `contrastAPCA` for callers that always pass options. The plane hooks use it so their bundles skip the option-less path.

- 0f6a314: Speed up the conversions under most calls, with bit-identical results: `normalizeHue` skips its two float remainders for hues within one turn, the OKLab kernels index matrix rows instead of destructuring them, the finiteness check behind `toHex` / `toCss` / `rgbToHex` takes fixed arguments, and `rgbToHex` writes all six digits with one `String.fromCharCode` call. Formatting a parsed color as hex is about 1.5x faster.
- 70240d7: Shrink the core bundles with no change in results: the conversion matrices and named-color table are stored as base64 (each matrix keeps its decimal values in a comment, and a test checks the decoded bits against them), `color()` spaces dispatch through one table of transfer function and matrix, and every 3x3 matrix product goes through one kernel. `parse` + `toHex` + `contrastRatio` drops from 5,477 to 5,163 bytes gzip.

  Decoding uses the global `atob`, which every supported browser and Node 16+ provide; React Native's Hermes engine has it from 0.74.

- f0da62d: `parse` decodes a bare hex literal (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`) on a fast path: digits are read with `charCodeAt`, channels are linearized through a 256-entry table built on first use, and the OKLab and OKLCH steps run on locals. Results are bit-identical to before; `parse('#3b82f6')` is about 6x faster. Named colors take the same decoder, and anything else (surrounding whitespace, invalid digits, functions) takes the general path unchanged.
- aeba10d: 8-bit rounding in `toRgb`, `toHex`, `rgbToHex`, `linearToSrgb` and `linearToSrgbInto` rounds half up, and a channel up to `1e-9` below a `.5` tie now counts as the tie. Conversion round trips land exact ties up to about `1e-11` low, so the sRGB midpoint of black and white gave `#807f80` instead of `#808080`.

  This intentionally changes output: a channel that lands just below a `.5` tie now rounds up by one. That covers most sRGB midpoints of adjacent bytes, and anything else that sits on a tie in sRGB. Values more than `1e-9` from a tie round as before.

## 0.1.0-next.0

Initial npm prerelease as `@pbroom/color-kit`, published under the `next` dist-tag. Includes the
unpublished 0.2.0 development changes listed below.

### Minor Changes

- d60010d: Add tuple and typed-array interop for GPU pipelines, three.js, and WebGL/WebGPU, exported from the root and a new `@pbroom/color-kit/interop` subpath.
  - `to<Space>Array(color, out?, offset?, options?)` and `from<Space>Array(array, offset?)` for `LinearSrgb`, `Srgb`, `LinearP3`, `P3`, `Oklab`, and `Oklch`, plus `*Array4` variants that carry alpha. Writers fill any `number[]` or typed array without allocating.
  - `packColors` / `unpackColors` write and read many colors in one flat buffer, with `stride`, `offset`, and `alpha` layout options.
  - Writers emit unclamped floats by default (correct for HDR and linear pipelines, and matching three.js). `clamp: true` clips RGB channels to 0–1. To reduce chroma instead, compose with the gamut mappers: `toLinearSrgbArray(toSrgbGamut(color), out)` or `packColors(colors.map(toSrgbGamut), 'linearSrgb')`.
  - New `ColorTuple` / `ColorTuple4` types.

- a334c2d: **Breaking:** pre-launch API cleanup.
  - **`'display-p3'` only:** `'p3'` is no longer accepted as an interpolation space, plane model, `toCss` format, or `packColors`/`unpackColors` layout; use `'display-p3'` (`'linear-p3'` is unchanged). Unknown interpolation spaces and plane models now throw a `TypeError` instead of silently falling back.
  - **Removed aliases:** `PlaneSenseApi` (use `PlaneSense`) and `PLANE_DEFAULT_RANGES` (use `PLANE_MODEL_DEFAULT_RANGES.oklch`).
  - **Smaller root entry:** the compute engine (backend, scheduler, telemetry, packed ABI helpers) is exported only from `@pbroom/color-kit/compute`, and the internal marching-squares contour helpers are no longer exported.
  - **JS-only compute scheduler:** the `'webgpu'` backend kind, multi-backend scheduler options, and `circuitBreakers` telemetry are removed; every run reports backend `'js'` with reason `'default-js'`.
  - **React state:** `useMultiColor`'s `removeColor` no longer takes a `source` argument.

- a334c2d: More accurate contrast, achromatic hue handling, and gamut mapping.
  - **Contrast from unrounded values:** `relativeLuminance`, `contrastRatio`, `contrastAPCA`, `meetsAA`, and `meetsAAA` measure unrounded sRGB channels clipped to the display gamut instead of 8-bit rounded values, matching colorjs.io for in-gamut colors. New `ContrastOptions` take `gamut` (`'srgb'` default, or `'display-p3'`) and `precision` (`'exact'` default, or `'8bit'` to reproduce 0.1 results exactly). Contrast regions evaluate the same public checks, so points inside an AA region pass `contrastRatio() >= 4.5`. `toHsl`, `toHsv`, and `toHct` no longer round to 8-bit first. For 8-bit inputs, pass/fail decisions are unchanged.
  - **Achromatic hues:** one shared threshold, exported as `ACHROMATIC_CHROMA_THRESHOLD` with an `isAchromatic()` helper. Option-less `mix()`/`mixInto()` now use the same OKLCH default as `interpolate()` and `generateScale()`: a gray endpoint borrows the other endpoint's hue, so `mix('white', '#0000ff')` matches colorjs.io. `linearToSrgbChannel`/`srgbToLinearChannel` are exported as the single sign-preserving, extended-range sRGB transfer pair.
  - **Selectable gamut mapping:** `toSrgbGamut`, `toP3Gamut`, `toSrgbGamutInto`, and `toP3GamutInto` accept `{ method: 'chroma-reduction' | 'css' }` (`GamutMapMethod`, `GamutMapOptions`). `'css'` implements the CSS Color 4 algorithm and matches colorjs.io `toGamut({ method: 'css' })` outside the `GAMUT_EPSILON` band. The default stays `'chroma-reduction'`, which preserves lightness and hue. In `@pbroom/color-kit/driver`, `createColorState` and `mapDisplayedColors` take `gamutMapMethod`; the state records it in `meta.gamutMapMethod`, and later updates reuse it.

- 4a0f631: **Breaking:** contrast regions use the ray solver; the hybrid and legacy marching-squares solvers are removed. `contrastRegionPaths`, `contrastRegionPath`, and the `contrastBoundary` / `contrastRegion` plane queries trace each side of a region as one luminance level curve along rays from black, and solve exactly where each piece meets the gamut edge.
  - New sampling options: `initialSamples` (default 32, per gamut chroma extent at the hue, clamped to 512), `errorTolerance` (default 0.0015 in `(l, c)` units, at least 1e-6), and `maxDepth` (default 6, clamped to 12). Invalid values throw an `Error`, on every plane (including planes that return empty geometry). New `clampContrastRegionSampling` returns the sampling the solver runs with.
  - Removed hybrid options: `lightnessSteps` and `chromaSteps` (use `initialSamples`), `hybridMaxDepth` (use `maxDepth`), `hybridErrorTolerance` (use `errorTolerance`), and `tolerance` / `maxIterations`. Removed legacy options: `engine`, `samplingMode`, `edgeInterpolation`, `adaptiveBaseSteps`, and `adaptiveMaxDepth`. Passing one is a type error and throws a `TypeError` in direct calls and plane queries.
  - `ContrastRegionPathOptions` is now a single options interface. The `ContrastRegionEngine`, `ContrastRegionBaseOptions`, `ContrastRegionHybridOptions`, and `ContrastRegionLegacyOptions` types are removed.
  - Traces record solver `contrast-rays` (new `PlaneContrastSolver` type) with `samplingMode: 'adaptive'` and the sampling it ran with under `fidelity`. Degradation fields and types from the old solvers are removed, along with their trace stages (`cusp`, `hybridSamples`, `rootBisection`, `refinement`, `branching`) and the `cusp`, `rootFinding`, and `branching` timing keys. Scheduler budgets for contrast queries follow the new options, and telemetry keys no longer include a sampling mode (`contrast:wcag` rather than `contrast:wcag:hybrid`).
  - Contrast regions measure against the unmapped reference, which the public checks clip. A threshold equal to the contrast against white returns white as a one-point path. Traces add `droppedPieceCount`.

  Every returned point now passes `contrastRatio` / `contrastAPCA` with the region's gamut and is in that gamut per `inSrgbGamut` / `inP3Gamut`, including in their `GAMUT_EPSILON` slack (the solver measures luminance with the same gamut clipping as the public checks). Contour pieces no longer depend on sampling: thin pieces and gamut notches in the sRGB blue fold near hue 264, paths near black, and thresholds just above 1 or just below the largest attainable contrast are traced at any setting, and chords never cut through out-of-gamut colors, with `simplifyTolerance` too. At the default settings the solver is more than 10× faster than the hybrid solver.

- a334c2d: Parse the full CSS Color 4 syntax and reject malformed input.
  - `parse()` now accepts the 148 named colors plus `transparent`; `rgb()`/`rgba()` and `hsl()`/`hsla()` in modern and legacy comma syntax with percentages; `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`; and `color()` with `srgb`, `srgb-linear`, `display-p3`, `rec2020`, `a98-rgb`, `prophoto-rgb`, `xyz`, `xyz-d65`, and `xyz-d50`. Hue units `deg`/`grad`/`rad`/`turn` are supported, parsed hues are normalized to `[0, 360)`, and `none` is treated as a missing component. Results match colorjs.io to float precision.
  - Malformed input now throws instead of producing `NaN`: invalid hex digits or lengths, malformed numbers, and values that overflow to `Infinity` are rejected. `toHex`, `toCss`, and `rgbToHex` throw a `RangeError` for non-finite channels, and `toCss` throws a `TypeError` for an unknown format (its `format` parameter is now the `CssColorFormat` union).
  - New `tryParse(input)` returns `Color | null` instead of throwing.
  - Bundle size: `parse` now carries the named-color table and the `color()` matrices, so `import { parse, toHex, contrastRatio }` grows from about 2.3 kB to about 5.2 kB gzipped.

- f5be857: Trim the package's peer dependencies and ship licensing notices.
  - `@base-ui/react` and `radix-ui` are no longer listed as required peer dependencies. Nothing in the package imports them, so package managers no longer ask you to install them. The optional `@color-kit/control-kit` peer is gone too. `react` and `react-dom` remain optional peers for `@pbroom/color-kit/react`.
  - The tarball now includes `LICENSE` (MIT) and `THIRD_PARTY_NOTICES.md`, which carries the Apache-2.0 notice for the bundled Material color utilities HCT solver.

- d76ddcd: **Breaking:** removed the `PlaneWithSense` type from `@pbroom/color-kit` and `@pbroom/color-kit/plane`. It described `{ ...plane, ...sense(plane) }`, but no API returned it. If you need the merged shape, use `Plane & PlaneSense`.

  The compute scheduler's work budgets for gamut-boundary, chroma-band and gradient queries now follow the real sample counts. Before, any query without `steps` was assumed to have 48. Now the budgets use the solver defaults (100, 12 and 16), and adaptive sampling is estimated from `adaptiveTolerance` and `adaptiveMaxDepth` as the `maxChromaAt` searches it runs (three probes per visited segment), not the points it returns. This can change the `budget:` bucket in `schedule.bucketKey` for queries that omit `steps` or use adaptive sampling.

- 85a3bb6: Keep the previous hue when an achromatic color is entered.
  - **State layer:** `useColor`'s `setFromString`, `setFromRgb`, `setFromHsl` and `setFromHsv` now keep the latest requested hue when the new color is a gray, black or white, so raising chroma afterwards resumes it instead of jumping to hue `0`. An `oklch()` string with a hue (not `none`) or an OKLCH object passed to `setRequested` still keeps its own hue. Pass `explicitHue: true` to store the converted hue.
  - **Options:** `SetRequestedOptions`, `setColorRequested` and `setMultiColorRequested` accept `explicitHue` (default `true` for OKLCH objects); `useMultiColor().setRequested` forwards it.
  - **Driver helpers:** `resolveIncomingRequested(previous, incoming, { explicitHue })` and `hasExplicitOklchHue(css)`. `colorFromColorInputChannelValue` keeps the hue for achromatic RGB/HSL results.
  - **HSL driver inputs on grays:** `getColorInputChannelValue` reports the HSL hue of the stored OKLCH hue instead of `0`. With `colorFromColorInputChannelValue`, raising saturation from a gray lands back on the stored OKLCH hue, and editing HSL hue on a gray stores the corresponding OKLCH hue.

- a334c2d: Correct controlled React state and add picker interaction drivers.
  - **Keyboard and ARIA helpers:** `getColorSliderValueText`, `getColorAreaValueText`, `getColorAreaKeyAxis`, and `resolveColorSliderWrap` support custom controls. `colorFromColorSliderKey` and `colorFromColorAreaKey` handle arrow keys, PageUp/PageDown, and Home/End. Slider hue wraps by default; other channels clamp, including descending ranges.
  - **Controlled state:** controlled `useColor`/`useMultiColor` apply each update to the latest snapshot, so two updates in one tick no longer overwrite each other. A rejected controlled update no longer affects later ones. `onChange` fires synchronously inside the setter, once per effective update, in both modes. New driver reducers: `setColorRequested`, `setColorChannel`, `setColorActiveGamut`, `setColorActiveView`.
  - **Pointer driver:** `createPointerDragController` provides rAF coalescing, `dragEpsilon`, and a `maxUpdateHz` cap that defers frames instead of dropping them.

- dc60fa3: **Breaking:** `@pbroom/color-kit/react` now exports state hooks and plane hooks only. Its UI components are removed outright; they have not moved to another package.
  - **Removed components:** `ColorArea`, `Thumb`, `ColorPlane`, `OutOfGamutLayer`, `Layer`, `Background`, `Line`, `Point`, `GamutBoundaryLayer`, `ChromaBandLayer`, `ContrastRegionLayer`, `ContrastRegionFill`, `FallbackPointsLayer`, `ColorSlider`, `SliderMarker`, `ChromaMarkers`, `ColorStringInput` and `ColorInput`. Their prop and metric types are removed too: `ColorAreaProps`, `ColorAreaInteractionFrameStats`, `ColorAreaLayerQuality`, `ContrastRegionLayerMetrics` and the others.
  - **Removed peer and subpath:** the optional `@color-kit/control-kit` peer dependency and the `@pbroom/color-kit/react/color-input` subpath. `@pbroom/color-kit/react` re-exports fewer driver types. Import the input, slider and key-handling types (`ColorInputModel`, `ColorSliderChannel`, `SliderGradientStyles`, `ColorAreaKey`, …) from `@pbroom/color-kit/driver`.
  - **Kept:** `Color`, `ColorContext`, `useColorContext`, `useColor`, `useMultiColor`, `createColorStore` and `useColorStoreSelector`, with their types.
  - **Renamed types:** `ColorAreaPerformanceProfile` is now `ColorPlanePerformanceProfile`, and `ColorAreaQualityLevel` is now `ColorPlaneQualityLevel`. `ColorPlaneRenderer` accepts `'auto'`, `'gpu'`, and `'cpu'`; replace the removed `'webgl'` and `'canvas2d'` aliases with `'gpu'` and `'cpu'`, respectively.

  Migration: build pickers from the hooks with your own elements.
  - Replace `<ColorPlane>` with `useColorPlaneRenderer(plane, options)` on a `<canvas>`. Pass `edgeBehavior: 'transparent'` in its options to leave out-of-gamut pixels transparent, or `'clamp'` (the default) to map them into the display gamut.
  - Replace the layer components with `useGamutBoundary`, `useChromaBand`, `useContrastRegion` and `useFallbackPoints`, drawn into an `<svg viewBox="0 0 100 100">`.
  - Replace `ColorArea`'s adaptive quality with `useAdaptiveQuality`.
  - Handle pointer and keyboard input with the driver's `createPointerDragController`, `colorFromColorAreaPosition`, `colorFromColorAreaKey` and `getColorAreaValueText`.
  - Use native range inputs, or a component library such as control-kit, for sliders and text fields.

  The React docs show a complete picker built this way.

- 230cc1c: **Breaking:** `@pbroom/color-kit/react` no longer exports the internal `BENCHMARK_SELECTED_COLOR_PLANE_RENDERER`, `COLOR_PLANE_VERTEX_SHADER_SOURCE` and `COLOR_PLANE_FRAGMENT_SHADER_SOURCE` constants. Pick a renderer with the `renderer` option of `useColorPlaneRenderer`. `assertGamutTarget` is now also exported from the `@pbroom/color-kit` root, in addition to `@pbroom/color-kit/plane`.
- 5265709: `@pbroom/color-kit/react` adds headless plane hooks that return data and own no DOM:
  - `useColorPlaneRenderer(plane, options)` rasterizes a color plane into your `<canvas>` with WebGL, falling back to a CPU renderer when WebGL is unavailable or its context is lost. It returns a stable `ref`, a `canvasKey` to use as the canvas `key`, and the active `renderer`.
  - `useGamutBoundary`, `useChromaBand`, and `useContrastRegion` return memoized plane geometry: points, plus SVG path data from `toSvgPath`/`toSvgCompoundPath` for a `0 0 100 100` viewBox. `useContrastRegion` returns both contour lines (`path`) and closed fill polygons (`fillPath`). Pass `isDragging` and these geometry queries run in a shared Web Worker, when available, while you drag, keeping the last result on screen until a fresh one arrives.
  - `useContrastRegion` uses interactive sampling defaults: `initialSamples` 8 (scaled by quality), `errorTolerance` 0.004, and `maxDepth` 3 at high quality, 2 medium, 1 low. Its `onMetrics` callback receives `ContrastRegionMetrics`, including the clamped `initialSamples`, `errorTolerance`, and `maxDepth` the solver ran with.
  - `useFallbackPoints` returns the mapped color and normalized position for the plane color's sRGB and Display P3 fallbacks.
  - `useAdaptiveQuality(profile)` lowers a `quality` level while measured frames are slow and raises it again when they recover. You feed that level to the hooks above.

  The renderer and geometry hooks take a `ColorPlaneSpec`, `{ color, axes? }`. Its axes use the driver's `ColorAreaAxes` (lightness × chroma by default).

### Patch Changes

- 2fe8b4e: `getColorAreaFallbackPoint` (`@pbroom/color-kit/driver`) now throws a `TypeError` for an unknown `gamut`, such as the removed `'p3'` spelling, instead of silently mapping it to sRGB. The message matches the core plane queries and ends `'p3' is not supported; use 'display-p3'`. `assertGamutTarget` is exported from `@pbroom/color-kit/plane` for consumers that need the same check.
- 248e324: The `@pbroom/color-kit/driver` color-state helpers now reject unknown gamuts in the same way as the core plane queries. Before, a value such as the removed `'p3'` spelling was accepted silently and rendered as sRGB. Now `createColorState`, `setColorActiveGamut`, `createMultiColorModel`, `setMultiColorActiveGamut` and `getColorDisplayStyles` throw a `TypeError` that ends `'p3' is not supported; use 'display-p3'`. Because of this, `useColor` and `useMultiColor` in `@pbroom/color-kit/react` also throw for an unknown `defaultGamut` or `setActiveGamut` value.

  Two error types change to follow the repo convention:
  - `sampleSliderGradient` and `getSliderGradientStyles` throw a `RangeError` (was `Error`) when `steps` is below 2 or not finite.
  - `createMultiColorModel` and `addMultiColorEntry` throw a `TypeError` when a color is neither a string nor an object. Before, they stored an empty color.

  Unparseable color strings still throw `parse`'s `Error`.

- 8d301d1: Two fixes to how `@pbroom/color-kit/driver` channel inputs handle numbers:
  - `parseColorInputExpression` (and through it `resolveColorInputDraftValue`) now treats every `%` number in an absolute expression as a position in the range, the same as a lone `50%`. Before, each percent was taken as a fraction of the span and `range[0]` was added once to the whole result, which was wrong when the range does not start at 0 and the expression multiplies or combines percents. On `[100, 200]`, `50% * 2` is now `300` (was `200`), and `50% + 10` stays `160`. Relative input such as `+10%` still adds a fraction of the span.
  - `getColorInputPrecisionFromStep` returns `6`, the formatter's maximum, for steps finer than `1e-6`, such as `1e-9`. It used to return `0`, which showed tiny-step values as whole numbers.

- 6c0346d: Point `'p3'` users to `'display-p3'`. The removed `'p3'` spelling still throws, and every check that rejects an unknown space, model, format, or gamut now ends its `TypeError` with `'p3' is not supported; use 'display-p3'`. Gamut options (`maxChromaAt`, `maxChromaForHue`, `chromaBand`, `gamutBoundaryPath`, contrast metrics and regions, and the plane gamut and fallback queries) now throw a `TypeError` for any unknown `gamut` value instead of silently treating it as sRGB. `packColors` / `unpackColors` throw a `TypeError` (was `RangeError`) for an unknown array space.
- 230cc1c: `samplePlaneGradient` now rejects fractional and non-finite `steps` with a `RangeError`, preventing extrapolated endpoints and unbounded sampling. Integer counts below two still produce the two endpoints.
- f8fcdb6: `saturate` and `desaturate` no longer cap OKLCH chroma at `0.4`. Before, a wide-gamut color above `0.4`, such as Rec. 2020 green at ≈ 0.47, lost chroma: `saturate` lowered it and `desaturate(color, 0)` changed it. Now chroma is only clamped below at `0`, which matches how `lighten` and `darken` treat lightness. `saturate` still steps by `amount * 0.4`. The results are still not gamut mapped.

  `planeHue` now always returns an OKLCH hue. On `hsl`, `hsv` and `hct` planes it used to return the model's own hue. Now it converts the fixed color, so HSL red (`h: 0`) resolves to ≈ 29.2. When the fixed color is achromatic, it uses the hue's most saturated color instead. The `hue` reported by the gamut-boundary, contrast and chroma-band plane queries changes to match.

All notable changes to `@pbroom/color-kit` are documented here. The package is pre-1.0, so minor releases may include breaking changes.

## 0.1.0

### Breaking changes

- Packed plane query results use a strict, versioned ABI (v2). `PackedPlaneQueryResult` now carries an `abiVersion` field, and the decoder (`unpackPlaneQueryResults`) throws on unknown versions or malformed payloads instead of decoding them leniently.
- The experimental Rust/WASM plane compute backend was removed. There is no replacement: plane queries run on the JS backend (WebGPU stays an optional scheduler backend). Specifically:
  - The `@pbroom/color-kit/wasm` subpath export is gone, so importing it fails with `ERR_PACKAGE_PATH_NOT_EXPORTED`.
  - `PlaneComputeBackendKind` and plane metric `backend` fields no longer include `'wasm'`. Scheduler telemetry no longer reports `wasm` circuit breakers or bucket stats, and the default `preferredBackends` is `['webgpu', 'js']`.
  - `evaluateWasmParityGate` and its `WasmParityGateDecision` / `WasmParityGateMode` types were removed from the React exports.
  - `ContrastRegionLayer` no longer accepts `wasmParityMode`. `ContrastRegionLayerMetrics` no longer reports `wasmCircuitOpen`, `wasmParityStatus`, `wasmParityPathDelta`, `wasmParityPointDelta`, `wasmInitStatus`, `wasmInitError`, or `wasmBackendVersion`. The plane query worker no longer returns `wasmInit` or `wasmParity` fields.
  - Version 0.0.1 was never published to npm, so this only affects consumers who built from source.

### Accuracy

- Added a reference-accuracy test suite against colorjs.io, and fixed five core accuracy issues:
  - OKLab and Display P3 conversions use full-precision CSS Color 4 matrices.
  - `contrastAPCA` matches APCA-W3 0.0.98G-4g.
  - HSL/HSV hues wrap correctly, and `fromHsl`/`fromHsv` keep full precision.
  - The gamut epsilon applies to encoded channel values, not linear light.
  - `toSrgbGamut`/`toP3Gamut` map colors strictly inside the target gamut.

### Architecture

- Core is split into layered modules (conversion, gamut, plane model specs, resolve, mapping, trace, geometry), and plane query kinds are defined through a `PlaneQuerySpec` registry.
- Removed non-core tooling from the repository, including the docs Lab and component registry.

### Bundle size

- Core ships one module per source file with `"sideEffects": false`, so bundlers only include what you import, even from the root entry. `import { parse, toHex, contrastRatio } from '@pbroom/color-kit'` is now about 2.3 KB minified and gzipped, down from about 15 KB.
- The default compute scheduler is created lazily, and unused parts of the bundled Material color utilities are no longer included.
- Size budgets for common imports are enforced in CI (`pnpm size`).
