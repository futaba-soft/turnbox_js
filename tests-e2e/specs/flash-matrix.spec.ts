import { test, type Page } from "@playwright/test";
import { ADAPTERS, storyUrl, type AdapterDesc } from "../helpers/timeline";
import { ready, record, expectNoFlash, expectFinalFace, clickNext, clickPrev, clickGo } from "../helpers/actions";

// The no-flash invariant across the geometry / type / direction / face-count matrix.
// Each case exercises a distinct transform or wrap algorithm; all must stay flash-free.
// Stories here run at 600ms, so waits are generous.

type Case = {
  name: string;
  story: string;
  setup?: (page: Page) => Promise<void>; // instant jump to a starting face (settles ~750ms)
  act: (page: Page) => Promise<void>;
  finalFace: number; // the face the box must land on — pins the intended navigation
  waitMs?: number;
};

const CASES: Case[] = [
  { name: "axis:Y step next", story: "axis-y", act: clickNext, finalFace: 2 },
  // axis:Y wrap — the pre-place-incoming-at-±90° path (project_axisY_wrap_fix).
  { name: "axis:Y wrap face4->face1", story: "axis-y", setup: (p) => clickGo(p, 4), act: clickNext, finalFace: 1, waitMs: 900 },
  { name: "direction:negative step next", story: "direction-negative", act: clickNext, finalFace: 2 },
  // type:real 4-face wrap forward goes through virtual face 5 (adjust), backward through virtual 0.
  { name: "type:real wrap face4->face1", story: "default", setup: (p) => clickGo(p, 4), act: clickNext, finalFace: 1, waitMs: 900 },
  { name: "type:real wrap face1->face4 (prev)", story: "default", act: clickPrev, finalFace: 4, waitMs: 900 },
  // type:repeat parity-based wrap.
  { name: "type:repeat wrap face1->face4 (prev)", story: "type-repeat", act: clickPrev, finalFace: 4, waitMs: 900 },
  // type:skip wrap uses the opposite sign of the real-wrap edge.
  { name: "type:skip wrap face4->face1", story: "type-skip", setup: (p) => clickGo(p, 4), act: clickNext, finalFace: 1, waitMs: 900 },
  { name: "2-face step next (1->2)", story: "two-face", act: clickNext, finalFace: 2 },
  { name: "3-face drain next x2", story: "three-face", act: async (p) => { await clickNext(p); await clickNext(p); }, finalFace: 3, waitMs: 1400 },
  // uneven geometry: incoming face + container size both move; still no bare frame.
  { name: "uneven step next", story: "uneven-geometry", act: clickNext, finalFace: 2 },
];

const run = (a: AdapterDesc, c: Case) =>
  test(`[${a.key}] ${c.name}: no bare-visible frame, lands on face ${c.finalFace}`, async ({ page }) => {
    await page.goto(storyUrl(a.storyPrefix, c.story));
    await ready(page, a.regime);
    if (c.setup) {
      await c.setup(page);
      await page.waitForTimeout(750);
    }
    await record(page);
    await c.act(page);
    await page.waitForTimeout(c.waitMs ?? 800);
    await expectNoFlash(page);
    await expectFinalFace(page, c.finalFace);
  });

for (const a of ADAPTERS) {
  test.describe(`[${a.key}] flash matrix`, () => {
    for (const c of CASES) run(a, c);
  });
}
