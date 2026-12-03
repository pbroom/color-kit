/**
 * Types and formatting for the library comparison. The data comes from
 * `scripts/compare/measure.mjs`, which writes `compare.json` (the full run,
 * read by `/compare`) and `compare-summary.json` (the few numbers the home
 * page shows). Nothing here computes a measurement; it only formats them.
 */

export type FeatureValue = 'yes' | 'partial' | 'no' | 'text';

export interface FeatureCell {
  value: FeatureValue;
  /** Shown instead of yes / partial / no (counts, licenses, dependencies). */
  text?: string;
  note?: string;
  /** Library docs or source; color-kit cells link to this site. */
  source?: string;
}

export interface Feature {
  id: string;
  label: string;
  home?: boolean;
  /** The measured task this row is checked against. */
  task?: string;
  cells: Record<string, FeatureCell>;
}

export interface LibraryPackage {
  name: string;
  version: string;
  license: string;
  dependencies: string[];
}

export interface LibraryInfo {
  id: string;
  name: string;
  /** Which entry point the measurements import, in prose. */
  entry: string;
  packages: LibraryPackage[];
}

export interface SizeResult {
  minified: number;
  gzip: number;
  brotli: number;
  covered: string[];
  missing: string[];
  complete: boolean;
}

export type SpeedResult =
  | {
      status: 'measured';
      opsPerSec: number;
      nsPerOp: number;
      /** Relative margin of error of the median round, in percent. */
      rme: number;
      rounds: number[];
    }
  | { status: 'n/a'; reason?: string };

export interface CheckDifference {
  input: string;
  got: string | number;
  reference: string | number;
  deviation: number;
}

export interface CheckResult {
  status: 'reference' | 'agrees' | 'differs' | 'n/a';
  maxDeviation?: number;
  checked?: number;
  unsupported?: string[];
  differences?: CheckDifference[];
}

export type ParseResult = 'yes' | 'no' | 'differs';

export interface CompareData {
  generatedAt: string;
  quick?: boolean;
  environment: {
    node: string;
    platform: string;
    cpu: string;
    cores: number;
    memoryGb: number;
    esbuild: string;
    tinybench: string;
  };
  reference: string;
  libraries: LibraryInfo[];
  methodology: Record<
    'bundles' | 'speed' | 'checks' | 'parsing' | 'caveats',
    string
  >;
  functions: { id: string; label: string; unit: string; tolerance: number }[];
  groups: { id: string; label: string; tasks: string[] }[];
  sizes: Record<string, Record<string, SizeResult>>;
  benches: { id: string; fn: string; label: string }[];
  speed: Record<string, Record<string, SpeedResult>>;
  checks: Record<string, Record<string, CheckResult>>;
  parsing: {
    syntaxes: { label: string; css: string }[];
    results: Record<string, Record<string, ParseResult>>;
  };
  features: Feature[];
}

export interface CompareSummary {
  generatedAt: string;
  environment: { node: string; cpu: string };
  libraries: { id: string; name: string; version: string }[];
  features: Pick<Feature, 'id' | 'label' | 'cells'>[];
  size: { group: string; label: string; gzip: Record<string, number | null> };
  speed: {
    id: string;
    label: string;
    opsPerSec: Record<string, number | null>;
  }[];
}

/** The library this site documents; its row and column are marked. */
export const SELF = 'color-kit';

/** `1234` → `1.2 kB` (decimal kilobytes, like the docs bundle budget). */
export function formatBytes(bytes: number): string {
  return `${(bytes / 1000).toFixed(1)} kB`;
}

/** `4861234` → `4.86M`, `601234` → `601k`. Operations per second. */
export function formatOps(opsPerSec: number): string {
  if (opsPerSec >= 1e6) return `${(opsPerSec / 1e6).toFixed(2)}M`;
  if (opsPerSec >= 1e3) return `${Math.round(opsPerSec / 1e3)}k`;
  return String(Math.round(opsPerSec));
}

/** ISO timestamp → `YYYY-MM-DD` (UTC), the same on server and client. */
export function formatDate(iso: string): string {
  return iso.slice(0, 10);
}

const VALUE_LABELS: Record<Exclude<FeatureValue, 'text'>, string> = {
  yes: 'Yes',
  partial: 'Partial',
  no: 'No',
};

/** What a feature cell says: its text, or Yes / Partial / No. */
export function cellLabel(cell: FeatureCell): string {
  return cell.value === 'text' ? (cell.text ?? '') : VALUE_LABELS[cell.value];
}

/** `libraries` ordered with color-kit first, the rest as measured. */
export function selfFirst<T extends { id: string }>(libraries: T[]): T[] {
  return [
    ...libraries.filter((lib) => lib.id === SELF),
    ...libraries.filter((lib) => lib.id !== SELF),
  ];
}
