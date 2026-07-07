# tests-e2e — real-browser flash guards

Playwright suite that catches the paint-boundary bugs jsdom + fake timers cannot: the
"one bare frame where a face shows at a side position with no animation" class of flash.
It automates the MutationObserver-timeline technique documented in `CLAUDE.md`.

## Why not jsdom

jsdom does not paint and does not honour `transition-duration`; React `act()` / Vue
`flush: "post"` collapse the intermediate states we care about. The flash is a real-frame
phenomenon (≈1 frame, sub-16ms), so it only reproduces in a real browser running real time.

## How it works

- Runs against the existing **Storybook** stories — one story set per render path:
  `packages-dom`, `packages-react` (hook), `packages-react-component`, `packages-vue` (hook),
  `packages-vue-component`. Tests navigate straight to `/iframe.html?id=<story>`.
- `helpers/timeline.ts` installs a `MutationObserver` over the story that timestamps and
  **batch-tags** every `aria-hidden` / `class` / `style` change. One observer callback drains
  all mutations pending at a microtask checkpoint, so a **batch is used as a paint-risk proxy**:
  two changes in the same batch cannot have a frame painted between them, while changes in
  different batches *may* (not *must*) have one between them. It is a deliberately conservative
  heuristic, not an exact paint model.
- The core invariant (`bareVisibleViolations`): **when a face becomes a11y-visible during an
  animated move, a transition must already be active on it** (established this batch or
  earlier, not removed since). If not, a paint can show the face mid-move with no animation.
  This is the invariant restored by commit `db5a50f` (deferring `aria-hidden` to `step()`).
  Because the timeline check only looks up to the reveal moment, a transition removed *after*
  reveal but *before* the first paint would slip past it — but that path is unreachable in the
  current code (a transition is only cleared at the completion timer, hundreds of ms later, or
  on abort, which hides the face at the same time), so it is a theoretical gap, not a real one.
- `bareVisibleViolations` can't distinguish a real slide from an instant jump on the compound
  React/Vue path (transform + transition + reveal land in one render). `transform-interpolation.spec.ts`
  closes that: it rAF-samples the incoming face's computed transform and requires it to actually
  interpolate (several intermediate matrices between a non-identity start and a centred end).

The invariant is regime-aware: the DOM path removes/re-adds its `.turnBoxTransition` class per
step, while the React/Vue compound components keep an inline `transition` continuously across a
drain — both are handled by tracking the transition's active state rather than requiring exact
co-location.

## Coverage (× 5 adapters = 85 tests)

- **`flash-timeline.spec.ts`** — core interaction shapes: simple step `next()`, step `prev()`,
  queue drain (rapid `next×3`), mid-animation abort (`next` then `prev`), wrap edge
  (`type=repeat`, face4→face1).
- **`flash-matrix.spec.ts`** — the geometry / type / direction / face-count matrix, each a
  distinct transform or wrap algorithm: axis:Y step + axis:Y wrap (the pre-place-at-±90° path),
  `direction:negative`, `type:real` wrap forward (virtual face 5) and backward (virtual face 0),
  `type:repeat` wrap, `type:skip` wrap, 2-face and 3-face moves, uneven geometry step.
- **`height-snap.spec.ts`** — a second flash class the mutation timeline can't see: for uneven
  geometry the box height/left animates as a *compositor* value; clearing its transition
  mid-interpolation would snap in one frame. Samples `getComputedStyle().height` per rAF and
  asserts no single-frame jump (threshold 12px vs the ~1.3px smooth baseline) on step and abort.

Every no-flash assertion also requires the scenario to have actually animated (≥1 face reveal),
so a mis-modelled no-op can't pass vacuously; the height-snap tests likewise assert the sampled
dimension genuinely moved.

## Running

```bash
pnpm test:e2e            # headless chromium; boots Storybook automatically
pnpm test:e2e:ui         # Playwright UI mode
pnpm test:e2e:report     # open the last HTML report
```

The config boots `storybook dev` as its `webServer` (reused if one is already on :6006).
This suite is intentionally **not** part of `pnpm test` / `pnpm prerelease` — it needs a
browser and a Storybook server. Run it on demand and in a dedicated CI job.

## Trust / non-vacuity

The guard was validated by injecting the historical regression (revealing the incoming
face's `aria-hidden` early in `createTurnBox`): the three DOM-backed adapters went red with
`{face: "face2", visibleBatch: 1}` while the component adapters stayed green (the injected bug
only affects the DOM path) — confirming the invariant discriminates per render path.
