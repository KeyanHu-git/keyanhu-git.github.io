# Local project archive

This directory contains material removed from the active website but retained
locally for reference or recovery. Everything below this manifest is ignored by
Git and is excluded from production builds and deployment.

Archived on 2026-08-04:

- `main-project-testing/preview/`: historical screenshots, offline previews,
  and visual-debug captures formerly stored in `.preview/`.
- `main-project-testing/scripts/`: one-off screenshot and offline-preview tools.
- `main-project-testing/brainstorm/`: temporary visual-planning experiments.
- `main-project-testing/logs/`: local development logs.
- `unused-assets/portraits/`: unused portrait files formerly under `public/`.
- `legacy-projects/galaxy-eye-lab/`: the unique references, source snapshots,
  backups, and test material preserved from the superseded standalone eye lab.

The active implementation lives under `src/closing-eye/`. Dependency/build
outputs such as `node_modules`, `dist`, `.wrangler`, and the old lab's starter
scaffolding are intentionally not archived because they are either regenerable
or unrelated to the final eye implementation.
