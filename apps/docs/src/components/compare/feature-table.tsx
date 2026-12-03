import { PrefetchLink } from '@/components/prefetch-link';
import { cellLabel, SELF, type FeatureCell } from '@/data/compare';
import './compare.css';

interface TableFeature {
  id: string;
  label: string;
  cells: Record<string, FeatureCell>;
}

export interface FeatureTableProps {
  /** Accessible name of the table and its scroll region. */
  caption: string;
  libraries: { id: string; name: string }[];
  features: TableFeature[];
  /** Show each cell's note and source link (the full page). */
  detailed?: boolean;
}

function SourceLink({ href, label }: { href: string; label: string }) {
  if (href.startsWith('/')) {
    return (
      <PrefetchLink
        to={href}
        className="compare-cell__source"
        aria-label={`docs: ${label}`}
      >
        docs
      </PrefetchLink>
    );
  }
  return (
    <a
      className="compare-cell__source"
      href={href}
      rel="noreferrer"
      aria-label={`source: ${label}`}
    >
      source
    </a>
  );
}

function Cell({
  cell,
  detailed,
  label,
}: {
  cell: FeatureCell;
  detailed: boolean;
  /** `<library>, <feature>`: names the source link for screen readers. */
  label: string;
}) {
  return (
    <>
      <span className="compare-cell__value" data-value={cell.value}>
        {cellLabel(cell)}
      </span>
      {detailed && cell.note ? (
        <span className="compare-cell__note">{cell.note}</span>
      ) : null}
      {detailed && cell.source ? (
        <SourceLink href={cell.source} label={label} />
      ) : null}
    </>
  );
}

/**
 * Features (rows) by library (columns). The first column stays put while
 * the table scrolls sideways inside its own region on narrow screens.
 */
export function FeatureTable({
  caption,
  libraries,
  features,
  detailed = false,
}: FeatureTableProps) {
  return (
    <div
      className="table-scroll compare-scroll"
      role="region"
      aria-label={caption}
      tabIndex={0}
    >
      <table className="compare-table" data-detailed={detailed || undefined}>
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Feature</th>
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
          {features.map((feature) => (
            <tr key={feature.id}>
              <th scope="row">{feature.label}</th>
              {libraries.map((lib) => (
                <td key={lib.id} data-self={lib.id === SELF || undefined}>
                  <Cell
                    cell={feature.cells[lib.id]!}
                    detailed={detailed}
                    label={`${lib.name}, ${feature.label}`}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
