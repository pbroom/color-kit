// Measures color-kit against colorjs.io, culori, chroma-js and d3-color /
// d3-interpolate, and writes apps/docs/src/data/compare.json.
//
//   pnpm compare            (from the repo root: builds, installs, measures)
//   node scripts/compare/measure.mjs [--quick]
//
// See README.md in this folder for the method.

import { build } from 'esbuild';
import { Bench } from 'tinybench';
import { brotliCompressSync, constants as zlib, gzipSync } from 'node:zlib';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import console from 'node:console';
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LIBRARIES } from './libraries.mjs';
import { FEATURES } from './features.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT_FILE = path.join(ROOT, 'apps/docs/src/data/compare.json');
/** The few numbers the docs home page shows, so it does not load the rest. */
const SUMMARY_FILE = path.join(ROOT, 'apps/docs/src/data/compare-summary.json');
/** Home page stats: one bundle group and two timed calls. */
const SUMMARY_SIZE_GROUP = 'basic';
const SUMMARY_BENCHES = ['gamut-map', 'parse-hex'];
const CACHE = path.join(HERE, '.cache');
const QUICK = process.argv.includes('--quick');
/** Time benches and libraries in reverse order (to check order independence). */
const REVERSE = process.argv.includes('--reverse');

const BENCH_TIME_MS = QUICK ? 60 : 500;
const BENCH_WARMUP_MS = QUICK ? 20 : 150;
const ROUNDS = QUICK ? 1 : 5;
/** Calls per timed sample, so per-call timer overhead does not dominate. */
const BATCH = 100;

// ---------------------------------------------------------------------------
// Tasks

/**
 * Pairs for the OKLab and OKLCH mixes. Their midpoints are compared as OKLCH
 * coordinates, not sRGB, because some fall outside sRGB (red and blue in
 * OKLCH) and libraries differ in whether and how they bring results back.
 * The gray pairs check powerless hues.
 */
const PERCEPTUAL_MIX_INPUTS = [
  ['#3b82f6', '#ef4444'],
  ['#ff0000', '#0000ff'],
  ['#ff0000', '#00ff00'],
  ['#a855f7', '#22c55e'],
  ['#777777', '#3b82f6'],
  ['#000000', '#ffffff'],
];

/** Every task function, in display order, with how outputs are compared. */
const FUNCTIONS = [
  {
    id: 'parse',
    label: 'Parse a CSS color string',
    compare: 'color',
    tolerance: 0.002,
    inputs: [
      ['#3b82f6'],
      ['rgb(59, 130, 246)'],
      ['rgb(59 130 246 / 0.5)'],
      ['hsl(217 91% 60%)'],
      ['oklch(0.7 0.15 30)'],
      ['color(display-p3 0.2 0.5 0.9)'],
      ['lab(52% 40 -60)'],
    ],
  },
  {
    id: 'formatHex',
    label: 'Format a parsed color as hex',
    compare: 'hex',
    tolerance: 1,
    parsedInputs: [['#3b82f6'], ['#0f172a'], ['#fefce8'], ['#a855f7']],
  },
  {
    id: 'oklchToHex',
    label: 'OKLCH coordinates to sRGB hex',
    compare: 'hex',
    tolerance: 1,
    inputs: [
      [0.7, 0.15, 30],
      [0.5, 0.1, 250],
      [0.9, 0.05, 100],
      [0.3, 0.08, 320],
    ],
  },
  {
    id: 'inSrgb',
    label: 'Is an OKLCH color inside sRGB?',
    compare: 'boolean',
    tolerance: 0,
    inputs: [
      [0.7, 0.15, 30],
      [0.7, 0.3, 150],
      [0.5, 0.1, 250],
      [0.9, 0.2, 100],
      [0.628, 0.2577, 29.23],
    ],
  },
  {
    id: 'gamutMap',
    label: 'Gamut-map an OKLCH color into sRGB (CSS Color 4 method)',
    compare: 'color',
    tolerance: 0.005,
    inputs: [
      [0.7, 0.3, 150],
      [0.5, 0.35, 30],
      [0.9, 0.3, 100],
      [0.4, 0.4, 270],
      [0.95, 0.2, 200],
    ],
  },
  {
    id: 'gamutMapChroma',
    label: 'Gamut-map an OKLCH color into sRGB by reducing chroma',
    compare: 'color',
    tolerance: 0.005,
    inputs: [
      [0.7, 0.3, 150],
      [0.5, 0.35, 30],
      [0.9, 0.3, 100],
      [0.4, 0.4, 270],
      [0.95, 0.2, 200],
    ],
  },
  {
    id: 'wcag',
    label: 'WCAG 2 contrast ratio',
    compare: 'number',
    tolerance: 0.005,
    parsedInputs: [
      ['#777777', '#ffffff'],
      ['#3b82f6', '#ffffff'],
      ['#1e293b', '#f8fafc'],
      ['#000000', '#ffffff'],
    ],
  },
  {
    id: 'apca',
    label: 'APCA contrast (Lc)',
    compare: 'apca',
    tolerance: 0.1,
    parsedInputs: [
      ['#777777', '#ffffff'],
      ['#3b82f6', '#ffffff'],
      ['#ffffff', '#1e293b'],
      ['#ffffff', '#000000'],
    ],
  },
  {
    id: 'deltaE2000',
    label: 'CIEDE2000 color difference',
    compare: 'number',
    tolerance: 0.01,
    parsedInputs: [
      ['#3b82f6', '#2563eb'],
      ['#ff0000', '#00ff00'],
      ['#777777', '#787878'],
      ['#000000', '#ffffff'],
      ['#a855f7', '#22c55e'],
    ],
  },
  {
    id: 'deltaEOK',
    label: 'ΔEOK (Euclidean distance in OKLab)',
    compare: 'number',
    tolerance: 0.0001,
    parsedInputs: [
      ['#3b82f6', '#2563eb'],
      ['#ff0000', '#00ff00'],
      ['#777777', '#787878'],
      ['#000000', '#ffffff'],
    ],
  },
  {
    id: 'mixSrgb',
    label: 'Mix two colors in sRGB (t = 0.5)',
    compare: 'color',
    tolerance: 0.002,
    parsedInputs: [
      ['#3b82f6', '#ef4444'],
      ['#ff0000', '#00ff00'],
      ['#a855f7', '#22c55e'],
    ],
  },
  {
    id: 'mixOklab',
    label: 'Mix two colors in OKLab (t = 0.5)',
    compare: 'oklch',
    tolerance: 0.002,
    parsedInputs: PERCEPTUAL_MIX_INPUTS,
  },
  {
    id: 'mixOklch',
    label: 'Mix two colors in OKLCH (t = 0.5)',
    compare: 'oklch',
    tolerance: 0.002,
    parsedInputs: PERCEPTUAL_MIX_INPUTS,
  },
];

