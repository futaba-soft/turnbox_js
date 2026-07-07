import { expect, type Page } from "@playwright/test";
import {
  bareVisibleViolations,
  countReveals,
  installTimeline,
  clearTimeline,
  readTimeline,
  readTransformSamples,
  interpolationStats,
  isIdentityKey,
} from "./timeline";

export type Regime = "dom" | "component";

// A face element exists once the render path has mounted.
export const ready = (page: Page, regime: Regime): Promise<void> =>
  page.locator(regime === "component" ? "[data-face-index]" : ".turnBoxContainer").first().waitFor();

// Begin recording the mutation timeline from a clean slate.
export const record = async (page: Page): Promise<void> => {
  await installTimeline(page);
  await clearTimeline(page);
};

// Assert the no-flash invariant over everything recorded so far. Also requires that the
// scenario actually animated (>=1 face reveal), so a mis-modelled no-op can't pass vacuously.
export const expectNoFlash = async (page: Page): Promise<void> => {
  const tl = await readTimeline(page);
  const violations = bareVisibleViolations(tl);
  expect(violations, `bare-visible frames detected: ${JSON.stringify(violations)}`).toEqual([]);
  expect(countReveals(tl), "no face reveal recorded — scenario did not animate (vacuous)").toBeGreaterThan(0);
};

// The incoming face must actually interpolate (not jump): its computed transform takes
// several intermediate matrix values between a non-identity start and an identity (centred)
// end. Catches a "commit straight to centre with a transition that has no before-change
// style" regression that expectNoFlash cannot see on the compound React/Vue path.
export const expectInterpolatedTransform = async (page: Page): Promise<void> => {
  const stats = interpolationStats(await readTransformSamples(page));
  const detail = `stats=${JSON.stringify(stats)}`;
  expect(stats.distinct, `incoming face did not interpolate (jump?) — ${detail}`).toBeGreaterThanOrEqual(3);
  expect(stats.intermediate, `no intermediate transform between start and end — ${detail}`).toBeGreaterThanOrEqual(1);
  expect(isIdentityKey(stats.first), `incoming face started already centred — ${detail}`).toBe(false);
  expect(isIdentityKey(stats.last), `incoming face did not settle at centre — ${detail}`).toBe(true);
};

export const clickNext = (page: Page): Promise<void> => page.getByRole("button", { name: /Next/ }).click();
export const clickPrev = (page: Page): Promise<void> => page.getByRole("button", { name: /Prev/ }).click();
export const clickGo = (page: Page, face: number): Promise<void> =>
  page.getByRole("button", { name: new RegExp(`Go ${face}`) }).click();

// Wait until the given face's computed transform actually starts moving. Used to interrupt an
// animation genuinely mid-flight instead of guessing with a fixed timeout (which can fire
// during the CSS delay, or slip past the animation under CI load). Throws if motion never
// starts within the timeout — an interrupt test that never interrupted should fail loudly.
export const waitForMotion = async (page: Page, selector: string, timeout = 2000): Promise<void> => {
  const norm = (t: string): string => {
    if (!t || t === "none") return "identity";
    const nums = t.match(/-?\d*\.?\d+(e-?\d+)?/g) ?? [];
    return nums.map((v) => Math.round(Number.parseFloat(v) * 1000) / 1000).join(",");
  };
  const baseline = await page.evaluate(
    ({ sel }) => {
      const el = document.querySelector(sel);
      if (!el) throw new Error(`waitForMotion: no element for ${sel}`);
      return getComputedStyle(el).transform;
    },
    { sel: selector },
  );
  await page.waitForFunction(
    ({ sel, base }) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const n = (t: string) => {
        if (!t || t === "none") return "identity";
        return (t.match(/-?\d*\.?\d+(e-?\d+)?/g) ?? [])
          .map((v) => Math.round(Number.parseFloat(v) * 1000) / 1000)
          .join(",");
      };
      return n(getComputedStyle(el).transform) !== base;
    },
    { sel: selector, base: norm(baseline) },
    { timeout },
  );
};

// Assert which face the box finally rests on (the story renders a lowercase "face N" readout).
// Gives each scenario a concrete landing check, so a case can't pass merely by animating.
export const expectFinalFace = async (page: Page, face: number): Promise<void> => {
  await expect(page.getByText(/^face \d+$/)).toHaveText(`face ${face}`);
};
