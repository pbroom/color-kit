import { PassThrough } from 'node:stream';
import { prerenderToNodeStream } from 'react-dom/static';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../../entry-server';
import compareJson from '@/data/compare.json';
import summaryJson from '@/data/compare-summary.json';
import {
  cellLabel,
  formatBytes,
  formatOps,
  type CompareData,
  type CompareSummary,
} from '@/data/compare';

const data = compareJson as unknown as CompareData;
const summary = summaryJson as CompareSummary;

async function render(url: string): Promise<string> {
  const { prelude } = await prerenderToNodeStream(renderApp(url), {
    progressiveChunkSize: Number.MAX_SAFE_INTEGER,
    onError(error) {
      throw error;
    },
  });
  const sink = new PassThrough();
  prelude.pipe(sink);
  const chunks: Buffer[] = [];
  for await (const chunk of sink) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** React escapes text; compare against the escaped form. */
function escaped(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

describe('comparison data', () => {
  it('has a cell for every library in every feature row', () => {
    const ids = data.libraries.map((lib) => lib.id);
    expect(ids).toContain('color-kit');
    for (const feature of data.features) {
      expect(Object.keys(feature.cells).sort(), feature.id).toEqual(
        [...ids].sort(),
      );
      for (const cell of Object.values(feature.cells)) {
        expect(['yes', 'partial', 'no', 'text']).toContain(cell.value);
        expect(cell.source, feature.id).toBeTruthy();
      }
    }
  });

  it('keeps the home summary in step with the full run', () => {
    expect(summary.generatedAt).toBe(data.generatedAt);
    for (const lib of summary.libraries) {
      const size = data.sizes[lib.id]![summary.size.group]!;
      expect(summary.size.gzip[lib.id]).toBe(size.complete ? size.gzip : null);
    }
    for (const stat of summary.speed) {
      for (const [lib, ops] of Object.entries(stat.opsPerSec)) {
        const result = data.speed[stat.id]![lib]!;
        expect(ops).toBe(
          result.status === 'measured' ? result.opsPerSec : null,
        );
      }
    }
    expect(summary.features.map((f) => f.id)).toEqual(
      data.features.filter((f) => f.home).map((f) => f.id),
    );
  });

  it('records versions, environment and method', () => {
    for (const lib of data.libraries) {
      for (const pkg of lib.packages) {
        expect(pkg.version).toMatch(/^\d+\.\d+\.\d+/);
      }
    }
    expect(data.environment.node).toMatch(/^v\d+/);
    expect(data.methodology.speed).not.toBe('');
  });
});

/**
 * The first render pulls the whole site's module graph through Vite's
 * transform pipeline, which can take more than the default 5 s on a cold CI
 * runner (same budget as the prerender smoke tests in site/routes.test.tsx).
 */
const COLD_START_TIMEOUT_MS = 30_000;

describe('comparison on the site', { timeout: COLD_START_TIMEOUT_MS }, () => {
  it('renders the home section from compare-summary.json', async () => {
    const html = await render('/');
    expect(html).toContain('Compared with other color libraries');
    for (const feature of summary.features) {
      expect(html).toContain(escaped(feature.label));
      for (const cell of Object.values(feature.cells)) {
        expect(html).toContain(escaped(cellLabel(cell)));
      }
    }
    for (const gzip of Object.values(summary.size.gzip)) {
      if (gzip !== null) expect(html).toContain(formatBytes(gzip));
    }
    for (const stat of summary.speed) {
      for (const ops of Object.values(stat.opsPerSec)) {
        if (ops !== null) expect(html).toContain(formatOps(ops));
      }
    }
    expect(html).toContain('href="/compare"');
  });

  it('renders every measurement on /compare', async () => {
    const html = await render('/compare');
    for (const lib of data.libraries) {
      for (const pkg of lib.packages) expect(html).toContain(pkg.version);
    }
    for (const feature of data.features) {
      expect(html).toContain(escaped(feature.label));
    }
    for (const bench of data.benches) {
      expect(html).toContain(escaped(bench.label));
      for (const result of Object.values(data.speed[bench.id]!)) {
        if (result.status === 'measured') {
          expect(html).toContain(formatOps(result.opsPerSec));
        }
      }
    }
    const allSizes = Object.values(data.sizes).map((groups) => groups.all!);
    for (const size of allSizes) {
      expect(html).toContain(formatBytes(size.gzip));
    }
    for (const syntax of data.parsing.syntaxes) {
      expect(html).toContain(escaped(syntax.css));
    }
    expect(html).toContain('pnpm compare');
  });
});
