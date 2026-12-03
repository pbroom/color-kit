import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const PACKAGE_ROOTS = ['packages', 'apps'];
const CONTROL_KIT_PACKAGE = '@color-kit/control-kit';
const CONTROL_KIT_GITHUB_SPEC_PREFIX = 'github:pbroom/control-kit';
const LOCAL_DEPENDENCY_PREFIXES = ['workspace:', 'file:', 'link:'];
const CHANGESET_DIR = '.changeset';
const DEPENDENCY_GROUPS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
];
/** Packages that must resolve to the same major version as each other. */
const SAME_MAJOR_PACKAGES = ['eslint', '@eslint/js'];

function parseMajor(version) {
  const match = /^(\d+)(?:\.|$)/.exec(version);
  return match ? Number(match[1]) : null;
}

/**
 * Major version of a plain semver range such as `^9.39.2`, `~9.1.0`, `9.x`
 * or `>=9.0.0`; `null` for anything else (tags, unions, protocols).
 * @param {string} spec
 */
function parseRangeMajor(spec) {
  const match =
    /^(?:\^|~|>=|=)?\s*v?(\d+)(?:\.[\dxX*]+){0,2}(?:-[\w.]+)?$/.exec(
      spec.trim(),
    );
  return match ? Number(match[1]) : null;
}

/**
 * `eslint` and `@eslint/js` ship in lockstep: `@eslint/js` holds the
 * recommended config for the matching `eslint` major, so mixing majors
 * silently changes which rules run.
 * @param {Array<{ path: string, pkg: Record<string, unknown> }>} manifests
 * @param {string[]} errors
 */
function checkSameMajorPackages(manifests, errors) {
  const found = [];
  for (const { path: manifestPath, pkg } of manifests) {
    for (const dependencyGroup of DEPENDENCY_GROUPS) {
      for (const name of SAME_MAJOR_PACKAGES) {
        const spec = pkg[dependencyGroup]?.[name];
        if (typeof spec !== 'string') {
          continue;
        }
        const major = parseRangeMajor(spec);
        if (major === null) {
          errors.push(
            `${manifestPath}: ${name} "${spec}" is not a plain semver range; the same-major check for ${SAME_MAJOR_PACKAGES.join(' and ')} needs one`,
          );
          continue;
        }
        found.push({ manifestPath, name, spec, major });
      }
    }
  }

  const majors = new Set(found.map(({ major }) => major));
  if (majors.size > 1) {
    errors.push(
      `${SAME_MAJOR_PACKAGES.join(' and ')} must share a major version; found ${found
        .map(
          ({ manifestPath, name, spec }) =>
            `${name} "${spec}" (${manifestPath})`,
        )
        .join(', ')}`,
    );
  }
}

async function collectPackageJsonPaths() {
  const packageJsonPaths = [];

  for (const root of PACKAGE_ROOTS) {
    let entries = [];
    try {
      entries = await readdir(root, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }

      packageJsonPaths.push(path.join(root, entry.name, 'package.json'));
    }
  }

  return packageJsonPaths;
}

/**
 * Parse the YAML frontmatter of a changeset: one `name: bump` mapping per
 * line, with the name optionally quoted and an optional trailing `# comment`.
 * Lines the guard cannot parse are returned as `unparsed` so the check rejects
 * them instead of silently skipping a release.
 * @param {string} source
 * @returns {{ releases: Array<{ name: string, bump: string }>, unparsed: string[] }}
 */
