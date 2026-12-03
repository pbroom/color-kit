import { useId, type CSSProperties } from 'react';
import { SELF } from '@/data/compare';
import './compare.css';

export interface StatBarsProps {
  title: string;
  /** Unit and direction, e.g. `gzip bytes, smaller is better`. */
  unit: string;
  better: 'lower' | 'higher';
  rows: { id: string; name: string; value: number | null }[];
  format: (value: number) => string;
  /** Shown for a library without the capability. */
  missing?: string;
}

/**
 * One measurement across libraries: a two-column table whose value cells
 * carry a bar scaled to the largest value. The best value is marked in
 * text as well as weight.
 */
export function StatBars({
  title,
  unit,
  better,
  rows,
  format,
  missing = 'n/a',
}: StatBarsProps) {
  const titleId = useId();
  const values = rows.flatMap((row) => (row.value === null ? [] : [row.value]));
  const max = Math.max(...values);
  const best = better === 'lower' ? Math.min(...values) : max;
  return (
    <div className="compare-stat">
      <h3 id={titleId} className="compare-stat__title">
        {title}
      </h3>
      <p className="compare-stat__unit">{unit}</p>
      <table className="compare-stat__table" aria-labelledby={titleId}>
        <tbody>
          {rows.map((row) => {
            const isBest = row.value !== null && row.value === best;
            return (
              <tr key={row.id} data-self={row.id === SELF || undefined}>
                <th scope="row">{row.name}</th>
                <td data-best={isBest || undefined}>
                  {row.value === null ? (
                    <span className="compare-stat__missing">{missing}</span>
                  ) : (
                    <span className="compare-stat__cell">
                      <span
                        className="compare-stat__bar"
                        aria-hidden="true"
                        style={
                          {
                            '--bar': `${(row.value / max) * 100}%`,
                          } as CSSProperties
                        }
                      />
                      <span className="compare-stat__value">
                        {format(row.value)}
                      </span>
                      {isBest ? (
                        <span className="visually-hidden"> (best)</span>
                      ) : null}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
