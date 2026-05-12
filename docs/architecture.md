# personal-website / architecture

Snapshot as of v9. The site is one page; "navigating" between sections is a flow-matching transition of a single particle cloud. HTML is an overlay; the particle canvas owns the visual identity.

---

## 1. Module dependency graph

```
                   ┌──────────────────────────────────────────┐
                   │              src/main.tsx                │
                   │  (React root, mounts <App/>)             │
                   └──────────────────────────────────────────┘
                                       │
                                       ▼
                   ┌──────────────────────────────────────────┐
                   │              src/App.tsx                 │
                   │  composes <BackgroundScene> + <PageStage>│
                   │  + <TOC>, page-level click → next()      │
                   └──────────────────────────────────────────┘
                          │              │              │
              ┌───────────┘              │              └───────────┐
              ▼                          ▼                          ▼
   ┌───────────────────┐     ┌────────────────────┐    ┌──────────────────┐
   │ BackgroundScene   │     │     PageStage      │    │       TOC        │
   │ (canvas + wheel,  │     │ (subtitle / meta / │    │ (right-edge nav, │
   │  controller wire) │     │  links overlay)    │    │  click → goTo)   │
   └───────────────────┘     └────────────────────┘    └──────────────────┘
        │      │      │              │                          │
        │      │      │              │                          │
        │      │      ▼              ▼                          ▼
        │      │     ┌──────────────────────────────────────────────┐
        │      │     │           lib/pageController.ts              │
        │      │     │  state machine: idle / release / settling    │
        │      │     │  goTo / next / prev / subscribe              │
        │      │     └──────────────────────────────────────────────┘
        │      │              │
        │      │              ▼
        │      │     ┌────────────────────┐
        │      │     │   lib/pages.ts     │  ← pure data: PAGES, nextPageId
        │      │     └────────────────────┘
        │      ▼
        │     ┌──────────────────────────┐
        │     │   lib/particleField.ts   │  ensureField / applyPage
        │     │   (façade + per-page     │
        │     │    TargetField cache)    │
        │     └──────────────────────────┘
        │              │            │
        │              ▼            ▼
        │     ┌────────────────┐  ┌──────────────────────┐
        │     │ lib/textTargets│  │   lib/sceneStore.ts  │
        │     │ buildTargetFld │  │   (handle holder)    │
        │     │ + pretext      │  └──────────────────────┘
        │     └────────────────┘            ▲
        │                                   │
        ▼                                   │
   ┌──────────────────────────────────────┐ │
   │           lib/particles.ts           │─┘
   │  initParticles → ParticleHandle      │
   │  (WebGL, FBO ping-pong, RAF)         │
   └──────────────────────────────────────┘
```

Notes:

- The graph is acyclic: only `particleField` and `BackgroundScene` reach into `sceneStore` to read the handle.
- `particles.ts` does not know about pages, fields, or the controller — it only consumes a `TargetField` and a stage. Good.
- `pages.ts` is leaf data. Good.
- `pageController.ts` does not import the particle engine. It only emits state. `BackgroundScene` is what translates `(phase, phaseProgress)` into `applyPage(id, bind)`. Good separation.
- `particleField.ts` reaches sideways into `sceneStore` rather than receiving a handle — see §3.

---

## 2. Public modules

### `lib/pages.ts`

Pure data + tiny helper.

- `PageId = 'home' | 'work-01' | 'work-02' | 'about'`
- `PAGES: PageDef[]` — single source of truth for routing, titles, subtitles, meta, outbound links.
- `nextPageId(current, dir)` — circular index step.

Consumers: `pageController`, `particleField`, `BackgroundScene`, `PageStage`, `TOC`.

### `lib/pageController.ts`

Single tiny event bus + finite state machine. No React.

- `init() / dispose()` — owns one RAF loop driving phase timing.
- `goTo(id, opts?) / next(opts?) / prev(opts?)` — public triggers.
- `subscribe(listener)` — called every tick with the new state.
- `getState() / getDisplayedPage()` — read helpers.
- State: `{ currentId, pendingId, phase, phaseProgress, speedMultiplier }`.
- Phases: `idle` → `release` (drift) → `settling` (re-bind) → `idle`.

Consumers: `BackgroundScene` (drives particles + listens for wheel), `PageStage` (HTML overlay opacity), `TOC` (active dot), `App` (page-level click → next).

### `lib/particles.ts`

WebGL engine. Owns the canvas, RAF, FBO ping-pong, particle sim, target binding.

- `initParticles(canvas) → ParticleHandle`
- `ParticleHandle`:
  - `setStage({cx?, cy?, bind?, field?})` — drive position centre + binding strength + which TargetField to converge to.
  - `setScrollVelocity(dy)` — modulates fade aggressiveness during scroll transitions.
  - `setVisibility(v)` — global fade (currently always 1; the off-screen-pause is `setActive`).
  - `setActive(bool)` — fully suspend/resume the RAF loop.
  - `dispose()` — tear everything down.
- Fallback: when `getContext('webgl')` returns null, the canvas gets a CSS radial gradient and the handle becomes a no-op shim.

Consumers: `BackgroundScene` (creates + disposes), `particleField` (calls `setStage`).

### `lib/textTargets.ts`

Pure async function: render text to an offscreen canvas, sample alpha pixels, return a `TargetField` of (x, y) targets.