function parseChangesetReleases(source) {
  const releases = [];
  const unparsed = [];
  const match = /^---\r?\n(?:([\s\S]*?)\r?\n)?---/.exec(source);
  if (!match) {
    return { releases, unparsed };
  }

  for (const line of (match[1] ?? '').split(/\r?\n/)) {
    if (/^\s*(?:#.*)?$/.test(line)) {
      continue;
    }
    const release =
      /^\s*(?:(['"])([^'"]+)\1|([^\s'"#:][^\s'"#]*))\s*:\s*(['"]?)(\w+)\4\s*(?:#.*)?$/.exec(
        line,
      );
    if (release) {
      releases.push({ name: release[2] ?? release[3], bump: release[5] });
    } else {
      unparsed.push(line.trim());
    }
  }

  return { releases, unparsed };
}

/**
 * Changesets may only target publishable packages (private workspace packages
 * are not versioned, so their changesets would be silently dropped), and a
 * `major` bump would take a 0.x package to 1.0.0.
 */
async function checkChangesets(publishablePackages, errors) {
  let entries = [];
  try {
    entries = await readdir(CHANGESET_DIR, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (
      !entry.isFile() ||
      !entry.name.endsWith('.md') ||
      entry.name === 'README.md'
    ) {
      continue;
    }

    const changesetPath = path.join(CHANGESET_DIR, entry.name);
    const { releases, unparsed } = parseChangesetReleases(
      await readFile(changesetPath, 'utf8'),
    );
    for (const line of unparsed) {
      errors.push(
        `${changesetPath}: cannot parse release line "${line}"; write one "'package-name': bump" per line`,
      );
    }

    for (const { name, bump } of releases) {
      const version = publishablePackages.get(name);
      if (version === undefined) {
        errors.push(
          `${changesetPath}: "${name}" is not a publishable workspace package; target ${[...publishablePackages.keys()].map((pkg) => `"${pkg}"`).join(', ')} instead`,
        );
        continue;
      }

      if (bump === 'major' && (parseMajor(version) ?? 0) < 1) {
        errors.push(
          `${changesetPath}: "${name}" is pre-1.0; use a minor bump for breaking changes instead of major`,
        );
      }
    }
  }
}

async function main() {
  const errors = [];
  const publishablePackages = new Map();
  const packageJsonPaths = await collectPackageJsonPaths();
  const manifests = [
    {
      path: 'package.json',
      pkg: JSON.parse(await readFile('package.json', 'utf8')),
    },
  ];
  const controlKitPath = packageJsonPaths.find(
    (packageJsonPath) =>
      path.basename(path.dirname(packageJsonPath)) === 'control-kit',
  );

  if (controlKitPath) {
    errors.push(
      `${path.dirname(controlKitPath)}: control-kit lives in github.com/pbroom/control-kit and must be consumed as an external package`,
    );
  }

  for (const packageJsonPath of packageJsonPaths) {
    let raw;
    try {
      raw = await readFile(packageJsonPath, 'utf8');
    } catch {
      continue;
    }

    const pkg = JSON.parse(raw);
    manifests.push({ path: packageJsonPath, pkg });
    for (const dependencyGroup of DEPENDENCY_GROUPS) {
      const spec = pkg[dependencyGroup]?.[CONTROL_KIT_PACKAGE];
      if (
        typeof spec === 'string' &&
        LOCAL_DEPENDENCY_PREFIXES.some((prefix) => spec.startsWith(prefix))
      ) {
        errors.push(
          `${packageJsonPath}: ${CONTROL_KIT_PACKAGE} must use the standalone repo/package, not ${spec}`,
        );
      }

      if (
        typeof spec === 'string' &&
        spec.startsWith(CONTROL_KIT_GITHUB_SPEC_PREFIX) &&
        !spec.includes('#')
      ) {
        errors.push(
          `${packageJsonPath}: ${CONTROL_KIT_PACKAGE} GitHub dependency must pin a tag or commit, not ${spec}`,
        );
      }
    }

    if (pkg.private === true) {
      continue;
    }

    if (typeof pkg.name === 'string') {
      publishablePackages.set(pkg.name, pkg.version);
    }

    if (typeof pkg.version !== 'string') {
      errors.push(`${packageJsonPath}: missing string version`);
      continue;
    }

    const major = parseMajor(pkg.version);
    if (major === null) {
      errors.push(
        `${packageJsonPath}: invalid semver version "${pkg.version}"`,
      );
      continue;
    }

    if (major >= 1) {
      errors.push(
        `${packageJsonPath}: ${pkg.name ?? 'package'} is ${pkg.version}; pre-production policy requires < 1.0.0`,
      );
    }
  }

  await checkChangesets(publishablePackages, errors);
  checkSameMajorPackages(manifests, errors);

  if (errors.length > 0) {
    console.error('Pre-production version guard failed:');
    for (const error of errors) {
      console.error(`- ${error}`);
    }
    process.exit(1);
  }

  console.log(
    'Pre-production version guard passed: all publishable workspace packages are < 1.0.0, changesets only target them with non-major bumps, and eslint and @eslint/js share a major.',
  );
}

await main();
