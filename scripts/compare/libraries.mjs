/**
 * Per-library task code. Each task is a small ES module fragment: the
 * imports it needs, any one-time setup (space registration in the
 * tree-shakeable entries of colorjs.io and culori), and one exported
 * function with a fixed signature. `measure.mjs` stitches fragments into
 * entry files, bundles them with esbuild, measures the bundles, and then
 * imports the same bundles to check outputs and time them.
 *
 * Task signatures (every library implements the same ones, or omits a task
 * it has no API for):
 *
 *   parse(css)              → the library's color object
 *   formatHex(color)        → '#rrggbb'
 *   oklchToHex(l, c, h)     → '#rrggbb'
 *   inSrgb(l, c, h)         → boolean
 *   gamutMap(l, c, h)       → color object inside sRGB (CSS Color 4 method)
 *   wcag(a, b)              → WCAG 2 contrast ratio
 *   apca(text, background)  → APCA Lc (in the library's own scale)
 *   deltaE2000(a, b)        → CIEDE2000
 *   deltaEOK(a, b)          → Euclidean distance in OKLab
 *   mixOklab(a, b)          → midpoint (t = 0.5) interpolated in OKLab
 *   mixOklch(a, b)          → midpoint (t = 0.5) interpolated in OKLCH
 *   mixSrgb(a, b)           → midpoint interpolated in gamma-encoded sRGB
 *
 * `helpers` are only bundled into the runtime copy used for checks: they
 * expose each result as linear-light sRGB (`help_linear` or `help_srgb`)
 * and as OKLCH coordinates (`help_oklch`, for the OKLab and OKLCH mixes,
 * whose midpoints can fall outside sRGB) so outputs can be compared.
 *
 * Calls are the minimal idiomatic ones from each library's documentation.
 * Where a library offers a factory (culori's `toGamut('rgb')`), the factory
 * runs once at module scope, as its docs show.
 */

const CK = '@pbroom/color-kit';
const CJ = 'colorjs.io/fn';
const CU = 'culori/fn';
const CH = 'chroma-js';

