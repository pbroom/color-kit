import { describe, expect, it } from 'vitest';
import {
  TIMING_FAIL_RATIO,
  TIMING_RECORD_MAX_SPREAD,
  WORK_TOLERANCE_OTHER_RUNTIME,
  compare,
  runtimeKey,
  toBaseline,
  // @ts-expect-error -- untyped bench script
} from '../bench/plane-bench-gate.mjs';

const CI = { node: 'v22.23.4', platform: 'linux', arch: 'x64' };
const NODE_24 = { node: 'v24.1.0', platform: 'linux', arch: 'x64' };

const baselineScenario = () => ({
  label: 'scenario',
  output: { pathCount: 2, pointCount: 10, hash: 'aaaa' },
  work: { sampleCount: 1000, cellCount: 0 },
  timing: { relative: 1 },
});

const baseline = (overrides: Record<string, unknown> = {}) => ({
  version: 1,
  recordedWith: CI,
  calibration: 'cal',
  scenarios: { a: baselineScenario() },
  ...overrides,
});

const measuredScenario = (
  patch: {
    output?: Record<string, unknown>;
    work?: Record<string, unknown>;
    relative?: number;
    relativeRuns?: number[];
  } = {},
) => ({
  label: 'scenario',
  solvers: [],
  output: { pathCount: 2, pointCount: 10, hash: 'aaaa', ...patch.output },
  work: { sampleCount: 1000, cellCount: 0, ...patch.work },
  timing: {
    relative: patch.relative ?? 1,
    relativeRuns: patch.relativeRuns ?? [1, 1, 1],
    medianMs: 1,
  },
});

const measured = (
  scenarios: Record<string, unknown> = { a: measuredScenario() },
  overrides: Record<string, unknown> = {},
) => ({
  environment: CI,
  runs: 3,
  calibration: { label: 'cal', medianMs: 1 },
  unstable: [] as string[],
  scenarios,
  ...overrides,
});

describe('plane bench gate: compare', () => {
  it('passes when everything matches the baseline', () => {
    const result = compare(measured(), baseline());
    expect(result.failures).toEqual([]);
    expect(result.notices).toEqual([]);
    expect(result.sameRuntime).toBe(true);
  });

  it('fails when an output field changes', () => {
    for (const key of ['pathCount', 'pointCount', 'hash']) {
      const patch = { output: { [key]: key === 'hash' ? 'bbbb' : 99 } };
      const { failures } = compare(
        measured({ a: measuredScenario(patch) }),
        baseline(),
      );
      expect(failures).toHaveLength(1);
      expect(failures[0]).toContain(`output ${key} changed`);
    }
  });

  it('allows no extra work on the baseline runtime', () => {
    const same = compare(
      measured({ a: measuredScenario({ work: { sampleCount: 1000 } }) }),
      baseline(),
    );
    expect(same.failures).toEqual([]);

    const more = compare(
      measured({ a: measuredScenario({ work: { sampleCount: 1001 } }) }),
      baseline(),
    );
    expect(more.failures).toHaveLength(1);
    expect(more.failures[0]).toContain('work.sampleCount rose from 1000');
  });

  it('allows a few percent more work on another runtime, but no more', () => {
    const limit = Math.floor(1000 * (1 + WORK_TOLERANCE_OTHER_RUNTIME));
    const at = compare(
      measured(
        { a: measuredScenario({ work: { sampleCount: limit } }) },
        { environment: NODE_24 },
      ),
      baseline(),
    );
    expect(at.sameRuntime).toBe(false);
    expect(at.failures).toEqual([]);

    const over = compare(
      measured(
        { a: measuredScenario({ work: { sampleCount: limit + 1 } }) },
        { environment: NODE_24 },
      ),
      baseline(),
    );
    expect(over.failures).toHaveLength(1);
  });

  it('ignores counters that are zero in both runs and fails when one is missing', () => {
    const ok = compare(measured(), baseline());
    expect(ok.table).not.toContain('work.cellCount');

    const missing = compare(
      measured({ a: measuredScenario({ work: { sampleCount: undefined } }) }),
      baseline(),
    );
    expect(missing.failures).toHaveLength(1);
  });

  it('fails timing above baseline x the fail ratio on the baseline runtime', () => {
    const at = compare(
      measured({ a: measuredScenario({ relative: TIMING_FAIL_RATIO }) }),
      baseline(),
    );
    expect(at.failures).toEqual([]);

    const over = compare(
      measured({
        a: measuredScenario({ relative: TIMING_FAIL_RATIO + 0.01 }),
      }),
      baseline(),
    );
    expect(over.failures).toHaveLength(1);
    expect(over.failures[0]).toContain('timing ratio rose');
  });

  it('reports timing only on another runtime or without a timing baseline', () => {
    const otherRuntime = compare(
      measured(
        { a: measuredScenario({ relative: 10 }) },
        { environment: NODE_24 },
      ),
      baseline(),
    );
    expect(otherRuntime.failures).toEqual([]);
    expect(otherRuntime.table).toContain('report only');

    const noTiming = baselineScenario() as Record<string, unknown>;
    delete noTiming.timing;
    const unrecorded = compare(
      measured({ a: measuredScenario({ relative: 10 }) }),
      baseline({ scenarios: { a: noTiming } }),
    );
    expect(unrecorded.failures).toEqual([]);
    expect(unrecorded.table).toContain('report only');
  });

  it('notices results that are better than the baseline', () => {
    const { failures, notices } = compare(
      measured({
        a: measuredScenario({ relative: 0.5, work: { sampleCount: 900 } }),
      }),
      baseline(),
    );
    expect(failures).toEqual([]);
    expect(notices).toHaveLength(2);
  });

  it('fails when a baseline scenario was not measured', () => {
    const { failures } = compare(measured({}), baseline());
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain('was not measured');
  });

  it('fails when a measured scenario has no baseline entry', () => {
    const { failures, table } = compare(
      measured({ a: measuredScenario(), b: measuredScenario() }),
      baseline(),
    );
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain('b: scenario has no baseline entry');
    expect(table).toContain('FAIL (no baseline)');
  });

  it('fails scenarios that differ between bench runs', () => {
    const { failures } = compare(
      measured({ a: measuredScenario() }, { unstable: ['a'] }),
      baseline(),
    );
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain('not deterministic');
  });
});

