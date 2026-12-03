// Fails unless the pull request title is a Conventional Commit header.
// Squash merges use the PR title as the commit subject on main, so the title
// is what lands in history. CI passes the title through the PR_TITLE env var
// (never interpolated into a shell); locally, pass it as the first argument:
//   node scripts/check-pr-title.mjs "feat(core): add a thing"

const TYPES = [
  'feat',
  'fix',
  'refactor',
  'chore',
  'docs',
  'test',
  'perf',
  'ci',
  'build',
  'style',
  'revert',
];

// type, optional (scope) such as (core) or (core,driver,react), optional `!`,
// then `: ` and a description that does not start with whitespace.
const HEADER = new RegExp(
  `^(?:${TYPES.join('|')})(?:\\([^()\\s][^()]*\\))?!?: \\S`,
);

const title = (process.argv[2] ?? process.env.PR_TITLE ?? '').trim();

if (title === '') {
  console.error('No PR title: set PR_TITLE or pass the title as an argument.');
  process.exit(1);
}

if (!HEADER.test(title)) {
  console.error(
    `PR title is not a Conventional Commit header: ${JSON.stringify(title)}`,
  );
  console.error('Expected "<type>[(scope)][!]: <description>", for example');
  console.error(
    '  "fix(driver): clamp hue input" or "refactor(core)!: rename gamut ids".',
  );
  console.error(`Allowed types: ${TYPES.join(', ')}.`);
  process.exit(1);
}

console.log(`PR title OK: ${JSON.stringify(title)}`);