export const LIBRARIES = [
  {
    id: 'color-kit',
    name: 'color-kit',
    packages: ['@pbroom/color-kit'],
    entryNote: '`@pbroom/color-kit` root entry (ESM, `sideEffects: false`).',
    full: `export * from '${CK}';`,
    apcaScale: 100,
    tasks: {
      parse: {
        imports: { [CK]: ['parse'] },
        code: 'export const task_parse = (s) => parse(s);',
      },
      formatHex: {
        imports: { [CK]: ['toHex'] },
        code: 'export const task_formatHex = (color) => toHex(color);',
      },
      oklchToHex: {
        imports: { [CK]: ['toHex'] },
        code: 'export const task_oklchToHex = (l, c, h) => toHex({ l, c, h, alpha: 1 });',
      },
      inSrgb: {
        imports: { [CK]: ['inSrgbGamut'] },
        code: 'export const task_inSrgb = (l, c, h) => inSrgbGamut({ l, c, h, alpha: 1 });',
      },
      gamutMap: {
        imports: { [CK]: ['toSrgbGamut'] },
        code: "export const task_gamutMap = (l, c, h) => toSrgbGamut({ l, c, h, alpha: 1 }, { method: 'css' });",
      },
      gamutMapChroma: {
        imports: { [CK]: ['toSrgbGamut'] },
        code: 'export const task_gamutMapChroma = (l, c, h) => toSrgbGamut({ l, c, h, alpha: 1 });',
      },
      wcag: {
        imports: { [CK]: ['contrastRatio'] },
        code: 'export const task_wcag = (a, b) => contrastRatio(a, b);',
      },
      apca: {
        imports: { [CK]: ['contrastAPCA'] },
        code: 'export const task_apca = (text, bg) => contrastAPCA(text, bg);',
      },
      deltaE2000: {
        imports: { [CK]: ['deltaE2000'] },
        code: 'export const task_deltaE2000 = (a, b) => deltaE2000(a, b);',
      },
      deltaEOK: {
        imports: { [CK]: ['deltaEOK'] },
        code: 'export const task_deltaEOK = (a, b) => deltaEOK(a, b);',
      },
      mixOklab: {
        imports: { [CK]: ['mix'] },
        code: "export const task_mixOklab = (a, b) => mix(a, b, 0.5, { space: 'oklab' });",
      },
      mixOklch: {
        imports: { [CK]: ['mix'] },
        code: "export const task_mixOklch = (a, b) => mix(a, b, 0.5, { space: 'oklch' });",
      },
      mixSrgb: {
        imports: { [CK]: ['mix'] },
        code: "export const task_mixSrgb = (a, b) => mix(a, b, 0.5, { space: 'srgb' });",
      },
    },
    helpers: {
      imports: { [CK]: ['toLinearSrgbInto'] },
      code: `export const help_linear = (color) => {
  const out = toLinearSrgbInto({ r: 0, g: 0, b: 0, alpha: 1 }, color);
  return [out.r, out.g, out.b, color.alpha];
};
export const help_oklch = (color) => [color.l, color.c, color.h];`,
    },
  },
  {
    id: 'colorjs.io',
    name: 'colorjs.io',
    packages: ['colorjs.io'],
    entryNote:
      '`colorjs.io/fn`, the tree-shakeable procedural API; spaces are registered as each task needs them.',
    full: `export { default } from 'colorjs.io';`,
    apcaScale: 1,
    tasks: {
      parse: {
        imports: {
          [CJ]: ['getColor', 'ColorSpace', 'sRGB', 'HSL', 'OKLCH', 'P3', 'Lab'],
        },
        setup: [
          'ColorSpace.register(sRGB);',
          'ColorSpace.register(HSL);',
          'ColorSpace.register(OKLCH);',
          'ColorSpace.register(P3);',
          'ColorSpace.register(Lab);',
        ],
        code: 'export const task_parse = (s) => getColor(s);',
      },
      formatHex: {
        imports: { [CJ]: ['serialize', 'to', 'sRGB'] },
        code: "export const task_formatHex = (color) => serialize(to(color, sRGB), { format: 'hex' });",
      },
      oklchToHex: {
        imports: { [CJ]: ['serialize', 'to', 'sRGB', 'OKLCH'] },
        code: "export const task_oklchToHex = (l, c, h) => serialize(to({ space: OKLCH, coords: [l, c, h], alpha: 1 }, sRGB), { format: 'hex' });",
      },
      inSrgb: {
        imports: { [CJ]: ['inGamut', 'sRGB', 'OKLCH'] },
        code: 'export const task_inSrgb = (l, c, h) => inGamut({ space: OKLCH, coords: [l, c, h], alpha: 1 }, sRGB);',
      },
      gamutMap: {
        imports: { [CJ]: ['toGamut', 'sRGB', 'OKLCH'] },
        code: "export const task_gamutMap = (l, c, h) => toGamut({ space: OKLCH, coords: [l, c, h], alpha: 1 }, { space: sRGB, method: 'css' });",
      },
      gamutMapChroma: {
        imports: { [CJ]: ['toGamut', 'sRGB', 'OKLCH'] },
        // Bisect OKLCH chroma until in gamut; jnd 0 turns off the
        // "close enough, clip" shortcut so this is plain chroma reduction.
        code: "export const task_gamutMapChroma = (l, c, h) => toGamut({ space: OKLCH, coords: [l, c, h], alpha: 1 }, { space: sRGB, method: 'oklch.c', jnd: 0 });",
      },
      wcag: {
        imports: { [CJ]: ['contrastWCAG21'] },
        code: 'export const task_wcag = (a, b) => contrastWCAG21(a, b);',
      },
      apca: {
        imports: { [CJ]: ['contrastAPCA'] },
        // colorjs.io takes the background first.
        code: 'export const task_apca = (text, bg) => contrastAPCA(bg, text);',
      },
      deltaE2000: {
        imports: { [CJ]: ['deltaE2000'] },
        code: 'export const task_deltaE2000 = (a, b) => deltaE2000(a, b);',
      },
      deltaEOK: {
        imports: { [CJ]: ['deltaEOK'] },
        code: 'export const task_deltaEOK = (a, b) => deltaEOK(a, b);',
      },
      mixOklab: {
        imports: { [CJ]: ['mix', 'OKLab'] },
        code: 'export const task_mixOklab = (a, b) => mix(a, b, 0.5, { space: OKLab, outputSpace: OKLab });',
      },
      mixOklch: {
        imports: { [CJ]: ['mix', 'OKLCH'] },
        code: 'export const task_mixOklch = (a, b) => mix(a, b, 0.5, { space: OKLCH, outputSpace: OKLCH });',
      },
      mixSrgb: {
        imports: { [CJ]: ['mix', 'sRGB'] },
        code: 'export const task_mixSrgb = (a, b) => mix(a, b, 0.5, { space: sRGB, outputSpace: sRGB });',
      },
    },
    helpers: {
      imports: { [CJ]: ['to', 'sRGB_Linear', 'OKLCH'] },
      code: `export const help_linear = (color) => {
  const out = to(color, sRGB_Linear);
  return [...out.coords.map((v) => (Number.isNaN(v) ? 0 : v)), color.alpha ?? 1];
};
export const help_oklch = (color) => to(color, OKLCH).coords;`,
    },
  },
  {
    id: 'culori',
    name: 'culori',
    packages: ['culori'],
    entryNote:
      '`culori/fn`, the tree-shakeable entry; color modes are registered with `useMode` as each task needs them.',
    full: `export * from 'culori';`,
    apcaScale: null,
    tasks: {
      parse: {
        imports: {
          [CU]: [
            'parse',
            'useMode',
            'modeRgb',
            'modeHsl',
            'modeOklch',
            'modeP3',
            'modeLab',
          ],
        },
        setup: [
          'useMode(modeRgb);',
          'useMode(modeHsl);',
          'useMode(modeOklch);',
          'useMode(modeP3);',
          'useMode(modeLab);',
        ],
        code: 'export const task_parse = (s) => parse(s);',
      },
      formatHex: {
        imports: { [CU]: ['formatHex', 'useMode', 'modeRgb'] },
        setup: ['useMode(modeRgb);'],
        code: 'export const task_formatHex = (color) => formatHex(color);',
      },
      oklchToHex: {
        imports: { [CU]: ['formatHex', 'useMode', 'modeRgb', 'modeOklch'] },
        setup: ['useMode(modeRgb);', 'useMode(modeOklch);'],
        code: "export const task_oklchToHex = (l, c, h) => formatHex({ mode: 'oklch', l, c, h });",
      },
      inSrgb: {
        imports: { [CU]: ['inGamut', 'useMode', 'modeRgb', 'modeOklch'] },
        setup: ['useMode(modeRgb);', 'useMode(modeOklch);'],
        code: `const inRgbGamut = inGamut('rgb');
export const task_inSrgb = (l, c, h) => inRgbGamut({ mode: 'oklch', l, c, h });`,
      },
      gamutMap: {
        imports: { [CU]: ['toGamut', 'useMode', 'modeRgb', 'modeOklch'] },
        setup: ['useMode(modeRgb);', 'useMode(modeOklch);'],
        code: `const toRgbGamut = toGamut('rgb', 'oklch');
export const task_gamutMap = (l, c, h) => toRgbGamut({ mode: 'oklch', l, c, h });`,
      },
      gamutMapChroma: {
        imports: { [CU]: ['clampChroma', 'useMode', 'modeRgb', 'modeOklch'] },
        setup: ['useMode(modeRgb);', 'useMode(modeOklch);'],
        code: "export const task_gamutMapChroma = (l, c, h) => clampChroma({ mode: 'oklch', l, c, h }, 'oklch');",
      },
      wcag: {
        imports: { [CU]: ['wcagContrast', 'useMode', 'modeRgb', 'modeLrgb'] },
        setup: ['useMode(modeRgb);', 'useMode(modeLrgb);'],
        code: 'export const task_wcag = (a, b) => wcagContrast(a, b);',
      },
      deltaE2000: {
        imports: {
          [CU]: ['differenceCiede2000', 'useMode', 'modeRgb', 'modeLab65'],
        },
        setup: ['useMode(modeRgb);', 'useMode(modeLab65);'],
        code: `const ciede2000 = differenceCiede2000();
export const task_deltaE2000 = (a, b) => ciede2000(a, b);`,
      },
      deltaEOK: {
        imports: {
          [CU]: ['differenceEuclidean', 'useMode', 'modeRgb', 'modeOklab'],
        },
        setup: ['useMode(modeRgb);', 'useMode(modeOklab);'],
        code: `const euclideanOklab = differenceEuclidean('oklab');
export const task_deltaEOK = (a, b) => euclideanOklab(a, b);`,
      },
      mixOklab: {
        imports: { [CU]: ['interpolate', 'useMode', 'modeRgb', 'modeOklab'] },
        setup: ['useMode(modeRgb);', 'useMode(modeOklab);'],
        code: "export const task_mixOklab = (a, b) => interpolate([a, b], 'oklab')(0.5);",
      },
      mixOklch: {
        imports: { [CU]: ['interpolate', 'useMode', 'modeRgb', 'modeOklch'] },
        setup: ['useMode(modeRgb);', 'useMode(modeOklch);'],
        code: "export const task_mixOklch = (a, b) => interpolate([a, b], 'oklch')(0.5);",
      },
      mixSrgb: {
        imports: { [CU]: ['interpolate', 'useMode', 'modeRgb'] },
        setup: ['useMode(modeRgb);'],
        code: "export const task_mixSrgb = (a, b) => interpolate([a, b], 'rgb')(0.5);",
      },
    },
    helpers: {
      imports: { [CU]: ['converter', 'useMode', 'modeLrgb', 'modeOklch'] },
      setup: ['useMode(modeLrgb);', 'useMode(modeOklch);'],
      code: `const toLrgb = converter('lrgb');
const toOklch = converter('oklch');
export const help_linear = (color) => {
  const out = toLrgb(color);
  return [out.r, out.g, out.b, color.alpha ?? 1];
};
export const help_oklch = (color) => {
  const out = toOklch(color);
  return [out.l, out.c, out.h];
};`,
    },
  },
  {
    id: 'chroma-js',
    name: 'chroma-js',
    packages: ['chroma-js'],
    entryNote:
      '`chroma-js` default entry. Its modules register themselves on import (no `sideEffects` flag), so unused parts are not removed.',
    full: `export { default } from 'chroma-js';`,
    apcaScale: 1,
    tasks: {
      parse: {
        imports: { [CH]: ['default as chroma'] },
        code: 'export const task_parse = (s) => chroma(s);',
      },
      formatHex: {
        imports: { [CH]: ['default as chroma'] },
        code: 'export const task_formatHex = (color) => color.hex();',
      },
      oklchToHex: {
        imports: { [CH]: ['default as chroma'] },
        code: 'export const task_oklchToHex = (l, c, h) => chroma.oklch(l, c, h).hex();',
      },
      inSrgb: {
        imports: { [CH]: ['default as chroma'] },
        // `clipped()` reports whether the RGB channels had to be clipped.
        code: 'export const task_inSrgb = (l, c, h) => !chroma.oklch(l, c, h).clipped();',
      },
      wcag: {
        imports: { [CH]: ['default as chroma'] },
        code: 'export const task_wcag = (a, b) => chroma.contrast(a, b);',
      },
      apca: {
        imports: { [CH]: ['default as chroma'] },
        code: 'export const task_apca = (text, bg) => chroma.contrastAPCA(text, bg);',
      },
      deltaE2000: {
        imports: { [CH]: ['default as chroma'] },
        code: 'export const task_deltaE2000 = (a, b) => chroma.deltaE(a, b);',
      },
      deltaEOK: {
        imports: { [CH]: ['default as chroma'] },
        code: "export const task_deltaEOK = (a, b) => chroma.distance(a, b, 'oklab');",
      },
      mixOklab: {
        imports: { [CH]: ['default as chroma'] },
        code: "export const task_mixOklab = (a, b) => chroma.mix(a, b, 0.5, 'oklab');",
      },
      mixOklch: {
        imports: { [CH]: ['default as chroma'] },
        code: "export const task_mixOklch = (a, b) => chroma.mix(a, b, 0.5, 'oklch');",
      },
      mixSrgb: {
        imports: { [CH]: ['default as chroma'] },
        code: "export const task_mixSrgb = (a, b) => chroma.mix(a, b, 0.5, 'rgb');",
      },
    },
    helpers: {
      imports: {},
      code: `export const help_srgb = (color) => [...color.rgb(false).map((v) => v / 255), color.alpha()];
export const help_oklch = (color) => color.oklch();`,
    },
  },
  {
    id: 'd3',
    name: 'd3-color + d3-interpolate',
    packages: ['d3-color', 'd3-interpolate'],
    entryNote: '`d3-color` and `d3-interpolate` (ESM, `sideEffects: false`).',
    full: `export * from 'd3-color';\nexport * from 'd3-interpolate';`,
    apcaScale: null,
    tasks: {
      parse: {
        imports: { 'd3-color': ['color'] },
        code: 'export const task_parse = (s) => color(s);',
      },
      formatHex: {
        imports: {},
        code: 'export const task_formatHex = (c) => c.formatHex();',
      },
      // No mixOklab or mixOklch: d3-interpolate's interpolateLab and
      // interpolateHcl work in CIELAB and CIE LCh, not OKLab or OKLCH.
      mixSrgb: {
        imports: { 'd3-interpolate': ['interpolateRgb'] },
        // d3-interpolate returns a CSS `rgb()` string.
        code: 'export const task_mixSrgb = (a, b) => interpolateRgb(a, b)(0.5);',
      },
    },
    helpers: {
      imports: { 'd3-color': ['rgb', 'color as d3color'] },
      code: `export const help_srgb = (c) => {
  const x = rgb(typeof c === 'string' ? d3color(c) : c);
  return [x.r / 255, x.g / 255, x.b / 255, x.opacity];
};`,
    },
  },
];