describe('plane bench gate: toBaseline', () => {
  const run = (relative: number, relativeRuns = [relative, relative]) =>
    measured({ a: measuredScenario({ relative, relativeRuns }) });

  it('records output, work and timing from the measurement', () => {
    const { baseline: next, kept, noisy } = toBaseline(run(0.8), null);
    expect(next.recordedWith).toEqual(CI);
    expect(next.scenarios.a).toEqual({
      label: 'scenario',
      output: { pathCount: 2, pointCount: 10, hash: 'aaaa' },
      work: { sampleCount: 1000, cellCount: 0 },
      timing: { relative: 0.8 },
    });
    expect(kept).toEqual([]);
    expect(noisy).toEqual([]);
  });

  it('keeps the faster timing unless --accept-slower is passed', () => {
    const slower = run(1.4);
    const kept = toBaseline(slower, baseline());
    expect(kept.baseline.scenarios.a.timing.relative).toBe(1);
    expect(kept.kept).toEqual(['a']);

    const accepted = toBaseline(slower, baseline(), { acceptSlower: true });
    expect(accepted.baseline.scenarios.a.timing.relative).toBe(1.4);
    expect(accepted.kept).toEqual([]);
  });

  it('tightens to a faster timing', () => {
    const { baseline: next, kept } = toBaseline(run(0.6), baseline());
    expect(next.scenarios.a.timing.relative).toBe(0.6);
    expect(kept).toEqual([]);
  });

  it('keeps the committed number when the change is within noise', () => {
    const { baseline: next } = toBaseline(run(0.97), baseline());
    expect(next.scenarios.a.timing.relative).toBe(1);
  });

  it('does not ratchet against a baseline from another runtime', () => {
    const previous = baseline({ recordedWith: NODE_24 });
    const { baseline: next, kept } = toBaseline(run(1.4), previous);
    expect(next.scenarios.a.timing.relative).toBe(1.4);
    expect(kept).toEqual([]);
  });

  it('flags timing that varies too much between runs', () => {
    const spread = TIMING_RECORD_MAX_SPREAD + 0.1;
    const { noisy } = toBaseline(run(1, [1, spread]), null);
    expect(noisy).toEqual(['a']);
  });

  it('records no timing with --no-timing and skips the spread check', () => {
    const { baseline: next, noisy } = toBaseline(run(1, [1, 5]), baseline(), {
      noTiming: true,
    });
    expect(next.scenarios.a).not.toHaveProperty('timing');
    expect(noisy).toEqual([]);
  });

  it('writes the new work and output even when timing is kept', () => {
    const changed = measured({
      a: measuredScenario({
        output: { hash: 'cccc' },
        work: { sampleCount: 1200 },
        relative: 1.4,
      }),
    });
    const { baseline: next } = toBaseline(changed, baseline());
    expect(next.scenarios.a.output.hash).toBe('cccc');
    expect(next.scenarios.a.work.sampleCount).toBe(1200);
    expect(next.scenarios.a.timing.relative).toBe(1);
  });
});

describe('plane bench gate: runtimeKey', () => {
  it('keys on node major, platform and arch', () => {
    expect(runtimeKey(CI)).toBe('node 22 linux/x64');
    expect(runtimeKey({ ...CI, node: 'v22.1.0' })).toBe(runtimeKey(CI));
    expect(runtimeKey(NODE_24)).not.toBe(runtimeKey(CI));
    expect(runtimeKey(undefined)).toBe('unknown');
  });
});
