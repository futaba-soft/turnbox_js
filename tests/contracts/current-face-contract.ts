import { describe, it, expect, afterEach, vi } from "vitest";
import type { AdapterList, TurnBoxTestAdapter } from "../adapter.js";

// getCurrentFace() contract: it reports the LOGICAL target — the face navigation is heading to,
// and the face next()/prev() step from — not the DOM-committed face. They differ only during the
// in-flight window (after next(), before the move commits/paints). Decision: logical is canonical,
// so the observed current face and the control API's notion of "current" never disagree.
//
// This is a NEW contract added on top of the frozen suites (which never assert getCurrentFace in
// that window, so both semantics passed them). Runs on the modern adapters only; the legacy jQuery
// reference keeps its committed semantics and is intentionally excluded.
const DURATION = 200;

export const currentFaceContractSuite = (adapters: AdapterList) => {
  describe.each(adapters)("%s — getCurrentFace contract (logical target)", (_, createAdapter) => {
    let adapter: TurnBoxTestAdapter;

    afterEach(() => {
      adapter?.destroy();
      vi.useRealTimers();
    });

    // The distinguishing case: before the move commits, committed semantics would still report 1.
    it("reports the target immediately after next(), before the move commits", async () => {
      vi.useFakeTimers();
      adapter = createAdapter({ faces: 4, duration: DURATION });
      adapter.next(); // 1 -> 2
      await adapter.waitForRender(); // flush framework render, but do NOT advance timers
      expect(adapter.isAnimating()).toBe(true);
      expect(adapter.getCurrentFace()).toBe(2);
    });

    it("keeps reporting the target while the animation is in flight", async () => {
      vi.useFakeTimers();
      adapter = createAdapter({ faces: 4, duration: DURATION });
      adapter.next();
      await adapter.waitForRender();
      await adapter.advanceTime(DURATION / 2); // partway, still animating
      expect(adapter.isAnimating()).toBe(true);
      expect(adapter.getCurrentFace()).toBe(2);
    });

    it("reports the settled face after the animation completes", async () => {
      vi.useFakeTimers();
      adapter = createAdapter({ faces: 4, duration: DURATION });
      adapter.next();
      await adapter.advanceTime(DURATION + 50);
      expect(adapter.isAnimating()).toBe(false);
      expect(adapter.getCurrentFace()).toBe(2);
    });
  });
};
