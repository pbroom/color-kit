# Contributing to color-kit

Thanks for your interest in color-kit. This is a short, human-oriented guide; deeper design rationale lives in [DESIGN.md](DESIGN.md), and agent-oriented workflow rules live in [AGENTS.md](AGENTS.md).

## What this project is

color-kit is an API-first, UI-agnostic color engine: conversion, contrast, harmony, manipulation, gamut mapping, and — its differentiator — a queryable model of color-space geometry (plane queries, gamut boundaries, contrast regions). React bindings exist as one consumer of that engine, not as the product itself. UI primitives that aren't color-specific belong in [control-kit](https://github.com/pbroom/control-kit).

## Repository layout

| Path                 | What it is                                                                                    |
| -------------------- | --------------------------------------------------------------------------------------------- |
| `packages/core`      | The engine: OKLCH-canonical conversion, contrast, harmony, manipulation, gamut, plane queries |
| `packages/driver`    | Framework-agnostic interaction driver (`ColorApi`, dual requested/displayed state)            |
| `packages/react`     | React bindings: state and plane hooks (no UI components)                                      |
| `packages/color-kit` | The published umbrella package (`@pbroom/color-kit` on npm)                                   |
| `apps/docs`          | Docs site (Vite + MDX)                                                                        |

## Getting started

```bash
pnpm install
pnpm build     # build all packages
pnpm test      # run all tests
pnpm dev       # docs dev server (reads workspace packages from source)
```

Node 20+ and pnpm are required.

## Making changes

- Never commit directly to `main`; work on a feature branch (`feat/`, `fix/`, `refactor/`, `chore/`, `docs/`).
- Use Conventional Commit messages.
- One logical change per branch; keep PRs reviewable.
- Before pushing: `pnpm lint`, `pnpm format:check`, and `pnpm test` should pass. `pnpm pr:validate` bundles the standard checks.
- If the change is visible to people who install `@pbroom/color-kit`, add a changeset (see [Changesets](#changesets)).

## Testing

- Core math (gamut boundaries, plane queries, contrast regions) is the most test-critical surface — changes there need tests.
- `pnpm --filter @color-kit/core test` for engine-only runs.
- New public API needs TSDoc: the API reference is generated from it. Add an MDX note under `apps/docs/src/content/api` or a runnable demo where useful.

## Good first contributions

These are self-contained, well-scoped ways to get familiar with the codebase. Issues labelled `good first issue` are another place to start.

- **Improve doc comments on public exports.** The [generated API reference](apps/docs/scripts/api/) is built from TSDoc comments, so a clearer summary, `@param`, or `@example` on an exported function shows up on its `/api/<entry>/<Symbol>` page directly. Run `pnpm dev` and open the symbol's page to check the result.
- **Add notes to an API page.** `apps/docs/src/content/api/<entry>/index.mdx` is an entry point's narrative and `apps/docs/src/content/api/<entry>/<Symbol>.mdx` adds edge cases to one symbol's page; both are picked up without registering anything.
- **Extend reference-accuracy coverage.** `packages/core/__tests__/reference-accuracy.test.ts` compares conversions and contrast against colorjs.io. More color spaces, edge cases (achromatic colors, hue wrap, out-of-gamut inputs), or metrics are welcome.
- **Add property-based tests** with `fast-check` (already a core dev dependency) for invariants such as round trips (`fromX(toX(c)) ≈ c`) and gamut mapping always landing in gamut.
- **Add a docs recipe** that shows one engine capability end to end, for example drawing a contrast-safe region with `sense(plane).contrastRegion()` and `toSvgPath()`.

Before starting something larger, open a feature request so the API shape can be discussed first.

## Changesets

Versions and release notes are managed with [Changesets](https://github.com/changesets/changesets). Only the published `@pbroom/color-kit` package is versioned. The workspace packages (`@color-kit/core`, `@color-kit/driver`, `@color-kit/react`, and the docs app) are private, so Changesets ignores them.

To record a user-visible change, run `pnpm changeset` and commit the generated `.changeset/*.md` file with your PR. Or write the file by hand:

```md
---
'@pbroom/color-kit': minor
---

What changed, written for people who use the package. Include migration steps for breaking changes.
```

- **Target `@pbroom/color-kit` only**, even when the change lives in `packages/core`, `packages/driver`, or `packages/react`. Their code ships through the `@pbroom/color-kit` facade.
- **Choose the bump for 0.x:** use `minor` for breaking changes and new features, and `patch` for fixes. Never use `major`: it would take the package to 1.0.0.
- `pnpm check:preprod` (which runs in CI) rejects changesets that target another package or use `major`.
- Internal-only changes (tests, tooling, docs site, refactors with no API or behavior change) don't need a changeset.

## Releases

The project is pre-1.0. `@pbroom/color-kit` stays on `0.x.y`, breaking changes land in minor releases, and npm publishes use the `next` dist-tag.

The initial npm publication is the explicitly requested `0.1.0-next.0`, a one-time bootstrap prerelease. Changesets remains in normal mode: subsequent releases return to plain `0.x.y` versions rather than continuing a `-next.N` sequence. A patch from this bootstrap version finalizes `0.1.0`; a minor bump produces `0.2.0`. These versions still publish under the `next` dist-tag until 1.0 readiness.

1. **Version PR (automated).** On every push to `main`, the [Version Packages workflow](.github/workflows/version-packages.yml) runs `changesets/action`. When unreleased changesets exist, it opens or updates a `chore: version packages` PR. That PR runs `pnpm version-packages` (`changeset version`, then `pnpm check:preprod`), which bumps `packages/color-kit/package.json`, writes `packages/color-kit/CHANGELOG.md`, and deletes the consumed changesets.
2. **Review and merge** the version PR like any other. PRs opened with the default `GITHUB_TOKEN` don't trigger other workflows, so CI won't start on it automatically. Re-run CI on it, for example by closing and reopening the PR or pushing an empty commit, before you merge.
3. **Publish (manual).** From an up-to-date `main`, a maintainer runs `pnpm publish:next:dry` and then `pnpm publish:next`. These run `release:verify` (preprod guard, build, artifact checks, tests, lint) and publish `@pbroom/color-kit` to npm with the `next` tag. CI never publishes and holds no npm token.

The workflow needs **Allow GitHub Actions to create and approve pull requests** turned on under repository Settings > Actions > General.
