import type { CSSProperties } from 'react';
import { CodeBlock } from '@/components/ui/code-block';
import { FeatureTable } from '@/components/compare/feature-table';
import compareJson from '@/data/compare.json';
import {
  formatBytes,
  formatDate,
  formatOps,
  selfFirst,
  SELF,
  type CheckResult,
  type CompareData,
  type SpeedResult,
} from '@/data/compare';
import type { RouteModuleProps } from '@/site/routes';
import './compare-page.css';

const data = compareJson as unknown as CompareData;

const RERUN = 'pnpm compare';

function SectionHeading({ id, children }: { id: string; children: string }) {
  return (
    <h2 id={id}>
      <a className="heading-anchor" href={`#${id}`}>
        {children}
      </a>
    </h2>
  );
}

/** Sorted (largest first) speed-ups of other libraries over color-kit. */
function fasterThanSelf(benchId: string, names: Map<string, string>) {
  const row = data.speed[benchId]!;
  const self = row[SELF];
  if (!self || self.status !== 'measured') return [];
  return Object.entries(row)
    .flatMap(([id, result]) =>
      id !== SELF &&
      result.status === 'measured' &&
      result.opsPerSec > self.opsPerSec
        ? [
            {
              id,
              name: names.get(id)!,
              ratio: result.opsPerSec / self.opsPerSec,
            },
          ]
        : [],
    )
    .sort((a, b) => b.ratio - a.ratio);
}

/** A bar under a number, as a share of the row's largest value. */
function Bar({
  value,
  max,
  best,
}: {
  value: number;
  max: number;
  best: boolean;
}) {
  return (
    <span
      className="compare-bar"
      aria-hidden="true"
      data-best={best || undefined}
      style={{ '--bar': `${(value / max) * 100}%` } as CSSProperties}
    />
  );
}

function SpeedCell({
  result,
  best,
  max,
}: {
  result: SpeedResult;
  best: boolean;
  max: number;
}) {
  if (result.status !== 'measured') {
    return (
      <span className="compare-muted" title={result.reason}>
        n/a
      </span>
    );
  }
  return (
    <>
      <span className="compare-num" data-best={best || undefined}>
        {formatOps(result.opsPerSec)}
      </span>
      <span className="compare-rme">±{result.rme.toFixed(1)}%</span>
      {best ? <span className="visually-hidden"> (fastest)</span> : null}
      <Bar value={result.opsPerSec} max={max} best={best} />
    </>
  );
}

const CHECK_LABELS: Record<CheckResult['status'], string> = {
  reference: 'reference',
  agrees: 'agrees',
  differs: 'differs',
  'n/a': 'n/a',
};

function CheckCell({ result }: { result: CheckResult }) {
  return (
    <>
      <span className="compare-check" data-status={result.status}>
        {CHECK_LABELS[result.status]}
      </span>
      {result.maxDeviation !== undefined && result.status !== 'n/a' ? (
        <span className="compare-rme">max {result.maxDeviation}</span>
      ) : null}
      {result.unsupported && result.unsupported.length > 0 ? (
        <span className="compare-rme">
          {result.unsupported.length} input
          {result.unsupported.length === 1 ? '' : 's'} not supported
        </span>
      ) : null}
    </>
  );
}

/**
 * `/compare`: the full output of `scripts/compare/measure.mjs`. Every number
 * comes from `compare.json`; nothing is computed here except which library
 * is fastest in a row and how much faster than color-kit another one is.
 */
