import { PrefetchLink } from '@/components/prefetch-link';
import { FeatureTable } from '@/components/compare/feature-table';
import { StatBars } from '@/components/compare/stat-bars';
import summaryJson from '@/data/compare-summary.json';
import {
  formatBytes,
  formatDate,
  formatOps,
  selfFirst,
  SELF,
  type CompareSummary,
} from '@/data/compare';

const summary = summaryJson as CompareSummary;

/**
 * Home: a few feature rows and three measurements against other color
 * libraries, all from `compare-summary.json` (written by
 * `scripts/compare/measure.mjs`). `/compare` has the rest.
 */
export function CompareSection() {
  const libraries = selfFirst(summary.libraries);
  const others = libraries.filter((lib) => lib.id !== SELF);
  return (
    <section className="home-compare" aria-labelledby="home-compare-title">
      <h2 id="home-compare-title" className="home-section-title">
        Compared with other color libraries
      </h2>
      <p className="home-compare__note">
        color-kit next to{' '}
        {others.map((lib, index) => (
          <span key={lib.id}>
            {index > 0 ? (index === others.length - 1 ? ' and ' : ', ') : ''}
            {lib.name}{' '}
            <span className="home-compare__version">{lib.version}</span>
          </span>
        ))}
        , measured {formatDate(summary.generatedAt)} on{' '}
        {summary.environment.cpu}, Node {summary.environment.node}.
      </p>

      <FeatureTable
        caption="Selected features by library"
        libraries={libraries}
        features={summary.features}
      />

      <div className="home-compare__stats">
        <StatBars
          title={`Bundle size: ${summary.size.label}`}
          unit="gzip, smaller is better"
          better="lower"
          format={formatBytes}
          missing="n/a: not all tasks"
          rows={libraries.map((lib) => ({
            id: lib.id,
            name: lib.name,
            value: summary.size.gzip[lib.id] ?? null,
          }))}
        />
        {summary.speed.map((stat) => (
          <StatBars
            key={stat.id}
            title={stat.label}
            unit="operations per second, higher is better"
            better="higher"
            format={formatOps}
            rows={libraries.map((lib) => ({
              id: lib.id,
              name: lib.name,
              value: stat.opsPerSec[lib.id] ?? null,
            }))}
          />
        ))}
      </div>

      <PrefetchLink to="/compare" className="home-compare__more">
        Every feature, measurement and source, and how to rerun them
        <span aria-hidden="true"> →</span>
      </PrefetchLink>
    </section>
  );
}
