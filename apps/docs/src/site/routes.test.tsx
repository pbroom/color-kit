import { PassThrough } from 'node:stream';
import { prerenderToNodeStream } from 'react-dom/static';
import { beforeAll, describe, expect, it } from 'vitest';
import { renderApp } from '../entry-server';
import {
  apiSymbols,
  legacySymbolRedirect,
  matchRoute,
  navigation,
  notFoundRoute,
  routes,
} from './routes';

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

describe('route registry', () => {
  it('has every fixed section and unique canonical paths', () => {
    const paths = routes.map((route) => route.path);
    expect(new Set(paths).size).toBe(paths.length);
    // Paths that differ only by case prerender into the same folder on
    // case-insensitive file systems, so one page silently replaces the other.
    // Retired symbol paths count: each gets a redirect stub folder. The one
    // exception is an export named like its own group (the `Gamut` type in
    // the `gamut` group): its retired path folds onto the page that documents
    // it, and the prerender writes no stub there.
    const folded = [
      ...paths,
      ...apiSymbols
        .filter(
          (symbol) =>
            symbol.legacyPath.toLowerCase() !==
            symbol.href.split('#')[0].toLowerCase(),
        )
        .map((symbol) => decodeURIComponent(symbol.legacyPath)),
    ].map((path) => path.toLowerCase());
    expect(
      folded.filter((path, index) => folded.indexOf(path) !== index),
    ).toEqual([]);
    for (const path of ['/', '/start', '/api', '/api/map', '/compare']) {
      expect(paths).toContain(path);
    }
    for (const path of paths) {
      expect(path === '/' || !path.endsWith('/')).toBe(true);
    }
  });

  it('discovers MDX content from frontmatter', () => {
    const concepts = routes.filter((route) => route.kind === 'concept');
    const guides = routes.filter((route) => route.kind === 'guide');
    expect(concepts.length).toBeGreaterThan(0);
    expect(guides.length).toBeGreaterThan(0);
    for (const route of [...concepts, ...guides]) {
      expect(route.title).not.toBe('');
      expect(route.description).not.toBe('');
    }
  });

  it('lists API entry points in package order', () => {
    const entries = routes
      .filter((route) => route.kind === 'api-entry')
      .map((route) => route.entry);
    expect(entries.slice(0, 7)).toEqual([
      'core',
      'plane',
      'interop',
      'compute',
      'hct',
      'driver',
      'react',
    ]);
  });

  it('orders the sidebar Start, Concepts, Guides, API, Map, Compare', () => {
    expect(navigation.map((group) => group.id)).toEqual([
      'start',
      'concepts',
      'guides',
      'api',
      'map',
      'compare',
    ]);
  });

  it('matches trailing slashes and unknown paths', () => {
    expect(matchRoute('/start/').path).toBe('/start');
    expect(matchRoute('/start/index.html').path).toBe('/start');
    expect(matchRoute('/nope')).toBe(notFoundRoute);
  });

  it('links sidebar symbols to their rows', () => {
    const api = navigation.find((group) => group.id === 'api')!;
    const symbols = api.items.flatMap((item) => item.children ?? []);
    expect(symbols.length).toBe(apiSymbols.length);
    for (const item of symbols) {
      const [page = '', hash] = item.path.split('#');
      expect(hash, item.path).toBeTruthy();
      expect(matchRoute(page).kind, item.path).toBe('api-domain');
    }
  });

  it('sends retired symbol pages to their rows', () => {
    expect(legacySymbolRedirect('/api/core/toRgb')).toBe(
      '/api/core/conversion#toRgb',
    );
    expect(legacySymbolRedirect('/api/core/toRgb/')).toBe(
      '/api/core/conversion#toRgb',
    );
    expect(legacySymbolRedirect('/api/core/toRgb', '#param-color')).toBe(
      '/api/core/conversion#toRgb-param-color',
    );
    expect(legacySymbolRedirect('/api/core/conversion')).toBeNull();
    expect(legacySymbolRedirect('/start')).toBeNull();
  });
});

/**
 * The first render of a route kind pulls in its module graph (MDX compile,
 * content frame, API data) through Vite's transform pipeline. That cold
 * start takes seconds locally and more on CI runners, so warm every route
 * module once up front and give the suite a budget sized for a cold runner.
 */
const COLD_START_TIMEOUT_MS = 30_000;

describe('prerender smoke', { timeout: COLD_START_TIMEOUT_MS }, () => {
  beforeAll(async () => {
    await Promise.all([...routes, notFoundRoute].map((route) => route.load()));
  }, COLD_START_TIMEOUT_MS);

  it.each([...routes, notFoundRoute].map((route) => [route.path, route]))(
    '%s renders one <h1> with its landmarks',
    async (path) => {
      const html = await render(path);
      expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
      // Content is inline, never an outlined Suspense segment.
      expect(html).not.toContain('<template id="B:');
      expect(html).toContain('<main id="main"');
      expect(html).toContain('class="skip-link"');
      expect(html).toContain('<header class="site-header"');
      expect(html).toContain('<footer class="site-footer"');
    },
  );

  it.each(
    routes
      .filter((route) => route.kind === 'api-domain')
      .map((route) => [route.path, route]),
  )(
    '%s renders a closed row per export with unique, resolvable ids',
    async (path, route) => {
      const html = await render(path);
      const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(
        (match) => match[1]!,
      );
      const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
      expect(duplicates).toEqual([]);
      const idSet = new Set(ids);
      const rows = apiSymbols.filter(
        (symbol) =>
          symbol.entry === route.entry && symbol.domain === route.domain,
      );
      expect(rows.length).toBeGreaterThan(0);
      for (const symbol of rows) {
        // Closed by default, panel content in the markup.
        expect(html).toContain(
          `<details id="${symbol.name}" data-outline="${symbol.name}"`,
        );
      }
      expect(html).not.toMatch(/<details[^>]*\sopen/);
      const fragments = [...html.matchAll(/href="#([^"]+)"/g)].map((match) =>
        decodeURIComponent(match[1]!),
      );
      expect(
        fragments.filter((id) => !idSet.has(id)),
        'in-page links without a target',
      ).toEqual([]);
    },
  );
});
