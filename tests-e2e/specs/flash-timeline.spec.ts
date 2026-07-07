import { test } from "@playwright/test";
import { ADAPTERS, storyUrl, faceSelector } from "../helpers/timeline";
import { ready, record, expectNoFlash, expectFinalFace, waitForMotion, clickNext, clickPrev, clickGo } from "../helpers/actions";

// Real-browser flash guards. jsdom + fake timers flush intermediate states, so the
// "one bare frame at a side position" bugs never reproduce there. Here we record every
// aria-hidden / class / style change with a batch tag (a task/paint-boundary proxy) and
// assert the no-flash invariant: whenever a face becomes a11y-visible during an animated
// move, a transition is already active on it — never a task later. See tests-e2e/README.md.
// Each case also pins the face it lands on, so it can't pass merely by animating something.

for (const a of ADAPTERS) {
  test.describe(`[${a.key}] flash timeline`, () => {
    test("simple step next(): no bare-visible frame", async ({ page }) => {
      await page.goto(storyUrl(a.storyPrefix, "fast-animation")); // real, 4 faces, 200ms
      await ready(page, a.regime);
      await record(page);

      await clickNext(page);
      await page.waitForTimeout(500);
      await expectNoFlash(page);
      await expectFinalFace(page, 2);
    });

    test("step prev(): no bare-visible frame", async ({ page }) => {
      await page.goto(storyUrl(a.storyPrefix, "fast-animation"));
      await ready(page, a.regime);
      await clickNext(page); // 1 -> 2
      await page.waitForTimeout(500);
      await record(page);

      await clickPrev(page); // 2 -> 1
      await page.waitForTimeout(500);
      await expectNoFlash(page);
      await expectFinalFace(page, 1);
    });

    test("queue drain (rapid next x3): no bare-visible frame through the drain", async ({ page }) => {
      await page.goto(storyUrl(a.storyPrefix, "fast-animation"));
      await ready(page, a.regime);
      await record(page);

      await clickNext(page);
      await clickNext(page);
      await clickNext(page);
      await page.waitForTimeout(1200); // let the whole queue drain and settle
      await expectNoFlash(page);
      await expectFinalFace(page, 3); // dup targets collapse: 1->2->3, not ->4
    });

    test("mid-animation abort (next then prev): no bare-visible frame", async ({ page }) => {
      await page.goto(storyUrl(a.storyPrefix, "fast-animation"));
      await ready(page, a.regime);
      await record(page);

      await clickNext(page); // start 1 -> 2
      await waitForMotion(page, faceSelector(a.regime, 2)); // interrupt genuinely mid-flight
      await clickPrev(page); // abort, reverse toward 1
      await page.waitForTimeout(800);
      await expectNoFlash(page);
      await expectFinalFace(page, 1);
    });

    test("wrap edge (type=repeat, face4 -> face1): no bare-visible frame", async ({ page }) => {
      await page.goto(storyUrl(a.storyPrefix, "type-repeat")); // repeat, 4 faces, 600ms
      await ready(page, a.regime);
      await clickGo(page, 4); // instant jump to face 4
      await page.waitForTimeout(750);
      await record(page);

      await clickNext(page); // wrap 4 -> 1
      await page.waitForTimeout(900);
      await expectNoFlash(page);
      await expectFinalFace(page, 1);
    });
  });
}
