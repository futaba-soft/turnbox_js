import { test, expect } from "@playwright/test";
import {
  ADAPTERS,
  storyUrl,
  boxSelector,
  faceSelector,
  startSizeSampler,
  readSizeSamples,
  maxFrameDelta,
} from "../helpers/timeline";
import { ready, clickNext, clickPrev, waitForMotion } from "../helpers/actions";

// A second flash class the mutation timeline can't see: for uneven geometry the box
// height (axis X) animates between face sizes as a *compositor* value. If a transition is
// cleared while that value is mid-interpolation, the box snaps to its inline target in one
// frame. We sample getComputedStyle().height every rAF and assert no single-frame jump.
//
// Calibration (healthy code): smooth motion is ~1.3px/frame; an abort reverses 200->~171->200
// without snapping. A real snap would clear the transition mid-interp and jump tens of px, so
// the 12px threshold sits ~10x above the smooth baseline and well under any genuine snap.
const SNAP_PX = 12;

for (const a of ADAPTERS) {
  test.describe(`[${a.key}] height snap`, () => {
    test("uneven step next(): container height moves smoothly, no snap", async ({ page }) => {
      await page.goto(storyUrl(a.storyPrefix, "uneven-geometry")); // height 200, even 120, axis X
      await ready(page, a.regime);
      await startSizeSampler(page, boxSelector(a.regime));

      await clickNext(page); // 1 (200) -> 2 (120)
      await page.waitForTimeout(900);

      const samples = await readSizeSamples(page);
      const jump = maxFrameDelta(samples, "h");
      const heights = samples.map((s) => s.h);
      // sanity: the height genuinely animated (else the guard would be vacuous)
      expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(20);
      expect(jump, `single-frame height jump ${jump.toFixed(1)}px looks like a snap`).toBeLessThan(SNAP_PX);
    });

    test("uneven mid-animation abort: reverses without snapping height", async ({ page }) => {
      await page.goto(storyUrl(a.storyPrefix, "uneven-geometry"));
      await ready(page, a.regime);
      await startSizeSampler(page, boxSelector(a.regime));

      await clickNext(page); // start 1 -> 2 (height shrinking)
      await waitForMotion(page, faceSelector(a.regime, 2)); // genuinely mid-flight
      await clickPrev(page); // abort + reverse toward 1
      await page.waitForTimeout(900);

      // waitForMotion already proved the animation started (it throws otherwise), so no height-
      // range sanity is needed here — an abort legitimately interrupts after only a few px.
      const samples = await readSizeSamples(page);
      const jump = maxFrameDelta(samples, "h");
      expect(jump, `single-frame height jump ${jump.toFixed(1)}px looks like an abort snap`).toBeLessThan(SNAP_PX);
    });
  });
}
