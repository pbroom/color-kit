import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

/**
 * Vitest `resolve.alias` entries that point a workspace package's public
 * entry points at its TypeScript source instead of its built `dist/`, so a
 * downstream package's tests never depend on (or run against a stale) build.
 *
 * Each `exports` subpath maps `./dist/<path>.js` to `./src/<path>.ts`; the
 * source file must exist, so a new subpath can't silently fall back to dist.
 * Only test runs use this: builds, typecheck and the facade's export tests
 * still go through the built packages.
 *
 * @param {...string} packageDirs Repo-relative package directories.
 * @returns {Array<{ find: RegExp, replacement: string }>}
 */
export function sourceAliases(...packageDirs) {
  const aliases = [];

  for (const packageDir of packageDirs) {
    const root = path.join(REPO_ROOT, packageDir);
    const pkg = JSON.parse(
      readFileSync(path.join(root, 'package.json'), 'utf8'),
    );

    for (const [subpath, target] of Object.entries(pkg.exports ?? {})) {
      if (subpath === './package.json') {
        continue;
      }

      const distFile = target?.import?.default;
      const match =
        typeof distFile === 'string'
          ? /^\.\/dist\/(.+)\.js$/.exec(distFile)
          : null;
      if (!match) {
        throw new Error(
          `${packageDir}/package.json: cannot map export "${subpath}" (${JSON.stringify(distFile)}) to a source file`,
        );
      }

      const sourceFile = path.join(root, 'src', `${match[1]}.ts`);
      if (!existsSync(sourceFile)) {
        throw new Error(
          `${packageDir}/package.json: export "${subpath}" has no source file at ${path.relative(REPO_ROOT, sourceFile)}`,
        );
      }

      const specifier = `${pkg.name}${subpath.slice(1)}`;
      aliases.push({
        find: new RegExp(
          `^${specifier.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`,
        ),
        replacement: sourceFile,
      });
    }
  }

  return aliases;
}