/** Timed calls: one representative input per task. */
const BENCHES = [
  {
    id: 'parse-hex',
    fn: 'parse',
    label: 'parse("#3b82f6")',
    args: ['#3b82f6'],
  },
  {
    id: 'parse-oklch',
    fn: 'parse',
    label: 'parse("oklch(0.7 0.15 30)")',
    args: ['oklch(0.7 0.15 30)'],
  },
  {
    id: 'parse-p3',
    fn: 'parse',
    label: 'parse("color(display-p3 0.2 0.5 0.9)")',
    args: ['color(display-p3 0.2 0.5 0.9)'],
  },
  {
    id: 'format-hex',
    fn: 'formatHex',
    label: 'hex of a color parsed from "#3b82f6"',
    parsed: ['#3b82f6'],
  },
  {
    id: 'oklch-to-hex',
    fn: 'oklchToHex',
    label: 'oklch(0.7 0.15 30) → hex',
    args: [0.7, 0.15, 30],
  },
  {
    id: 'in-srgb',
    fn: 'inSrgb',
    label: 'is oklch(0.7 0.15 30) in sRGB?',
    args: [0.7, 0.15, 30],
  },
  {
    id: 'gamut-map',
    fn: 'gamutMap',
    label: 'map oklch(0.7 0.3 150) into sRGB (CSS Color 4)',
    args: [0.7, 0.3, 150],
  },
  {
    id: 'gamut-map-chroma',
    fn: 'gamutMapChroma',
    label: 'map oklch(0.7 0.3 150) into sRGB (chroma reduction)',
    args: [0.7, 0.3, 150],
  },
  {
    id: 'wcag',
    fn: 'wcag',
    label: 'WCAG ratio, #3b82f6 on #ffffff',
    parsed: ['#3b82f6', '#ffffff'],
  },
  {
    id: 'apca',
    fn: 'apca',
    label: 'APCA Lc, #3b82f6 on #ffffff',
    parsed: ['#3b82f6', '#ffffff'],
  },
  {
    id: 'delta-e-2000',
    fn: 'deltaE2000',
    label: 'ΔE2000, #3b82f6 vs #2563eb',
    parsed: ['#3b82f6', '#2563eb'],
  },
  {
    id: 'delta-e-ok',
    fn: 'deltaEOK',
    label: 'ΔEOK, #3b82f6 vs #2563eb',
    parsed: ['#3b82f6', '#2563eb'],
  },
  {
    id: 'mix-srgb',
    fn: 'mixSrgb',
    label: 'mix #3b82f6 and #ef4444 in sRGB',
    parsed: ['#3b82f6', '#ef4444'],
  },
  {
    id: 'mix-oklab',
    fn: 'mixOklab',
    label: 'mix #3b82f6 and #ef4444 in OKLab',
    parsed: ['#3b82f6', '#ef4444'],
  },
  {
    id: 'mix-oklch',
    fn: 'mixOklch',
    label: 'mix #3b82f6 and #ef4444 in OKLCH',
    parsed: ['#3b82f6', '#ef4444'],
  },
];

