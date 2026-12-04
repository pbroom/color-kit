# Library comparison

Measures color-kit against colorjs.io, culori, chroma-js and d3-color /
d3-interpolate, and writes the results the docs site shows:

- `apps/docs/src/data/compare.json`: the full run, read by `/compare`.
- `apps/docs/src/data/compare-summary.json`: the few numbers the home page
  shows, copied from the same run.

## Run it

From the repository root:

```sh
pnpm compare
```

That builds the color-kit packages, installs this folder's pinned
dependencies and runs `measure.mjs`. A full run takes a few minutes. For a
fast smoke run that does not produce representative timings (one short
round), use `node scripts/compare/measure.mjs --quick` after a build; the
page then says the numbers are from a quick run. Commit the JSON from a full
run on an otherwise idle machine.

This folder is not part of the pnpm workspace: it has its own
`package.json` and `pnpm-lock.yaml`, so competitor packages never enter the
main lockfile. Install it with `pnpm install --ignore-workspace`. color-kit
is linked from `packages/color-kit`, so the script measures the facade's
built `dist/`.

## What it does

1. **Tasks.** `libraries.mjs` holds, per library, one small code fragment
   per task (parse a CSS string, format hex, OKLCH to hex, sRGB gamut check,
   gamut mapping by the CSS Color 4 method and by chroma reduction, WCAG and
   APCA contrast, ΔE2000, ΔEOK, mixing in sRGB, OKLab and OKLCH). Each fragment
   is the minimal call from that library's docs. A library without an API
   for a task has no fragment and is reported as n/a; no task is filled in
   with extra code.
2. **Bundle size.** Fragments are combined into entry files per group
   (parse + hex + WCAG; gamut check + gamut mapping + hex; every task; the
   whole default entry) and bundled by esbuild with the same settings for
   every library (ESM, browser, ES2022, minify, tree shaking, no license
   comments). Sizes are minified, gzip (zlib level 9) and brotli (quality 11) bytes. colorjs.io and culori are measured through their tree-shakeable
   `fn` entries.
3. **Output checks.** The "every task" bundle of each library, plus helpers
   that expose results as linear sRGB and as OKLCH, is imported in Node.
   Each task runs on several inputs and is compared with colorjs.io: colors
   as ΔEOK (computed by this script, not by any library), hex per channel,
   numbers as absolute differences. OKLab and OKLCH mixes are compared as
   ΔEOK between OKLCH coordinates, since some midpoints are outside sRGB. Results outside the tolerance are listed in the JSON with
   inputs and values.
4. **Parsing breadth.** A list of CSS Color 4 strings is parsed with each
   library's default entry and compared with colorjs.io.
5. **Speed.** tinybench times the same bundles: warmup, 500 ms per task, 100
   calls per sample, five rounds with the library order rotated, median
   reported with its relative margin of error. Each (library, task) pair is
   timed in its own fresh Node process every round, so V8's type feedback
   and optimized code for one timing are never shaped by another library or
   task (a shared timing callback made results depend on what ran before).
   Children run with `--no-concurrent-recompilation`: with background
   compilation, some tasks landed on different machine code from process
   to process and timed up to ±20% apart. The timed loop alternates two
   equal copies of the inputs and keeps every result, so once a task is
   inlined the compiler cannot fold constant inputs or drop unused calls.
   `--reverse` times benches and libraries in reverse order, to check that
   results do not depend on order.
6. **Features.** `features.mjs` is the hand-written matrix with a source for
   every cell. The script fails if a row tied to a task says `yes` for a
   library without that task or `no` for one with it, and if the
   tree-shaking row disagrees with the measured sizes. Parsing counts,
   dependencies and licenses are filled in from the run.

## Updating

- To measure a new version of a library, change its exact version in
  `package.json`, run `pnpm install --ignore-workspace` here, update source
  links in `features.mjs` that point at a version tag, and rerun.
- To add a task, add a `FUNCTIONS` entry (inputs, comparison, tolerance) and
  usually a `BENCHES` entry in `measure.mjs`, then a fragment per library in
  `libraries.mjs`.
