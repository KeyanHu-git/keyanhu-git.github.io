# Website workflow and deployment

Updated: 2026-08-23

## Sources of truth

There are two local Git worktrees, not three independent source copies.

| Workspace | Branch | Purpose |
| --- | --- | --- |
| `D:\KeyanHu\projects\personal-website` (desktop link: `代码`) | `experiment` | Design iteration and all development laboratories |
| `homepage-release` | `main` | Accepted public source |

The network site is a build of `main`; it is not a third editable project.
Do not patch generated network files or maintain a separate copy of the source.

## Local development

From the experiment worktree:

- `npm run dev` starts the local site at `http://127.0.0.1:5173/`.
- `/research-lab`, `/research-preview`, `/mobile-lab`, and
  `/transition-lab` exist only in development.
- `npm run build` performs TypeScript validation, creates the Vite production
  build, and verifies the public artifact allowlist.

The public artifact intentionally contains only imported, fingerprinted assets.
There is no public directory copied wholesale and no production source map.

## Promotion to the public site

The normal release path is:

1. Finish and visually accept work in `experiment`.
2. Ensure both worktrees are clean apart from the intended accepted change.
3. Run `npm run release:promote` from the experiment worktree.
4. The script validates and syncs `experiment`, merges it into `main`, validates
   the release worktree, and pushes `main`.
5. The GitHub Pages workflow publishes `main` to
   `https://keyanhu-git.github.io/`.

Do not manually copy changed source files between the worktrees. Git promotion is
the synchronization mechanism and preserves reviewable history.

## Automatic synchronization

`scripts/auto-sync.ps1` can validate, commit, and push stable changes on the
current worktree branch. `scripts/install-auto-sync.ps1` installs the optional
watchers. Automatic synchronization is not a substitute for promotion: pushing
`experiment` must never publish the public homepage.

## Current information architecture

Only the root cinematic site is currently implemented in production. Its four
internal states are Home, Multimodal Generation, Earth Observation, and Still
Looking.

Long-form child routes such as `/research/...`, `/about/`, or `/cv/` are
future possibilities, not current production routes. They must not be documented
as available until implemented and accepted.

## Files that are not source

The following are reproducible or local-only and remain ignored:

- `node_modules/`
- `dist/`
- `*.tsbuildinfo`
- `vite.config.js` and `vite.config.d.ts`
- `*.log`
- local archives and visual-debug captures

These files should never be committed or deployed.