/** Bundle groups: what an app imports for a common job. */
const GROUPS = [
  {
    id: 'basic',
    label: 'Parse, format hex, WCAG contrast',
    tasks: ['parse', 'formatHex', 'wcag'],
  },
  {
    id: 'gamut',
    label: 'sRGB gamut check, CSS gamut mapping, hex',
    tasks: ['inSrgb', 'gamutMap', 'formatHex'],
  },
  {
    id: 'all',
    label: 'Every task in this comparison',
    tasks: FUNCTIONS.map((fn) => fn.id),
  },
  { id: 'full', label: 'The whole default entry', full: true },
];

/** CSS color syntaxes for the parsing-breadth check (default entries). */
const SYNTAXES = [
  ['named', 'rebeccapurple'],
  ['transparent', 'transparent'],
  ['hex (uppercase)', '#3B82F6'],
  ['hex (3 digits)', '#38f'],
  ['hex (8 digits)', '#3b82f680'],
  ['rgb() legacy commas', 'rgb(59, 130, 246)'],
  ['rgba() legacy commas', 'rgba(59, 130, 246, 0.5)'],
  ['rgb() space syntax', 'rgb(59 130 246 / 50%)'],
  ['rgb() percentages', 'rgb(23% 51% 96%)'],
  ['rgb() with none', 'rgb(none 130 246)'],
  ['hsl() legacy commas', 'hsl(217, 91%, 60%)'],
  ['hsl() space syntax', 'hsl(217deg 91% 60%)'],
  ['hsl() unitless', 'hsl(217 91 60)'],
  ['hue in turn', 'hsl(0.6turn 91% 60%)'],
  ['hwb()', 'hwb(217 23% 4%)'],
  ['lab()', 'lab(52.3% 40 -60)'],
  ['lch()', 'lch(52% 70 300)'],
  ['oklab()', 'oklab(0.62 -0.03 -0.19)'],
  ['oklch()', 'oklch(0.62 0.19 260)'],
  ['oklch() percent and deg', 'oklch(62% 0.19 260deg)'],
  ['none keyword', 'oklch(0.62 none 260)'],
  ['color(srgb)', 'color(srgb 0.23 0.51 0.96)'],
  ['color(srgb-linear)', 'color(srgb-linear 0.04 0.22 0.92)'],
  ['color(display-p3)', 'color(display-p3 0.3 0.5 0.95)'],
  ['color(rec2020)', 'color(rec2020 0.3 0.45 0.9)'],
  ['color(a98-rgb)', 'color(a98-rgb 0.3 0.5 0.95)'],
  ['color(prophoto-rgb)', 'color(prophoto-rgb 0.4 0.45 0.85)'],
  ['color(xyz-d65)', 'color(xyz-d65 0.2 0.2 0.9)'],
  ['color(xyz-d50)', 'color(xyz-d50 0.2 0.2 0.7)'],
  ['color(xyz)', 'color(xyz 0.2 0.2 0.9)'],
];

const REFERENCE = 'colorjs.io';

// ---------------------------------------------------------------------------
// Color math for comparing outputs (independent of every library measured).

function srgbToLinear(v) {
  const a = Math.abs(v);
  return (
    Math.sign(v) * (a <= 0.04045 ? a / 12.92 : ((a + 0.055) / 1.055) ** 2.4)
  );
}