export default function ComparePage({ route }: RouteModuleProps) {
  const libraries = selfFirst(data.libraries);
  const names = new Map(libraries.map((lib) => [lib.id, lib.name]));
  const env = data.environment;
  const reference = names.get(data.reference)!;
  const fnLabels = new Map(data.functions.map((fn) => [fn.id, fn.label]));
  const fasterRows = data.benches
    .map((bench) => ({ bench, faster: fasterThanSelf(bench.id, names) }))
    .filter((row) => row.faster.length > 0);
  const smaller = data.groups.flatMap((group) => {
    const self = data.sizes[SELF]![group.id]!;
    const wins = libraries.filter((lib) => {
      const size = data.sizes[lib.id]![group.id]!;
      return lib.id !== SELF && size.complete && size.gzip < self.gzip;
    });
    return wins.length > 0 ? [{ group, wins }] : [];
  });
  const checkedRows = data.features
    .filter((feature) => feature.task)
    .map((feature) => feature.label)
    .join('; ');
  const featureNote = (task: string, lib: string) =>
    data.features.find((feature) => feature.task === task)?.cells[lib]?.note;
  const differences = data.functions.flatMap((fn) =>
    libraries.flatMap((lib) => {
      const result = data.checks[fn.id]?.[lib.id];
      return result?.differences
        ? [{ fn, lib, differences: result.differences }]
        : [];
    }),
  );

  return (
    <>
      <header className="doc-header">
        <p className="doc-eyebrow">Compare</p>
        <h1 className="doc-title">{route.title}</h1>
        <p className="doc-lede">{route.description}</p>
        <p className="entry-facts">
          <span>measured {formatDate(data.generatedAt)}</span>
          <span>Node {env.node}</span>
          <span>
            {env.cpu}, {env.cores} cores
          </span>
          <span>{env.platform}</span>
        </p>
      </header>
      <div className="prose compare-page">
        {data.quick ? (
          <p className="compare-warning">
            These numbers come from a quick run (short timings, one round) and
            are not representative.
          </p>
        ) : null}
        <p>
          The libraries below were installed at pinned versions and measured by
          one script, <code>scripts/compare/measure.mjs</code>. It bundles the
          same small tasks with each library, checks that every library returns
          the same answer as {reference} before timing it, and writes the
          results to the JSON file this page reads. Rows where another library
          does better are shown as measured.
        </p>

        <SectionHeading id="libraries">Libraries</SectionHeading>
        <div
          className="table-scroll breakout"
          role="region"
          aria-label="Libraries measured"
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                <th scope="col">Library</th>
                <th scope="col">Version</th>
                <th scope="col">License</th>
                <th scope="col">Entry measured</th>
              </tr>
            </thead>
            <tbody>
              {libraries.map((lib) => (
                <tr key={lib.id}>
                  <th scope="row">{lib.name}</th>
                  <td className="compare-num">
                    {lib.packages.map((p) => p.version).join(' / ')}
                  </td>
                  <td>
                    {[...new Set(lib.packages.map((p) => p.license))].join(
                      ', ',
                    )}
                  </td>
                  <td>{lib.entry.replace(/`/g, '')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <SectionHeading id="features">Features</SectionHeading>
        <p>
          Yes, partial or no, with a note and a link to the library&rsquo;s own
          docs or source at the measured version. The script checks the rows
          tied to a measured task ({checkedRows}): a library that has the API
          cannot be listed as no, and one without it cannot be listed as yes.
          The parsing, tree-shaking, dependency and license rows are filled in
          from the run.
        </p>
        <div className="breakout">
          <FeatureTable
            caption="Features by library"
            libraries={libraries}
            features={data.features}
            detailed
          />
        </div>

        <SectionHeading id="bundle-size">Bundle size</SectionHeading>
        <p>{data.methodology.bundles}</p>
        {data.groups.map((group) => (
          <div key={group.id} className="breakout compare-group">
            <h3 id={`size-${group.id}`}>{group.label}</h3>
            {group.tasks.length > 0 ? (
              <p className="compare-tasks">
                {group.tasks.map((id) => fnLabels.get(id)).join(' · ')}
              </p>
            ) : null}
            <div
              className="table-scroll"
              role="region"
              aria-labelledby={`size-${group.id}`}
              tabIndex={0}
            >
              <table className="compare-numbers compare-sizes">
                <thead>
                  <tr>
                    <th scope="col">Library</th>
                    <th scope="col">Minified</th>
                    <th scope="col">gzip</th>
                    <th scope="col">Brotli</th>
                    <th scope="col">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {libraries.map((lib) => {
                    const size = data.sizes[lib.id]![group.id]!;
                    const shown = size.complete || group.id === 'all';
                    const gzips = libraries.flatMap((other) => {
                      const s = data.sizes[other.id]![group.id]!;
                      return s.complete || group.id === 'all' ? [s.gzip] : [];
                    });
                    const smallest = size.gzip === Math.min(...gzips);
                    return (
                      <tr key={lib.id} data-self={lib.id === SELF || undefined}>
                        <th scope="row">{lib.name}</th>
                        {shown ? (
                          <>
                            <td className="compare-num">
                              {formatBytes(size.minified)}
                            </td>
                            <td>
                              <span
                                className="compare-num"
                                data-best={smallest || undefined}
                              >
                                {formatBytes(size.gzip)}
                              </span>
                              {smallest ? (
                                <span className="visually-hidden">
                                  {' '}
                                  (smallest)
                                </span>
                              ) : null}
                              <Bar
                                value={size.gzip}
                                max={Math.max(...gzips)}
                                best={smallest}
                              />
                            </td>
                            <td className="compare-num">
                              {formatBytes(size.brotli)}
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="compare-muted">n/a</td>
                            <td className="compare-muted">n/a</td>
                            <td className="compare-muted">n/a</td>
                          </>
                        )}
                        <td className="compare-muted">
                          {size.missing.length > 0
                            ? `${shown ? `${size.covered.length} of ${group.tasks.length} tasks. ` : ''}Missing: ${size.missing
                                .map((id) => fnLabels.get(id))
                                .join(' · ')}`
                            : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
        {smaller.length > 0 ? (
          <>
            <h3 id="size-smaller">Where another library is smaller</h3>
            <ul>
              {smaller.map(({ group, wins }) => (
                <li key={group.id}>
                  {group.label}:{' '}
                  {wins
                    .map(
                      (lib) =>
                        `${lib.name} (${formatBytes(data.sizes[lib.id]![group.id]!.gzip)} vs ${formatBytes(data.sizes[SELF]![group.id]!.gzip)} gzip)`,
                    )
                    .join(', ')}
                </li>
              ))}
            </ul>
          </>
        ) : null}

        <SectionHeading id="speed">Speed</SectionHeading>
        <p>{data.methodology.speed}</p>
        <p>
          Operations per second, median of rounds, with the relative margin of
          error. Each bar is a share of the fastest result in its row, which is
          in green.
        </p>
        <div
          className="table-scroll breakout"
          role="region"
          aria-label="Operations per second by task and library"
          tabIndex={0}
        >
          <table className="compare-numbers compare-speed">
            <thead>
              <tr>
                <th scope="col">Task</th>
                {libraries.map((lib) => (
                  <th
                    key={lib.id}
                    scope="col"
                    data-self={lib.id === SELF || undefined}
                  >
                    {lib.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.benches.map((bench) => {
                const row = data.speed[bench.id]!;
                const best = Math.max(
                  ...Object.values(row).map((r) =>
                    r.status === 'measured' ? r.opsPerSec : 0,
                  ),
                );
                return (
                  <tr key={bench.id}>
                    <th scope="row">
                      <code>{bench.label}</code>
                    </th>
                    {libraries.map((lib) => {
                      const result = row[lib.id]!;
                      return (
                        <td
                          key={lib.id}
                          data-self={lib.id === SELF || undefined}
                        >
                          <SpeedCell
                            result={result}
                            best={
                              result.status === 'measured' &&
                              result.opsPerSec === best
                            }
                            max={best}
                          />
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {fasterRows.length > 0 ? (
          <>
            <h3 id="speed-faster">Where another library is faster</h3>
            <ul>
              {fasterRows.map(({ bench, faster }) => (
                <li key={bench.id}>
                  <code>{bench.label}</code>:{' '}
                  {faster
                    .map(
                      (lib) => `${lib.name} ${lib.ratio.toFixed(1)}× color-kit`,
                    )
                    .join(', ')}
                </li>
              ))}
            </ul>
          </>
        ) : null}

        <SectionHeading id="output-checks">Output checks</SectionHeading>
        <p>{data.methodology.checks}</p>
        <div
          className="table-scroll breakout"
          role="region"
          aria-label="Output checks by task and library"
          tabIndex={0}
        >
          <table className="compare-numbers">
            <thead>
              <tr>
                <th scope="col">Task</th>
                <th scope="col">Compared as</th>
                {libraries.map((lib) => (
                  <th
                    key={lib.id}
                    scope="col"
                    data-self={lib.id === SELF || undefined}
                  >
                    {lib.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.functions.map((fn) => (
                <tr key={fn.id}>
                  <th scope="row">{fn.label}</th>
                  <td className="compare-muted">
                    {fn.unit}, tolerance {fn.tolerance}
                  </td>
                  {libraries.map((lib) => (
                    <td key={lib.id} data-self={lib.id === SELF || undefined}>
                      <CheckCell result={data.checks[fn.id]![lib.id]!} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {differences.length > 0 ? (
          <>
            <h3 id="differences">Differences</h3>
            <ul className="compare-differences">
              {differences.map(({ fn, lib, differences: rows }) => (
                <li key={`${fn.id}-${lib.id}`}>
                  <strong>
                    {lib.name}, {fn.label.toLowerCase()}
                  </strong>
                  {featureNote(fn.id, lib.id) ? (
                    <> {featureNote(fn.id, lib.id)}</>
                  ) : null}
                  <ul>
                    {rows.map((row) => (
                      <li key={row.input}>
                        <code>{row.input}</code>: {String(row.got)} vs{' '}
                        {reference} {String(row.reference)} ({fn.unit}{' '}
                        {row.deviation})
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </>
        ) : null}

        <SectionHeading id="css-parsing">CSS parsing</SectionHeading>
        <p>{data.methodology.parsing}</p>
        <div
          className="table-scroll breakout"
          role="region"
          aria-label="CSS color syntaxes parsed by library"
          tabIndex={0}
        >
          <table className="compare-numbers">
            <thead>
              <tr>
                <th scope="col">Syntax</th>
                {libraries.map((lib) => (
                  <th
                    key={lib.id}
                    scope="col"
                    data-self={lib.id === SELF || undefined}
                  >
                    {lib.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.parsing.syntaxes.map((syntax) => (
                <tr key={syntax.label}>
                  <th scope="row">
                    {syntax.label}
                    <code className="compare-css">{syntax.css}</code>
                  </th>
                  {libraries.map((lib) => {
                    const result = data.parsing.results[lib.id]![syntax.label]!;
                    return (
                      <td key={lib.id} data-self={lib.id === SELF || undefined}>
                        <span className="compare-check" data-status={result}>
                          {result}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <SectionHeading id="method">Method and caveats</SectionHeading>
        <p>{data.methodology.caveats}</p>
        <ul>
          <li>
            Node {env.node}, {env.platform}, {env.cpu} ({env.cores} cores,{' '}
            {env.memoryGb} GB)
          </li>
          <li>
            esbuild {env.esbuild}, tinybench {env.tinybench}
          </li>
          <li>Measured {data.generatedAt}</li>
        </ul>
        <p>
          To rerun, from the repository root. This builds color-kit, installs
          the pinned libraries in <code>scripts/compare</code> (outside the
          workspace, with its own lockfile) and rewrites{' '}
          <code>apps/docs/src/data/compare.json</code> and{' '}
          <code>compare-summary.json</code>:
        </p>
        <CodeBlock code={RERUN} lang="bash" />
      </div>
    </>
  );
}
