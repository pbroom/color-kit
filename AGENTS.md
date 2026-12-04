# Agent Workspace Guidance

Queryable color engine; private workspace packages ship via the `@pbroom/color-kit` facade.

- Work on a branch, one logical change per branch; open PRs with `pnpm pr:stack` (`-- --keep-draft` for drafts).
- Rebase diverged branches before pushing; use `git worktree` for parallel or conflicting work.
- `pnpm pr:validate` runs the checks for your diff; CI runs lint, format, build+DTS, typecheck, size, artifacts, tests and a Conventional Commit PR-title check.
- Add a changeset (`pnpm changeset`) when the change is visible to people who install the package.
- Pre-launch renames are hard cut-overs: no deprecated aliases.
- Before calling a CSS selector dead, search class-name prefixes and template interpolation.
