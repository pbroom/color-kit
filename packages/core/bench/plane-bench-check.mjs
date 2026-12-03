/* global console, process */
/**
 * Ratcheting gate for the plane benchmark.
 *
 * Runs `plane-bench.mjs` several times in fresh processes, takes the median
 * timing ratio per scenario, and compares the run with
 * `plane-bench.baseline.json`. See README.md in this directory for what is
 * gated and when updating the baseline is legitimate.
 *
 *   node bench/plane-bench-check.mjs                 compare, exit 1 on regression
 *   node bench/plane-bench-check.mjs --out <file>    also write the measured JSON
 *   node bench/plane-bench-check.mjs --runs <n>      bench processes to run (default 5)
 *   node bench/plane-bench-check.mjs --from <file>   use a measured JSON (e.g. the CI artifact) instead of running
 *   node bench/plane-bench-check.mjs --update        rewrite the baseline; timing only tightens
 *   node bench/plane-bench-check.mjs --update --accept-slower   also record slower timing
 *   node bench/plane-bench-check.mjs --update --no-timing       record no timing (timing stays report-only)
 */

import { execFileSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_RUNS,
  TIMING_FAIL_RATIO,
  TIMING_RECORD_MAX_SPREAD,
  WORK_TOLERANCE_OTHER_RUNTIME,
  compare,
  median,
  runtimeKey,
  toBaseline,
} from './plane-bench-gate.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const benchPath = resolve(here, 'plane-bench.mjs');
const baselinePath = resolve(here, 'plane-bench.baseline.json');

const args = process.argv.slice(2);
function flag(name) {
  return args.includes(name);
}
function option(name) {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}

const update = flag('--update');
const acceptSlower = flag('--accept-slower');
const noTiming = flag('--no-timing');
const fromPath = option('--from');
const outPath = option('--out');
let runs = Number(option('--runs') ?? DEFAULT_RUNS);
if (!Number.isInteger(runs) || runs < 1) {
  console.error('--runs must be a positive integer.');
  process.exit(2);
}

function measure() {
  const reports = [];
  for (let index = 0; index < runs; index += 1) {
    const stdout = execFileSync(process.execPath, [benchPath], {
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    reports.push(JSON.parse(stdout));
  }

  const first = reports[0];
  const scenarios = {};
  const unstable = [];
  for (const entry of first.cases) {
    const samples = reports.map((report) =>
      report.cases.find((candidate) => candidate.id === entry.id),
    );
    const deterministic = JSON.stringify([entry.output, entry.work]);
    if (
      samples.some(
        (sample) =>
          JSON.stringify([sample.output, sample.work]) !== deterministic,
      )
    ) {
      unstable.push(entry.id);
    }
    const relativeRuns = samples.map((sample) => sample.relative);
    scenarios[entry.id] = {
      label: entry.label,
      solvers: entry.solvers,
      output: entry.output,
      work: entry.work,
      timing: {
        relative: Number(median(relativeRuns).toFixed(4)),
        relativeRuns,
        medianMs: median(samples.map((sample) => sample.medianMs)),
      },
    };
  }

  return {
    timestamp: first.timestamp,
    environment: first.environment,
    runs,
    calibration: {
      label: first.calibration.label,
      medianMs: median(reports.map((report) => report.calibration.medianMs)),
    },
    unstable,
    scenarios,
  };
}

const measured = fromPath
  ? JSON.parse(readFileSync(resolve(process.cwd(), fromPath), 'utf8'))
  : measure();
runs = measured.runs;
if (outPath) {
  writeFileSync(
    resolve(process.cwd(), outPath),
    `${JSON.stringify(measured, null, 2)}\n`,
  );
}

const previous = existsSync(baselinePath)
  ? JSON.parse(readFileSync(baselinePath, 'utf8'))
  : null;

if (update) {
  if (measured.unstable.length > 0) {
    console.error(
      `Refusing to write a baseline: ${measured.unstable.join(', ')} gave different output or work counters between runs.`,
    );
    process.exit(1);
  }
  const { baseline, kept, noisy } = toBaseline(measured, previous, {
    acceptSlower,
    noTiming,
  });
  if (noisy.length > 0) {
    console.error(
      `Refusing to write a baseline: timing for ${noisy.join(', ')} varied by more than ${Math.round((TIMING_RECORD_MAX_SPREAD - 1) * 100)}% between bench runs. Rerun on a quiet machine, or pass --no-timing to record output and work only.`,
    );
    process.exit(1);
  }
  writeFileSync(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`);
  console.log(`Wrote ${baselinePath}`);
  if (kept.length > 0) {
    console.log(
      `Kept the previous (faster) timing baseline for: ${kept.join(', ')}. Pass --accept-slower to record the slower timing.`,
    );
  }
  process.exit(0);
}

if (!previous) {
  console.error(
    `Missing ${baselinePath}. Run \`pnpm --filter @color-kit/core bench:plane:update\`.`,
  );
  process.exit(1);
}

const { failures, notices, sameRuntime, table } = compare(measured, previous);
const env = measured.environment;
console.log(
  `Plane bench gate: ${runs} runs on ${runtimeKey(env)} (${env.node}); baseline recorded on ${runtimeKey(previous.recordedWith)}.`,
);
console.log(
  `Calibration: ${measured.calibration.medianMs} ms per call (${measured.calibration.label}). timing.relative = scenario time / calibration time, median of ${runs} runs.`,
);
console.log(
  sameRuntime
    ? `Same runtime as the baseline: work counters may not rise, timing fails above baseline x ${TIMING_FAIL_RATIO}.\n`
    : `Different runtime from the baseline: work counters may rise ${WORK_TOLERANCE_OTHER_RUNTIME * 100}%, timing is report-only.\n`,
);
console.log(table);

const inActions = process.env.GITHUB_ACTIONS === 'true';
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `### Plane bench gate: ${failures.length > 0 ? 'failed' : 'passed'}\n\n\`\`\`\n${table}\n\`\`\`\n`,
  );
}

if (notices.length > 0) {
  console.log(
    '\nBetter than the baseline. Tighten it with `pnpm --filter @color-kit/core bench:plane:update` and commit the result:',
  );
  for (const notice of notices) {
    console.log(`  - ${notice}`);
    if (inActions) console.log(`::notice title=Plane bench::${notice}`);
  }
}

if (failures.length > 0) {
  console.error(`\nPlane bench gate FAILED (${failures.length}):`);
  for (const failure of failures) {
    console.error(`  - ${failure}`);
    if (inActions) console.log(`::error title=Plane bench::${failure}`);
  }
  console.error(
    '\nIf the change is intended, see packages/core/bench/README.md, then run `pnpm --filter @color-kit/core bench:plane:update` and commit the baseline.',
  );
  process.exit(1);
}

console.log('\nPlane bench gate passed.');