- `buildTargetField(opts) → Promise<TargetField>`
- Awaits `document.fonts.ready` once before rasterising (guards font-not-loaded ghosting).
- Uses `@chenglou/pretext` for layout metrics but re-measures with `ctx.measureText` for actual glyph placement.

Consumer: `particleField`.

### `lib/particleField.ts`

Façade over `textTargets` + `sceneStore` so `BackgroundScene` doesn't have to thread plumbing.

- `ensureField(id)` — memoised TargetField per page id.
- `applyPage(id, bind)` — pull the cached field + push it onto the engine via `useSceneStore.getState().handle`.
- `invalidateCache()` — used by no one yet (would be needed on resize > 30% — not wired).

Consumer: `BackgroundScene`.

### `lib/sceneStore.ts`

Hand-rolled singleton holding `{ handle: ParticleHandle | null }`. Two-call surface: `setHandle`, `getState`. `subscribe` exists but is unused.

Consumers: `BackgroundScene` (writes handle on mount), `particleField` (reads handle to call `setStage`).

This is the one place the dependency graph "phones home" instead of passing references — see review notes.

### `components/BackgroundScene.tsx`

Glue. Mounts canvas, calls `initParticles`, prebuilds every page's field, wires `pageController` updates → `applyPage(id, bind)`, listens to `wheel` for scroll-driven `next/prev`, pauses on `visibilitychange`.

### `components/PageStage.tsx`

HTML overlay: subtitle / meta / outbound links. Pulls page def from `PAGES` by `state.currentId`. Opacity tracks the same release/settling ramp as `bind`.

### `components/TOC.tsx`

Right-edge nav. Reads `PAGES` for entries, calls `pageController.goTo(id)` on click, disables clicks while transitioning.

---

## 3. How to add a new page

1. Append to `PAGES` in `src/lib/pages.ts`:

```ts
{
  id: 'work-03',
  tocLabel: '05  Subspace',
  title: 'Subspace',
  italic: true,
  subtitle: 'Shared latent geometry across<br>conditioning modalities.',
  meta: '// NeurIPS 2026 · first author',
  links: [{ label: 'arXiv', href: 'https://arxiv.org/abs/...' }]
}
```

2. Widen `PageId` in the same file:

```ts
export type PageId = 'home' | 'work-01' | 'work-02' | 'work-03' | 'about'
```

3. Pre-build the field. Add the id to the `Promise.all` in `BackgroundScene.tsx`:

```ts
await Promise.all([
  ensureField('home'),
  ensureField('work-01'),
  ensureField('work-02'),
  ensureField('work-03'),
  ensureField('about')
])
```

(or replace the explicit list with `PAGES.map((p) => ensureField(p.id))` — currently the only place that hard-codes the ids.)

That's it. `nextPageId` is array-driven, `TOC` is array-driven, `PageStage` lookups by id, `particleField` caches by id.

## 4. How to add a new interaction trigger

Anything that wants to switch pages just calls one of:

```ts
import { pageController } from './lib/pageController'

pageController.goTo('work-02')             // arbitrary jump
pageController.next({ speed: 1.6 })        // forward, sped up
pageController.prev()                      // backward
```

Examples already in the codebase:

- `App.tsx` — page-level mouse click → `pageController.next()`
- `BackgroundScene.tsx` — `wheel` event → `next/prev` with `speed` from `deltaY`
- `TOC.tsx` — button click → `goTo(id)`

To add e.g. keyboard navigation:

```ts
// inside a useEffect in App.tsx
const onKey = (e: KeyboardEvent) => {
  if (e.key === 'ArrowDown' || e.key === 'PageDown') pageController.next()
  if (e.key === 'ArrowUp'   || e.key === 'PageUp')   pageController.prev()
}
window.addEventListener('keydown', onKey)
return () => window.removeEventListener('keydown', onKey)
```

To observe page state from a new component:

```ts
const [s, setS] = useState(pageController.getState())
useEffect(() => pageController.subscribe(setS), [])
// s.currentId, s.phase, s.phaseProgress, s.pendingId
```

## 5. Lifecycle invariants

- `pageController.init()` is called exactly once, by `BackgroundScene`'s mount effect, *after* all fields are pre-built. `goTo` before `init` is silently safe (it sets state but no RAF advances it until `init` fires).
- `useSceneStore.setHandle(h)` happens on mount; `setHandle(null)` on unmount. Any `applyPage` between unmount and remount is a no-op.
- `setStage({ field })` is idempotent — the engine only reshuffles particle target assignments when `field !== lastFieldRef` (identity, not value).
- WebGL-unavailable: `initParticles` returns a no-op shim and paints a CSS gradient. All upstream code (`applyPage`, controller, etc.) continues to function; nothing crashes.

---

## 6. Tested / known boundaries

- Font load race: `buildTargetField` awaits `document.fonts.ready` before rasterising. Pre-build happens after this gate, before `pageController.init()` runs, so we never render a transition against an unloaded font.
- Resize: `particles.ts` re-creates FBOs and re-randomises particle homes on `ResizeObserver`. `TargetField` is **not** rebuilt on resize — large viewport changes will leave text slightly off-centre until a hard reload. (Acceptable for a single-page portfolio; document if you change layout.)
- DPR is captured at init, not at resize. Same caveat as above.
