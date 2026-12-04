/**
 * Feature matrix. Each cell is `yes`, `partial` or `no` with a short note and
 * a source: the library's own docs or source at the pinned version (color-kit
 * cells link to this site). Rows with `task` are cross-checked by
 * measure.mjs: a library that implements the task cannot be `no`, and one
 * that does not cannot be `yes`. The parsing, tree-shaking, dependency and
 * license rows are filled in from what the script measures.
 *
 * `home: true` rows appear in the short table on the docs home page.
 */

const CJ = 'https://github.com/color-js/color.js/blob/v0.7.1/';
const CU = 'https://github.com/Evercoder/culori/blob/v4.0.2/';
const CH = 'https://github.com/gka/chroma.js/blob/v3.3.0/';
const D3C = 'https://github.com/d3/d3-color/blob/v3.1.1/';
const D3I = 'https://github.com/d3/d3-interpolate/blob/v3.0.2/';

export const FEATURES = [
  {
    id: 'model',
    label: 'Stores colors as OKLCH',
    cells: {
      'color-kit': {
        value: 'yes',
        note: 'Every value is an OKLCH object; other spaces are inputs and outputs.',
        source: '/concepts/oklch-canonical',
      },
      'colorjs.io': {
        value: 'no',
        note: 'A color keeps the space it was created in; OKLCH is one of many registered spaces.',
        source: 'https://colorjs.io/docs/the-color-object',
      },
      culori: {
        value: 'no',
        note: 'A color object keeps its mode; OKLCH is one of 30 modes.',
        source: 'https://culorijs.org/color-spaces/',
      },
      'chroma-js': {
        value: 'no',
        note: 'Colors are stored as sRGB, clipped to the gamut; OKLCH is an input and output format.',
        source: `${CH}src/ops/clipped.js`,
      },
      d3: {
        value: 'no',
        note: 'Separate RGB, HSL, Lab, HCL and Cubehelix objects; no OKLab or OKLCH.',
        source: 'https://d3js.org/d3-color',
      },
    },
  },
  {
    id: 'spaces',
    label: 'Color spaces for conversion',
    cells: {
      'color-kit': {
        value: 'partial',
        note: 'Outputs sRGB, linear sRGB, HSL, HSV, HCT, OKLab, Display P3 and Rec. 2020. Parses Lab, LCH, XYZ, A98 RGB and ProPhoto but has no output for them.',
        source: '/api/core/conversion',
      },
      'colorjs.io': {
        value: 'yes',
        note: 'Over 40 spaces, including Lab, LCH, Jzazbz, ICtCp, CAM16, HCT and HDR spaces.',
        source: `${CJ}src/spaces/index-fn.js`,
      },
      culori: {
        value: 'yes',
        note: '30 modes, including Lab, LCH, Jzazbz, ICtCp, DIN99, Okhsl and Okhsv.',
        source: `${CU}src/index-fn.js`,
      },
      'chroma-js': {
        value: 'yes',
        note: 'RGB, HSL, HSV, HSI, HCG, Lab, LCH, OKLab, OKLCH, CMYK and color temperature.',
        source: 'https://gka.github.io/chroma.js/',
      },
      d3: {
        value: 'partial',
        note: 'RGB, HSL, CIE Lab, HCL (CIE LCh) and Cubehelix.',
        source: 'https://d3js.org/d3-color',
      },
    },
  },
  {
    id: 'parsing',
    label: 'CSS Color 4 parsing',
    fromParsing: true,
    home: true,
    cells: {
      'color-kit': { note: '', source: '/api/core/conversion#parse' },
      'colorjs.io': {
        note: '',
        source: 'https://colorjs.io/docs/the-color-object',
      },
      culori: {
        note: 'color(rec2020) is decoded with the BT.2020 camera curve; CSS Color 4 and colorjs.io use a 2.4 power curve, so those values differ.',
        source: `${CU}src/rec2020/convertRec2020ToXyz65.js`,
      },
      'chroma-js': {
        note: 'No color() function, hwb(), turn units or unitless hsl().',
        source: `${CH}src/io/css/index.js`,
      },
      d3: {
        note: 'CSS Color 3 syntax: hex, named colors, and rgb() / hsl() with commas.',
        source: `${D3C}src/color.js`,
      },
    },
  },
  {
    id: 'gamut-check',
    label: 'Gamut checks',
    task: 'inSrgb',
    cells: {
      'color-kit': {
        value: 'yes',
        note: 'sRGB, Display P3, Adobe RGB (1998) and Rec. 2020, on unclamped linear values with the CSS Color 4 epsilon.',
        source: '/api/core/gamut#inGamut',
      },
      'colorjs.io': {
        value: 'yes',
        note: 'inGamut() for any space with a gamut: sRGB, P3, Rec. 2020, A98 RGB, ProPhoto and more.',
        source: `${CJ}src/inGamut.js`,
      },
      culori: {
        value: 'yes',
        note: 'inGamut(mode) for rgb, p3, rec2020, a98 and prophoto.',
        source: `${CU}src/clamp.js`,
      },
      'chroma-js': {
        value: 'partial',
        note: 'color.clipped() reports whether the sRGB channels were clipped. sRGB only.',
        source: `${CH}src/ops/clipped.js`,
      },
      d3: {
        value: 'partial',
        note: 'color.displayable() checks sRGB for d3 color objects; it cannot take OKLCH input.',
        source: `${D3C}src/color.js`,
      },
    },
  },
  {
    id: 'gamut-map',
    label: 'Gamut mapping',
    task: 'gamutMap',
    home: true,
    cells: {
      'color-kit': {
        value: 'yes',
        note: 'CSS Color 4 method or chroma reduction, into sRGB, Display P3, Adobe RGB (1998) or Rec. 2020.',
        source: '/api/core/gamut#toGamut',
      },
      'colorjs.io': {
        value: 'yes',
        note: 'CSS Color 4 method (default), ray tracing, clipping, or reducing any coordinate, into any space with a gamut.',
        source: `${CJ}src/toGamut.js`,
      },
      culori: {
        value: 'yes',
        note: 'toGamut() (CSS Color 4 method), clampChroma() (chroma reduction) and clampRgb() (clipping), into rgb, p3, rec2020, a98 or prophoto.',
        source: `${CU}src/clamp.js`,
      },
      'chroma-js': {
        value: 'no',
        note: 'Out-of-gamut colors are clipped per channel.',
        source: `${CH}src/ops/clipped.js`,
      },
      d3: {
        value: 'no',
        note: 'rgb.clamp() clips channels; there is no mapping.',
        source: `${D3C}src/color.js`,
      },
    },
  },
  {
    id: 'wcag',
    label: 'WCAG 2 contrast',
    task: 'wcag',
    cells: {
      'color-kit': {
        value: 'yes',
        note: 'contrastRatio, meetsAA / meetsAAA, and ensureContrast to find a passing color.',
        source: '/api/core/contrast#contrastRatio',
      },
      'colorjs.io': {
        value: 'yes',
        note: 'contrastWCAG21; also Weber, Michelson, L* difference and ΔΦ*.',
        source: 'https://colorjs.io/docs/contrast',
      },
      culori: {
        value: 'yes',
        note: 'wcagContrast and wcagLuminance.',
        source: `${CU}src/wcag.js`,
      },
      'chroma-js': {
        value: 'yes',
        note: 'chroma.contrast.',
        source: `${CH}src/utils/contrast.js`,
      },
      d3: {
        value: 'no',
        note: 'Not provided.',
        source: 'https://d3js.org/d3-color',
      },
    },
  },
  {
    id: 'apca',
    label: 'APCA contrast',
    task: 'apca',
    home: true,
    cells: {
      'color-kit': {
        value: 'yes',
        note: 'contrastAPCA (APCA-W3 0.0.98G-4g), returned as a fraction (Lc / 100).',
        source: '/api/core/contrast#contrastAPCA',
      },
      'colorjs.io': {
        value: 'yes',
        note: 'contrastAPCA (0.0.98G); takes the background first.',
        source: `${CJ}src/contrast/APCA.js`,
      },
      culori: {
        value: 'no',
        note: 'Not provided.',
        source: 'https://culorijs.org/api/',
      },
      'chroma-js': {
        value: 'yes',
        note: 'chroma.contrastAPCA (0.0.98G, marked beta in its source).',
        source: `${CH}src/utils/contrastAPCA.js`,
      },
      d3: {
        value: 'no',
        note: 'Not provided.',
        source: 'https://d3js.org/d3-color',
      },
    },
  },
  {
    id: 'difference',
    label: 'Color difference',
    task: 'deltaE2000',
    cells: {
      'color-kit': {
        value: 'yes',
        note: 'ΔE2000 (CIE Lab D50) and ΔEOK only.',
        source: '/api/core/difference#deltaE2000',
      },
      'colorjs.io': {
        value: 'yes',
        note: 'ΔE76, CMC, 2000, Jz, ITP, OK, OK2, HCT and Helmlab.',
        source: `${CJ}src/deltaE/index.js`,
      },
      culori: {
        value: 'yes',
        note: 'Euclidean in any mode, CIE76, CIE94, CIEDE2000, CMC, HyAB, ITP and Kotsarenko-Ramos. CIEDE2000 uses Lab D65.',
        source: `${CU}src/difference.js`,
      },
      'chroma-js': {
        value: 'yes',
        note: 'chroma.deltaE (CIEDE2000, Lab D65) and chroma.distance in any space.',
        source: `${CH}src/utils/delta-e.js`,
      },
      d3: {
        value: 'no',
        note: 'Not provided.',
        source: 'https://d3js.org/d3-color',
      },
    },
  },
  {
    id: 'interpolation',
    label: 'Interpolation spaces',
    task: 'mixOklch',
    cells: {
      'color-kit': {
        value: 'yes',
        note: 'OKLCH, OKLab, sRGB, linear sRGB, Display P3 and linear P3; CSS hue methods; premultiplied alpha.',
        source: '/api/core/manipulation#mix',
      },
      'colorjs.io': {
        value: 'yes',
        note: 'Any registered space; CSS hue methods; premultiplied alpha; ranges and steps.',
        source: `${CJ}src/interpolation.js`,
      },
      culori: {
        value: 'yes',
        note: 'Any mode; hue fixups; splines and easings; premultiplied alpha.',
        source: `${CU}src/interpolate/interpolate.js`,
      },
      'chroma-js': {
        value: 'yes',
        note: 'RGB, linear RGB, HSL, HSV, HSI, HCG, Lab, LCH, OKLab and OKLCH. Results are clipped to sRGB.',
        source: 'https://gka.github.io/chroma.js/',
      },
      d3: {
        value: 'partial',
        note: 'RGB (with gamma), HSL, CIELAB, HCL (CIE LCh) and Cubehelix, plus basis splines. No OKLab or OKLCH.',
        source: `${D3I}src/index.js`,
      },
    },
  },
  {
    id: 'geometry',
    label: 'Gamut and contrast geometry',
    home: true,
    cells: {
      'color-kit': {
        value: 'yes',
        note: 'Gamut boundaries, chroma bands and contrast regions as paths over a 2D slice of OKLCH, with SVG output.',
        source: '/api/plane',
      },
      'colorjs.io': {
        value: 'no',
        note: 'Not provided; boundaries can be found by searching with inGamut yourself.',
        source: 'https://colorjs.io/docs/gamut-mapping',
      },
      culori: {
        value: 'no',
        note: 'Not provided.',
        source: 'https://culorijs.org/api/',
      },
      'chroma-js': {
        value: 'no',
        note: 'Not provided.',
        source: 'https://gka.github.io/chroma.js/',
      },
      d3: {
        value: 'no',
        note: 'Not provided.',
        source: 'https://d3js.org/d3-color',
      },
    },
  },
  {
    id: 'requested',
    label: 'Requested vs displayed color state',
    cells: {
      'color-kit': {
        value: 'yes',
        note: 'useColor keeps the requested OKLCH color next to its sRGB and Display P3 mapped versions.',
        source: '/concepts/requested-vs-displayed',
      },
      'colorjs.io': {
        value: 'no',
        note: 'Not provided; the app keeps both colors.',
        source: 'https://colorjs.io/docs/the-color-object',
      },
      culori: {
        value: 'no',
        note: 'Not provided; the app keeps both colors.',
        source: 'https://culorijs.org/api/',
      },
      'chroma-js': {
        value: 'no',
        note: 'Not provided; colors are clipped when created.',
        source: `${CH}src/ops/clipped.js`,
      },
      d3: {
        value: 'no',
        note: 'Not provided.',
        source: 'https://d3js.org/d3-color',
      },
    },
  },
  {
    id: 'driver',
    label: 'Headless UI driver',
    cells: {
      'color-kit': {
        value: 'yes',
        note: 'Framework-free pointer, keyboard and geometry logic for color areas and sliders.',
        source: '/api/driver',
      },
      'colorjs.io': {
        value: 'no',
        note: 'Not provided.',
        source: 'https://colorjs.io/docs/procedural',
      },
      culori: {
        value: 'no',
        note: 'Not provided.',
        source: 'https://culorijs.org/api/',
      },
      'chroma-js': {
        value: 'no',
        note: 'Not provided.',
        source: 'https://gka.github.io/chroma.js/',
      },
      d3: {
        value: 'no',
        note: 'Not provided.',
        source: 'https://d3js.org/d3-color',
      },
    },
  },
  {
    id: 'react',
    label: 'React hooks',
    home: true,
    cells: {
      'color-kit': {
        value: 'yes',
        note: 'Color state (useColor, useMultiColor) and plane rendering (useGamutBoundary, useContrastRegion, ...).',
        source: '/api/react',
      },
      'colorjs.io': {
        value: 'no',
        note: 'Not provided.',
        source: 'https://colorjs.io/docs/procedural',
      },
      culori: {
        value: 'no',
        note: 'Not provided.',
        source: 'https://culorijs.org/api/',
      },
      'chroma-js': {
        value: 'no',
        note: 'Not provided.',
        source: 'https://gka.github.io/chroma.js/',
      },
      d3: {
        value: 'no',
        note: 'Not provided.',
        source: 'https://d3js.org/d3-color',
      },
    },
  },
  {
    id: 'arrays',
    label: 'Typed arrays and shader matrices',
    cells: {
      'color-kit': {
        value: 'yes',
        note: 'Read and write flat arrays in sRGB, linear sRGB, P3, OKLab and OKLCH; exports the conversion matrices for shader code. All computation runs on the CPU.',
        source: '/api/interop',
      },
      'colorjs.io': {
        value: 'no',
        note: 'One color object at a time.',
        source: 'https://colorjs.io/docs/procedural',
      },
      culori: {
        value: 'no',
        note: 'One color object at a time.',
        source: 'https://culorijs.org/api/',
      },
      'chroma-js': {
        value: 'partial',
        note: 'color.gl() returns 0-1 RGBA for WebGL, one color at a time.',
        source: 'https://gka.github.io/chroma.js/',
      },
      d3: {
        value: 'no',
        note: 'One color object at a time.',
        source: 'https://d3js.org/d3-color',
      },
    },
  },
  {
    id: 'allocation',
    label: 'Allocation-free calls',
    home: true,
    cells: {
      'color-kit': {
        value: 'yes',
        note: '*Into variants of conversion, gamut mapping and mixing write into an object you pass.',
        source: '/api/core/conversion#toOklabInto',
      },
      'colorjs.io': {
        value: 'no',
        note: 'Functions return new color objects.',
        source: 'https://colorjs.io/docs/procedural',
      },
      culori: {
        value: 'no',
        note: 'Converters return new objects.',
        source: 'https://culorijs.org/api/',
      },
      'chroma-js': {
        value: 'no',
        note: 'Operations return new Color instances.',
        source: 'https://gka.github.io/chroma.js/',
      },
      d3: {
        value: 'no',
        note: 'Conversions return new objects.',
        source: 'https://d3js.org/d3-color',
      },
    },
  },
  {
    id: 'tree-shaking',
    label: 'Tree-shakeable',
    fromSizes: true,
    cells: {
      'color-kit': {
        value: 'yes',
        note: '`sideEffects: false`.',
        source:
          'https://github.com/pbroom/color-kit/blob/main/packages/color-kit/package.json',
      },
      'colorjs.io': {
        value: 'yes',
        note: 'Through the colorjs.io/fn entry; the default entry registers every space.',
        source: 'https://colorjs.io/docs/procedural',
      },
      culori: {
        value: 'yes',
        note: 'Through the culori/fn entry; the default entry registers every mode.',
        source: 'https://culorijs.org/guides/tree-shaking/',
      },
      'chroma-js': {
        value: 'no',
        note: 'Modules register themselves on import, so unused parts stay in the bundle.',
        source: `${CH}index.js`,
      },
      d3: {
        value: 'yes',
        note: '`sideEffects: false`.',
        source: `${D3C}package.json`,
      },
    },
  },
  {
    id: 'types',
    label: 'TypeScript types',
    cells: {
      'color-kit': {
        value: 'yes',
        note: 'Written in TypeScript; types ship with the package.',
        source: '/api',
      },
      'colorjs.io': {
        value: 'yes',
        note: 'Types ship with the package.',
        source: `${CJ}package.json`,
      },
      culori: {
        value: 'partial',
        note: 'Community types in @types/culori.',
        source:
          'https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/culori',
      },
      'chroma-js': {
        value: 'partial',
        note: 'Community types in @types/chroma-js.',
        source:
          'https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/chroma-js',
      },
      d3: {
        value: 'partial',
        note: 'Community types in @types/d3-color and @types/d3-interpolate.',
        source:
          'https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/d3-color',
      },
    },
  },
  {
    id: 'dependencies',
    label: 'Runtime dependencies',
    fromPackages: 'dependencies',
    cells: {
      'color-kit': {
        note: 'React is an optional peer, used only by the react entry.',
        source:
          'https://github.com/pbroom/color-kit/blob/main/packages/color-kit/package.json',
      },
      'colorjs.io': { source: `${CJ}package.json` },
      culori: { source: `${CU}package.json` },
      'chroma-js': { source: `${CH}package.json` },
      d3: { source: `${D3I}package.json` },
    },
  },
  {
    id: 'license',
    label: 'License',
    fromPackages: 'license',
    cells: {
      'color-kit': {
        source: 'https://github.com/pbroom/color-kit/blob/main/LICENSE',
      },
      'colorjs.io': { source: `${CJ}package.json` },
      culori: { source: `${CU}package.json` },
      'chroma-js': { source: `${CH}package.json` },
      d3: { source: `${D3C}package.json` },
    },
  },
];
