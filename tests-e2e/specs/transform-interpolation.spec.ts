import { test } from "@playwright/test";
import { ADAPTERS, storyUrl, faceSelector, startTransformSampler } from "../helpers/timeline";
import { ready, clickNext, expectInterpolatedTransform } from "../helpers/actions";

// Strengthens the no-flash guard on the compound React/Vue path, where transform + transition
// + aria-hidden commit in one render so "transition present at reveal" can't tell a slide from
// a jump. We sample the incoming face's computed transform per rAF and require real
// interpolation: several intermediate matrices between a non-identity start and a centred end.
// Calibration: healthy code yields ~70 distinct values here, so the >=3 threshold has wide
// margin; a jump regression collapses to 2 (start + end only) and fails.

for (const a of ADAPTERS) {
  test(`[${a.key}] incoming face interpolates its transform on next()`, async ({ page }) => {
    await page.goto(storyUrl(a.storyPrefix, "default")); // 600ms real 4-face — plenty of frames
    await ready(page, a.regime);
    await startTransformSampler(page, faceSelector(a.regime, 2)); // sample BEFORE the move begins

    await clickNext(page); // 1 -> 2
    await page.waitForTimeout(800); // full duration + settle
    await expectInterpolatedTransform(page);
  });
}