function linearToOklab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function deltaEOK(x, y) {
  const a = linearToOklab(x);
  const b = linearToOklab(y);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/**
 * OKLCH coordinates to OKLab. A missing or NaN hue (a powerless hue on an
 * achromatic color) counts as 0; it only matters if chroma is not ~0.
 */
function oklchToOklab([l, c, h]) {
  const rad = Number.isFinite(h) ? (h * Math.PI) / 180 : 0;
  return [l, c * Math.cos(rad), c * Math.sin(rad)];
}

/** ΔEOK between two OKLCH coordinate triples, without leaving OKLab. */
function deltaEOKFromOklch(x, y) {
  const a = oklchToOklab(x);
  const b = oklchToOklab(y);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function hexChannels(hex) {
  let h = String(hex).trim().toLowerCase().replace(/^#/, '');
  if (h.length === 3 || h.length === 4) h = [...h].map((d) => d + d).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

// ---------------------------------------------------------------------------
// Bundling

const require = createRequire(import.meta.url);

function entrySource(lib, taskIds, withHelpers) {
  const parts = taskIds.map((id) => lib.tasks[id]).filter(Boolean);
  if (withHelpers) parts.push(lib.helpers);
  const imports = new Map();
  const setup = [];
  for (const part of parts) {
    for (const [mod, names] of Object.entries(part.imports ?? {})) {
      if (!imports.has(mod)) imports.set(mod, new Set());
      for (const name of names) imports.get(mod).add(name);
    }
    for (const line of part.setup ?? []) {
      if (!setup.includes(line)) setup.push(line);
    }
  }
  return [
    ...[...imports].map(
      ([mod, names]) => `import { ${[...names].join(', ')} } from '${mod}';`,
    ),
    ...setup,
    ...parts.map((part) => part.code),
  ].join('\n');
}

async function bundle(contents) {
  const result = await build({
    stdin: { contents, resolveDir: HERE, loader: 'js', sourcefile: 'entry.js' },
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    treeShaking: true,
    legalComments: 'none',
    write: false,
    logLevel: 'silent',
  });
  return result.outputFiles[0].contents;
}

function sizes(bytes) {
  return {
    minified: bytes.byteLength,
    gzip: gzipSync(bytes, { level: 9 }).byteLength,
    brotli: brotliCompressSync(bytes, {
      params: {
        [zlib.BROTLI_PARAM_QUALITY]: 11,
        [zlib.BROTLI_PARAM_SIZE_HINT]: bytes.byteLength,
      },
    }).byteLength,
  };
}

// ---------------------------------------------------------------------------
// Library metadata

async function packageJson(name) {
  if (name === '@pbroom/color-kit') {
    return JSON.parse(
      await readFile(
        path.join(ROOT, 'packages/color-kit/package.json'),
        'utf8',
      ),
    );
  }
  return JSON.parse(
    await readFile(
      path.join(HERE, 'node_modules', name, 'package.json'),
      'utf8',
    ),
  );
}

async function libraryInfo(lib) {
  const packages = [];
  for (const name of lib.packages) {
    const pkg = await packageJson(name);
    packages.push({
      name,
      version: pkg.version,
      license: pkg.license,
      dependencies: Object.keys(pkg.dependencies ?? {}),
    });
  }
  return { id: lib.id, name: lib.name, entry: lib.entryNote, packages };
}

// ---------------------------------------------------------------------------
// Output checks

function linearOf(mod, value) {
  if (mod.help_linear) return mod.help_linear(value);
  const [r, g, b, alpha] = mod.help_srgb(value);
  return [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b), alpha];
}

function safeCall(fn, args) {
  try {
    const value = fn(...args);
    return value === null || value === undefined
      ? { ok: false }
      : { ok: true, value };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

function deviation(fnSpec, lib, mod, value, refLib, refMod, refValue) {
  switch (fnSpec.compare) {
    case 'color':
      return deltaEOK(linearOf(mod, value), linearOf(refMod, refValue));
    case 'oklch':
      return deltaEOKFromOklch(
        mod.help_oklch(value),
        refMod.help_oklch(refValue),
      );
    case 'hex': {
      const a = hexChannels(value);
      const b = hexChannels(refValue);
      return Math.max(...a.map((v, i) => Math.abs(v - b[i])));
    }
    case 'boolean':
      return value === refValue ? 0 : 1;
    case 'apca':
      return Math.abs(value * lib.apcaScale - refValue * refLib.apcaScale);
    default:
      return Math.abs(value - refValue);
  }
}

const UNITS = {
  color: 'ΔEOK',
  oklch: 'ΔEOK from OKLCH coordinates',
  hex: 'max channel difference (0-255)',
  boolean: 'mismatches',
  apca: 'Lc',
  number: 'absolute difference',
};

function display(fnSpec, lib, mod, value) {
  if (fnSpec.compare === 'color') {
    const [r, g, b] = linearOf(mod, value).map((v) => +v.toFixed(5));
    return `linear sRGB ${r} ${g} ${b}`;
  }
  if (fnSpec.compare === 'oklch') {
    const [l, c, h] = mod.help_oklch(value);
    const hue = Number.isFinite(h) ? +h.toFixed(2) : 'none';
    return `oklch ${+l.toFixed(5)} ${+c.toFixed(5)} ${hue}`;
  }
  if (fnSpec.compare === 'apca') return +(value * lib.apcaScale).toFixed(3);
  if (typeof value === 'number') return +value.toFixed(6);
  return value;
}

function prepareArgs(mod, input, parsed) {
  return parsed ? input.map((css) => mod.task_parse(css)) : input;
}

function runChecks(runtime) {
  const refLib = LIBRARIES.find((lib) => lib.id === REFERENCE);
  const refMod = runtime[REFERENCE];
  const out = {};
  for (const fnSpec of FUNCTIONS) {
    const refFn = refMod[`task_${fnSpec.id}`];
    const inputs = fnSpec.inputs ?? fnSpec.parsedInputs;
    const parsed = !fnSpec.inputs;
    out[fnSpec.id] = {};
    for (const lib of LIBRARIES) {
      const mod = runtime[lib.id];
      const fn = mod[`task_${fnSpec.id}`];
      if (!fn) {
        out[fnSpec.id][lib.id] = { status: 'n/a' };
        continue;
      }
      if (lib.id === REFERENCE) {
        out[fnSpec.id][lib.id] = { status: 'reference' };
        continue;
      }
      let max = 0;
      const unsupported = [];
      const differences = [];
      for (const input of inputs) {
        const got = safeCall(fn, prepareArgs(mod, input, parsed));
        const want = safeCall(refFn, prepareArgs(refMod, input, parsed));
        if (!want.ok) throw new Error(`reference failed on ${input}`);
        if (!got.ok) {
          unsupported.push(input.join(', '));
          continue;
        }
        const d = deviation(
          fnSpec,
          lib,
          mod,
          got.value,
          refLib,
          refMod,
          want.value,
        );
        max = Math.max(max, d);
        if (d > fnSpec.tolerance) {
          differences.push({
            input: input.join(', '),
            got: display(fnSpec, lib, mod, got.value),
            reference: display(fnSpec, refLib, refMod, want.value),
            deviation: +d.toPrecision(3),
          });
        }
      }
      out[fnSpec.id][lib.id] = {
        status: differences.length > 0 ? 'differs' : 'agrees',
        maxDeviation: +max.toPrecision(3),
        checked: inputs.length - unsupported.length,
        ...(unsupported.length > 0 ? { unsupported } : {}),
        ...(differences.length > 0 ? { differences } : {}),
      };
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Parsing breadth (default entries, so every syntax a library knows counts)

async function parsingBreadth() {
  const { default: Color } = await import('colorjs.io');
  const culori = await import('culori');
  const { default: chroma } = await import('chroma-js');
  const d3 = await import('d3-color');
  const ck = await import('@pbroom/color-kit');
  const toLrgb = culori.converter('lrgb');
  const adapters = {
    'color-kit': (s) => {
      const c = ck.parse(s);
      const o = ck.toLinearSrgbInto({ r: 0, g: 0, b: 0, alpha: 1 }, c);
      return [o.r, o.g, o.b, c.alpha];
    },
    'colorjs.io': (s) => {
      const c = new Color(s);
      return [
        ...c.to('srgb-linear').coords.map((v) => (Number.isNaN(v) ? 0 : v)),
        c.alpha,
      ];
    },
    culori: (s) => {
      const c = culori.parse(s);
      if (!c) return null;
      const o = toLrgb(c);
      return [o.r, o.g, o.b, c.alpha ?? 1];
    },
    'chroma-js': (s) => {
      const c = chroma(s);
      return [...c.rgb(false).map((v) => srgbToLinear(v / 255)), c.alpha()];
    },
    d3: (s) => {
      const c = d3.color(s);
      if (!c) return null;
      const x = d3.rgb(c);
      return [
        srgbToLinear(x.r / 255),
        srgbToLinear(x.g / 255),
        srgbToLinear(x.b / 255),
        x.opacity,
      ];
    },
  };
  const results = {};
  for (const lib of LIBRARIES) results[lib.id] = {};
  for (const [label, css] of SYNTAXES) {
    const ref = adapters[REFERENCE](css);
    for (const lib of LIBRARIES) {
      let got = null;
      try {
        got = adapters[lib.id](css);
      } catch {
        got = null;
      }
      if (got && got[3] === 0 && ref[3] === 0) {
        // Fully transparent: channels do not matter (d3 reports NaN).
        results[lib.id][label] = 'yes';
        continue;
      }
      if (!got || got.some((v) => !Number.isFinite(v))) {
        results[lib.id][label] = 'no';
        continue;
      }
      const d = deltaEOK(got, ref);
      const alphaOff = Math.abs(got[3] - ref[3]) > 0.002;
      results[lib.id][label] = d <= 0.002 && !alphaOff ? 'yes' : 'differs';
    }
  }
  return {
    syntaxes: SYNTAXES.map(([label, css]) => ({ label, css })),
    results,
  };
}

// ---------------------------------------------------------------------------
// Benchmarks

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const execFileAsync = promisify(execFile);
const SELF_PATH = fileURLToPath(import.meta.url);

/**
 * Child side: time one (library, bench) pair in this fresh process and
 * print the sample as JSON. Only this one task ever runs through the timed
 * callback here, so its JIT type feedback and optimized code cannot be
 * shaped by other libraries or tasks, or by the order they ran in.
 */
async function timeOne(libId, benchId) {
  const spec = BENCHES.find((b) => b.id === benchId);
  const mod = await import(
    pathToFileURL(path.join(CACHE, `${libId}.mjs`)).href
  );
  const fn = mod[`task_${spec.fn}`];
  const prepare = () =>
    spec.parsed
      ? spec.parsed.map((css) => mod.task_parse(css))
      : [...spec.args];
  // With a single call site the task can be inlined into this loop. Two
  // equal copies of the inputs, alternated per call, keep the compiler from
  // folding constant inputs or hoisting the work out of the loop, and a
  // slot per call keeps every result alive so no call is dropped as dead.
  const inputs = [prepare(), prepare()];
  const results = new Array(BATCH).fill(null);
  const bench = new Bench({
    time: BENCH_TIME_MS,
    warmupTime: BENCH_WARMUP_MS,
    throws: true,
  });
  bench.add(`${benchId}:${libId}`, () => {
    for (let i = 0; i < BATCH; i++) {
      const x = inputs[i & 1];
      results[i] = fn(x[0], x[1], x[2]);
    }
  });
  await bench.run();
  const { result } = bench.tasks[0];
  process.stdout.write(
    JSON.stringify({
      hz: result.throughput.mean * BATCH,
      rme: result.latency.rme,
      sink: typeof results[BATCH - 1],
    }),
  );
}

/**
 * Parent side: one sample from a fresh Node process. Concurrent
 * recompilation is off so V8 optimizes the timed code at the same point in
 * every process; with it on, when a background compile finished decided
 * between equally valid machine code, and some tasks timed up to ±20% apart
 * from one process to the next.
 */
async function timeInChild(libId, benchId) {
  const { stdout } = await execFileAsync(process.execPath, [
    '--no-concurrent-recompilation',
    SELF_PATH,
    '--child',
    libId,
    benchId,
    ...(QUICK ? ['--quick'] : []),
  ]);
  return JSON.parse(stdout);
}

async function runBenchmarks(runtime) {
  const plan = [];
  for (const spec of BENCHES) {
    for (const lib of LIBRARIES) {
      const mod = runtime[lib.id];
      const fn = mod[`task_${spec.fn}`];
      if (!fn) continue;
      const args = spec.parsed
        ? spec.parsed.map((css) => mod.task_parse(css))
        : spec.args;
      const probe = safeCall(fn, args);
      if (!probe.ok) {
        plan.push({ spec, lib, skip: 'input not supported' });
        continue;
      }
      plan.push({ spec, lib });
    }
  }
  const benches = REVERSE ? [...BENCHES].reverse() : BENCHES;
  const libraries = REVERSE ? [...LIBRARIES].reverse() : LIBRARIES;
  const samples = new Map();
  for (let round = 0; round < ROUNDS; round++) {
    // Rotate library order each round so no library always runs first.
    const order = libraries.map(
      (_, i) => libraries[(i + round) % libraries.length].id,
    );
    for (const spec of benches) {
      for (const libId of order) {
        const item = plan.find((p) => p.spec === spec && p.lib.id === libId);
        if (!item || item.skip) continue;
        const name = `${spec.id}:${libId}`;
        if (!samples.has(name)) samples.set(name, []);
        samples.get(name).push(await timeInChild(libId, spec.id));
      }
    }
    console.log(`  round ${round + 1}/${ROUNDS} done`);
  }
  const out = {};
  for (const spec of BENCHES) {
    out[spec.id] = {};
    for (const lib of LIBRARIES) {
      const item = plan.find((p) => p.spec === spec && p.lib.id === lib.id);
      if (!item) {
        out[spec.id][lib.id] = { status: 'n/a' };
        continue;
      }
      if (item.skip) {
        out[spec.id][lib.id] = { status: 'n/a', reason: item.skip };
        continue;
      }
      const runs = samples.get(`${spec.id}:${lib.id}`);
      const hz = median(runs.map((r) => r.hz));
      out[spec.id][lib.id] = {
        status: 'measured',
        opsPerSec: Math.round(hz),
        nsPerOp: +(1e9 / hz).toPrecision(4),
        rme: +median(runs.map((r) => r.rme)).toFixed(2),
        rounds: runs.map((r) => Math.round(r.hz)),
      };
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Feature matrix: hand-written claims, checked against what the script found.

function checkFeatures(checks) {
  for (const feature of FEATURES) {
    if (!feature.task) continue;
    for (const lib of LIBRARIES) {
      const cell = feature.cells[lib.id];
      if (!cell)
        throw new Error(`feature ${feature.id} has no cell for ${lib.id}`);
      const has = Boolean(lib.tasks[feature.task]);
      if (has && cell.value === 'no') {
        throw new Error(
          `feature ${feature.id}: ${lib.id} implements ${feature.task} but the matrix says no`,
        );
      }
      if (!has && cell.value === 'yes') {
        throw new Error(
          `feature ${feature.id}: ${lib.id} has no ${feature.task} task but the matrix says yes`,
        );
      }
      if (
        checks[feature.task]?.[lib.id]?.status === 'n/a' &&
        cell.value === 'yes'
      ) {
        throw new Error(`feature ${feature.id}: ${lib.id} marked yes but n/a`);
      }
    }
  }
}

/** Fill in measured rows and check claims that the measurements can test. */
function resolveFeatures(parsing, sizeResults, libraries) {
  const total = parsing.syntaxes.length;
  return FEATURES.map((feature) => {
    const cells = {};
    for (const lib of LIBRARIES) {
      const cell = { ...feature.cells[lib.id] };
      if (feature.fromParsing) {
        const yes = Object.values(parsing.results[lib.id]).filter(
          (v) => v === 'yes',
        ).length;
        cell.value = yes === total ? 'yes' : yes === 0 ? 'no' : 'partial';
        cell.text = `${yes} of ${total}`;
      }
      if (feature.fromSizes) {
        const { basic, full } = sizeResults[lib.id];
        const shaken = basic.gzip < 0.8 * full.gzip;
        if (shaken !== (cell.value === 'yes')) {
          throw new Error(
            `tree-shaking claim for ${lib.id} does not match the measured sizes`,
          );
        }
      }
      if (feature.fromPackages) {
        const info = libraries.find((l) => l.id === lib.id);
        const own = new Set(info.packages.map((p) => p.name));
        if (feature.fromPackages === 'license') {
          cell.value = 'text';
          cell.text = [...new Set(info.packages.map((p) => p.license))].join(
            ', ',
          );
        } else {
          const deps = [
            ...new Set(info.packages.flatMap((p) => p.dependencies)),
          ];
          cell.value = 'text';
          cell.text = deps.length === 0 ? 'None' : deps.join(', ');
          if (deps.some((d) => own.has(d)) && !cell.note) {
            cell.note = info.packages
              .filter((p) => p.dependencies.length > 0)
              .map((p) => `${p.name} depends on ${p.dependencies.join(', ')}.`)
              .join(' ');
          }
        }
      }
      if (!cell.value)
        throw new Error(`feature ${feature.id} has no value for ${lib.id}`);
      if (!cell.source)
        throw new Error(`feature ${feature.id} has no source for ${lib.id}`);
      cells[lib.id] = cell;
    }
    const { id, label, home, task } = feature;
    return {
      id,
      label,
      ...(home ? { home } : {}),
      ...(task ? { task } : {}),
      cells,
    };
  });
}

/** The home page subset of `data`: same numbers, nothing recomputed. */
function summarize(data) {
  const group = data.groups.find((g) => g.id === SUMMARY_SIZE_GROUP);
  return {
    $comment: data.$comment,
    generatedAt: data.generatedAt,
    environment: { node: data.environment.node, cpu: data.environment.cpu },
    libraries: data.libraries.map(({ id, name, packages }) => ({
      id,
      name,
      version: packages.map((p) => p.version).join(' / '),
    })),
    features: data.features
      .filter((f) => f.home)
      .map(({ id, label, cells }) => ({
        id,
        label,
        cells: Object.fromEntries(
          Object.entries(cells).map(([lib, { value, text }]) => [
            lib,
            text ? { value, text } : { value },
          ]),
        ),
      })),
    size: {
      group: group.id,
      label: group.label,
      gzip: Object.fromEntries(
        Object.entries(data.sizes).map(([lib, groups]) => [
          lib,
          groups[group.id].complete ? groups[group.id].gzip : null,
        ]),
      ),
    },
    speed: SUMMARY_BENCHES.map((id) => ({
      id,
      label: data.benches.find((b) => b.id === id).label,
      opsPerSec: Object.fromEntries(
        Object.entries(data.speed[id]).map(([lib, r]) => [
          lib,
          r.opsPerSec ?? null,
        ]),
      ),
    })),
  };
}

// ---------------------------------------------------------------------------

async function main() {
  await mkdir(CACHE, { recursive: true });
  const ckDist = path.join(ROOT, 'packages/color-kit/dist/index.js');
  try {
    require.resolve(ckDist);
  } catch {
    throw new Error('Build color-kit first: `pnpm build` at the repo root.');
  }

  console.log('measuring bundle sizes');
  const sizeResults = {};
  for (const lib of LIBRARIES) {
    sizeResults[lib.id] = {};
    for (const group of GROUPS) {
      if (group.full) {
        sizeResults[lib.id][group.id] = {
          ...sizes(await bundle(lib.full)),
          covered: [],
          missing: [],
          complete: true,
        };
        continue;
      }
      const covered = group.tasks.filter((id) => lib.tasks[id]);
      const missing = group.tasks.filter((id) => !lib.tasks[id]);
      sizeResults[lib.id][group.id] = {
        ...sizes(await bundle(entrySource(lib, covered, false))),
        covered,
        missing,
        complete: missing.length === 0,
      };
    }
  }

  console.log('building runtime bundles');
  const runtime = {};
  for (const lib of LIBRARIES) {
    const file = path.join(CACHE, `${lib.id}.mjs`);
    const ids = FUNCTIONS.map((fn) => fn.id).filter((id) => lib.tasks[id]);
    await writeFile(file, await bundle(entrySource(lib, ids, true)));
    runtime[lib.id] = await import(
      `${pathToFileURL(file).href}?t=${Date.now()}`
    );
  }

  console.log('checking outputs against colorjs.io');
  const checks = runChecks(runtime);
  checkFeatures(checks);

  console.log('checking parsing breadth');
  const parsing = await parsingBreadth();

  console.log(`timing (${ROUNDS} rounds)`);
  const speed = await runBenchmarks(runtime);

  const libraries = await Promise.all(LIBRARIES.map(libraryInfo));
  const features = resolveFeatures(parsing, sizeResults, libraries);
  const cpus = os.cpus();
  const data = {
    $comment:
      'Generated by scripts/compare/measure.mjs. Do not edit by hand; rerun `pnpm compare`.',
    generatedAt: new Date().toISOString(),
    quick: QUICK || undefined,
    environment: {
      node: process.version,
      platform: `${os.type()} ${os.release()} (${os.arch()})`,
      cpu: cpus[0]?.model?.trim() ?? 'unknown',
      cores: cpus.length,
      memoryGb: Math.round(os.totalmem() / 2 ** 30),
      esbuild: (await packageJson('esbuild')).version,
      tinybench: (await packageJson('tinybench')).version,
    },
    reference: REFERENCE,
    libraries,
    methodology: {
      bundles:
        'Each group is a small ESM entry that imports only what its tasks call, bundled by esbuild with the same settings for every library: format esm, platform browser, target es2022, minify, tree shaking on, license comments dropped. Sizes are the minified bytes, gzip (zlib level 9) and brotli (quality 11). "The whole default entry" bundles the package root as most apps import it.',
      speed: `tinybench ${(await packageJson('tinybench')).version}, ${BENCH_WARMUP_MS} ms warmup and ${BENCH_TIME_MS} ms per task, ${BATCH} calls per sample, ${ROUNDS} rounds with the library order rotated each round; reported value is the median of the rounds. Every library and task is timed in its own fresh Node process in every round (V8 concurrent recompilation off, so each process optimizes the same way), so no timing shares JIT state with another library or task. Timing runs the same minified bundles that are measured for size. Inputs are prepared outside the timed loop: parsed colors are each library's own parsed object, and OKLCH inputs are plain numbers turned into the library's color object inside the timed call.`,
      checks: `Before timing, every task's output is compared with colorjs.io on several inputs. Colors are compared as ΔEOK computed by this script, hex strings per 0-255 channel, numbers as absolute differences. OKLab and OKLCH mixes are compared on each library's OKLCH coordinates for the result, not on sRGB, because some midpoints fall outside sRGB. A library "differs" when any input is outside the stated tolerance; the inputs and values are listed.`,
      parsing: `Each of ${SYNTAXES.length} CSS color strings is parsed with the library's default entry and compared with colorjs.io (ΔEOK ≤ 0.002 and alpha within 0.002). "differs" means it parsed but produced another color. The list covers CSS Color 4 syntax only; it is not a conformance suite, and CSS Color 5 (color-mix(), relative colors) is not checked.`,
      caveats:
        'Numbers are from one machine and one Node version; relative order is more stable than absolute values. Microbenchmarks reward small call overhead and may not match whole-app performance. Libraries store colors differently (color-kit OKLCH, chroma-js and d3 sRGB, colorjs.io and culori in the space they were created in), which favors each library on tasks in its own space.',
    },
    functions: FUNCTIONS.map(({ id, label, compare, tolerance }) => ({
      id,
      label,
      unit: UNITS[compare],
      tolerance,
    })),
    groups: GROUPS.map(({ id, label, tasks }) => ({
      id,
      label,
      tasks: tasks ?? [],
    })),
    sizes: sizeResults,
    benches: BENCHES.map(({ id, fn, label }) => ({ id, fn, label })),
    speed,
    checks,
    parsing,
    features,
  };

  await mkdir(path.dirname(OUT_FILE), { recursive: true });
  await writeFile(OUT_FILE, `${JSON.stringify(data, null, 2)}\n`);
  await writeFile(
    SUMMARY_FILE,
    `${JSON.stringify(summarize(data), null, 2)}\n`,
  );
  console.log(
    `wrote ${path.relative(ROOT, OUT_FILE)} and ${path.relative(ROOT, SUMMARY_FILE)}`,
  );
}

const CHILD = process.argv.indexOf('--child');
if (CHILD === -1) {
  await main();
} else {
  await timeOne(process.argv[CHILD + 1], process.argv[CHILD + 2]);
}
