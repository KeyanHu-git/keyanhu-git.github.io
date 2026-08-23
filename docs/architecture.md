# Personal website architecture

Updated: 2026-08-23

## Product model

The public site is one full-viewport research stage, not a collection of separate
pages. One particle field changes representation across four states:

1. `home` — Keyan Hu
2. `multimodal` — Multimodal Generation
3. `earth-observation` — Earth Observation
4. `about` — Still Looking / the closing eye

The HTML layer carries readable research evidence. The particle layer carries
identity, continuity, and transition. Navigation changes state; it does not
scroll the document to another section.

## Runtime entry points

`src/main.tsx` is the only browser entry.

- `/` renders the public `App`.
- `/research-lab` renders the research-layout studio in development only.
- `/research-preview` renders the studio preview in development only.
- `/mobile-lab` renders the responsive-visualization studio in development only.
- `/transition-lab` renders the transition studio in development only.

The laboratory modules are construction tools. They are excluded from production
by the `import.meta.env.DEV` branches and must not be treated as abandoned code.

## Main composition

`App.tsx` coordinates four surfaces:

- `BackgroundScene` owns the main particle engine and particle target fields.
- `PageStage` renders readable page content and publication media.
- `TOC` exposes the four-state navigation.
- `FinalEyeScene` lazy-loads the independent closing-eye renderer only when the
  fourth state is approached.

`experienceController` owns the boot → name hold → entered sequence.
`pageController` owns all state-to-state transitions after entry.
Click, wheel, and touch input are normalized in `flow/input.ts` and sent to the
same page controller.

## Particle system

`engine/particles.ts` initializes and owns the WebGL particle handle.
`BackgroundScene` keeps that handle local, prebuilds each page's target field,
subscribes to the page controller, rebuilds text targets after meaningful viewport
changes, and suspends rendering while the document is hidden.

The active rendering pipeline is organized under:

- `engine/core` — shared types, coordinates, and constants.
- `engine/pools` — particle allocation, palette, and title-field state.
- `engine/presets` — authored target fields for text and the eye handoff.
- `engine/transport` — target assignment and transport planning.
- `engine/motion` — butterfly motion and trajectories.
- `engine/butterfly` — butterfly anatomy and target construction.
- `engine/render` — per-frame forces, interaction, wake, and drawing.
- `engine/gpu` — WebGL programs, framebuffers, and shaders.

The fourth state does not reuse an old full-page eye target. Main-field particles
move into an invisible handoff reservoir while `closing-eye` renders the detailed
eye, iris, eyelids, muscle field, pupil, and Earth reflection.

## Content and research media

`content/pages.ts` is the single source of truth for page order, text, papers,
authors, dates, venues, links, and representative media.

`ResearchPage` renders the two research directions.
`PaperMediaStack` is shared by production and the research lab; changes to paper
media behavior must be made there rather than duplicated in a lab-only component.

## Transition ownership

`flow/pageController.ts` emits one continuous `progress` value for each route.
`flow/particleStageResolver.ts` converts controller state into particle-engine
stage parameters. Route-specific visual motion belongs to the particle renderer or
the closing-eye renderer, not to extra page-level timers.

The closing route timings shared by production and the transition lab live in
`flow/finalSceneTiming.ts`. The lab may scrub these clocks, but it must not carry
a separate production implementation.

## Source-of-truth rules

- Public behavior must have one implementation shared with its laboratory.
- Experimental controls may be development-only; visual components should be shared.
- Generated files (`dist`, `*.tsbuildinfo`, compiled Vite config) are not source.
- Historical screenshots, abandoned prototypes, and superseded documentation belong
  outside the active worktree archive.
- Any architecture change must update this document in the same accepted revision.

