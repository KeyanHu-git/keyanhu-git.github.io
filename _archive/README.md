# Local project archive

The active worktrees intentionally contain no historical implementation, visual
capture, or unused asset payload.

Historical material previously kept below this directory was moved on 2026-08-23
to the workspace-level `个人网站/_archive/` collection. It remains recoverable
but is outside the experiment and release worktrees.

This directory retains only this manifest so the project boundary stays explicit.

Never archive reproducible dependencies or build products. The following remain
ignored and may be regenerated or removed locally:

- `node_modules/`
- `dist/`
- `*.tsbuildinfo`
- generated Vite configuration output
- development logs

The active closing-eye implementation lives in `src/closing-eye/`. Development
laboratories under `src/*-lab/` remain active construction code and are not
historical archives.

