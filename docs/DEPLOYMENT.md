# Website workflow

## Two local versions

| Workspace | Branch | Purpose | Remote behavior |
| --- | --- | --- | --- |
| `代码` | `experiment` | Main-site experiments and design iteration | Build, commit, and sync without changing the public site |
| `homepage-release` | `main` | Approved public homepage | Build, commit, sync, then deploy through GitHub Pages |

The two folders are Git worktrees of the same repository. They share history and objects, but keep working files and branches isolated.

`scripts/auto-sync.ps1` groups stable local saves into one checkpoint, validates `npm run build`, commits the complete site change, and pushes only its own branch. `scripts/install-auto-sync.ps1` starts both watchers at Windows sign-in, using scheduled tasks when permitted and the current user's login launcher otherwise.

`npm run release:promote` is the only normal route from `experiment` to `main`. It syncs the experiment checkpoint, merges it into the release worktree, validates the release build, and pushes `main`. A push to `main` triggers `.github/workflows/deploy.yml` and updates `https://keyanhu-git.github.io/`.

## Site information architecture

The root site remains the cinematic research stage and navigation surface. Detailed work belongs to stable child routes:

- `/` — identity, research directions, particle transitions, and the closing eye.
- `/research/multimodal-generation/` — long-form direction page, papers, methods, and demos.
- `/research/earth-observation/` — long-form direction page, papers, methods, and demos.
- `/about/` — biography, research statement, CV path, and contact context.

Child routes should preserve the same typography, palette, and information-field semantics without replaying the full homepage theatre on every navigation.
