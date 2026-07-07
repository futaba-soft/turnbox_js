import type { Page } from "@playwright/test";

// ─── Adapter catalogue ────────────────────────────────────────────────────────
// The 5 render paths, each backed by an existing Storybook story set.
// storyPrefix maps to the auto-generated story id (title "packages/dom" -> "packages-dom").
export type AdapterDesc = {
  key: string;
  storyPrefix: string;
  // "dom" = DOM-backed (createTurnBox): class-based (.turnBoxFaceNumN, .turnBoxTransition).
  // "component" = React/Vue compound: data-face-index + inline style.transition.
  regime: "dom" | "component";
};

export const ADAPTERS: readonly AdapterDesc[] = [
  { key: "dom", storyPrefix: "packages-dom", regime: "dom" },
  { key: "react-hook", storyPrefix: "packages-react", regime: "dom" },
  { key: "react-component", storyPrefix: "packages-react-component", regime: "component" },
  { key: "vue-hook", storyPrefix: "packages-vue", regime: "dom" },
  { key: "vue-component", storyPrefix: "packages-vue-component", regime: "component" },
] as const;

export const storyUrl = (prefix: string, name: string): string =>
  `/iframe.html?viewMode=story&id=${prefix}--${name}`;

// ─── Timeline record ──────────────────────────────────────────────────────────
// `batch` = the MutationObserver callback that delivered this record. One callback
// drains all mutations pending at a microtask checkpoint, so a batch boundary is a
// proxy for a task / paint boundary. Two attribute changes in the SAME batch cannot
// have a frame painted between them; changes in DIFFERENT batches can.
export type TLEntry = {
  batch: number;
  t: number;
  face: string;
  attr: string;
  old: string | null;
  live: string | null;
};

// Install a MutationObserver over document.body that timestamps and batch-tags every
// aria-hidden / style / class change on faces and container.
export const installTimeline = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    const w = window as unknown as { __tb?: { obs: MutationObserver; log: unknown[]; clear(): void } };
    w.__tb?.obs.disconnect();

    const log: TLEntryRaw[] = [];
    let batch = 0;

    const faceKey = (el: Element): string => {
      const di = el.getAttribute("data-face-index");
      if (di != null) return `face${di}`;
      const cls = typeof el.className === "string" ? el.className : (el.getAttribute("class") ?? "");
      const m = /turnBoxFaceNum(\d+)/.exec(cls);
      if (m) return `face${m[1]}`;
      if (/turnBoxContainer/.test(cls)) return "container";
      return "other";
    };

    const liveValue = (el: Element, attr: string): string | null => {
      if (attr === "style") return (el as HTMLElement).style.cssText || null;
      if (attr === "class") return typeof el.className === "string" ? el.className : el.getAttribute("class");
      return el.getAttribute(attr);
    };

    type TLEntryRaw = { batch: number; t: number; face: string; attr: string; old: string | null; live: string | null };

    const obs = new MutationObserver((records) => {
      batch += 1;
      for (const m of records) {
        if (m.type !== "attributes" || !m.attributeName) continue;
        const el = m.target as Element;
        log.push({
          batch,
          t: performance.now(),
          face: faceKey(el),
          attr: m.attributeName,
          old: m.oldValue,
          live: liveValue(el, m.attributeName),
        });
      }
    });

    obs.observe(document.body, {
      attributes: true,
      subtree: true,
      attributeOldValue: true,
      attributeFilter: ["aria-hidden", "style", "class"],
    });

    (window as unknown as { __tb: unknown }).__tb = { obs, log, clear: () => (log.length = 0) };
  });
};

export const clearTimeline = (page: Page): Promise<void> =>
  page.evaluate(() => {
    (window as unknown as { __tb?: { clear(): void } }).__tb?.clear();
  });

export const readTimeline = (page: Page): Promise<TLEntry[]> =>
  page.evaluate(() => (window as unknown as { __tb?: { log: TLEntry[] } }).__tb?.log ?? []);

// ─── Timeline analysis (runs in the test process for good failure messages) ─────

// A face becomes a11y-visible when aria-hidden goes "true" -> absent.
const becameVisible = (e: TLEntry): boolean =>
  e.attr === "aria-hidden" && e.old === "true" && e.live == null;

// A face becomes a11y-hidden when aria-hidden goes absent -> "true".
export const becameHidden = (e: TLEntry): boolean =>
  e.attr === "aria-hidden" && e.old == null && e.live === "true";

// How many times a face was revealed in this timeline. Used to prove a scenario actually
// animated (a no-op move records no reveal, which would make a no-flash assertion vacuous).
export const countReveals = (tl: TLEntry[]): number => tl.filter(becameVisible).length;

// A transition (transform) is (re)established on a face — either via the .turnBoxTransition
// class (DOM regime) or an inline `transition: ... transform ...` declaration (component regime).
const hasTransition = (v: string | null): boolean =>
  /turnBoxTransition/.test(v ?? "") || /transition:[^;]*transform/.test(v ?? "");

const transitionEstablished = (e: TLEntry): boolean => {
  if (e.attr !== "class" && e.attr !== "style") return false;
  return hasTransition(e.live) && !hasTransition(e.old);
};

const transitionRemoved = (e: TLEntry): boolean => {
  if (e.attr !== "class" && e.attr !== "style") return false;
  return hasTransition(e.old) && !hasTransition(e.live);
};

export type BareVisible = { face: string; visibleBatch: number };

// Generalised no-flash invariant across a whole interaction (step / abort / drain / wrap):
// at the moment a face becomes a11y-visible during an animated move, a transition must be
// ACTIVE on it — established in this or an earlier batch and not removed since. If no
// transition is active, a paint can show the face mid-move with no animation (the flash).
// Tolerant of transitions that persist across a continuous multi-step drain (component
// regime) yet still catches a transition that lands a task later than visibility (the
// db5a50f bug). Returns offending occurrences; empty means healthy.
export const bareVisibleViolations = (tl: TLEntry[]): BareVisible[] => {
  const out: BareVisible[] = [];
  for (const e of tl) {
    if (!becameVisible(e)) continue;
    let active = false;
    for (const p of tl) {
      if (p.face !== e.face) continue;
      if (p.batch > e.batch) break; // tl is chronological; later batches can't affect state here
      if (transitionEstablished(p)) active = true;
      else if (transitionRemoved(p)) active = false;
    }
    if (!active) out.push({ face: e.face, visibleBatch: e.batch });
  }
  return out;
};

// ─── Per-frame computed-size sampler ───────────────────────────────────────────
// A different flash class: the container height (axis X) / left (axis Y) animates for
// uneven geometry. If a transition is cleared while the computed value is mid-interpolation,
// the box snaps to its inline target in a single frame. The MutationObserver timeline can't
// see this (it's a compositor value, not an attribute), so we sample getComputedStyle per rAF.
export type SizeSample = { t: number; h: number; left: number };

// Element whose height/left carries the geometry animation, per regime.
export const boxSelector = (regime: "dom" | "component"): string =>
  regime === "component" ? "[data-turnbox-box]" : ".turnBoxContainer";

export const startSizeSampler = async (page: Page, selector: string): Promise<void> => {
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) throw new Error(`size sampler: no element for ${sel}`);
    const w = window as unknown as { __hs?: { stop(): void } };
    w.__hs?.stop();
    const samples: SizeSample[] = [];
    let running = true;
    const tick = () => {
      if (!running) return;
      const cs = getComputedStyle(el);
      samples.push({ t: performance.now(), h: Number.parseFloat(cs.height), left: Number.parseFloat(cs.left) || 0 });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    (window as unknown as { __hs: unknown }).__hs = { samples, stop: () => (running = false) };
  }, selector);
};

export const readSizeSamples = (page: Page): Promise<SizeSample[]> =>
  page.evaluate(() => {
    const w = window as unknown as { __hs?: { stop(): void; samples: SizeSample[] } };
    w.__hs?.stop();
    return w.__hs?.samples ?? [];
  });

// Largest single-frame change in a sampled dimension — a "snap" shows up as one big delta
// against an otherwise smooth (small per-frame) curve. Pairs separated by more than maxDtMs
// are skipped: a stalled rAF under CI load spans several frames of legitimate motion, which
// is not a snap, so counting that gap would be a false positive.
export const maxFrameDelta = (samples: SizeSample[], key: "h" | "left", maxDtMs = 80): number => {
  let m = 0;
  for (let i = 1; i < samples.length; i++) {
    if (samples[i].t - samples[i - 1].t > maxDtMs) continue;
    m = Math.max(m, Math.abs(samples[i][key] - samples[i - 1][key]));
  }
  return m;
};

// ─── Per-frame computed-transform sampler ──────────────────────────────────────
// The no-flash timeline only proves a transition was *present* at reveal. For the compound
// React/Vue path everything commits in one render, so "present" can't distinguish a real
// slide from an instant jump. Calibration confirmed getComputedStyle().transform returns
// INTERPOLATED matrices (~70 distinct across a 600ms move) rather than the endpoint, so we
// sample it per rAF and require the incoming face to actually interpolate.
export type TransformSample = { t: number; key: string };

export const faceSelector = (regime: "dom" | "component", faceNum: number): string =>
  regime === "component" ? `[data-face-index="${faceNum}"]` : `.turnBoxFaceNum${faceNum}`;

// A normalized matrix key is "identity" for none/identity, else rounded matrix numbers.
export const isIdentityKey = (key: string): boolean => key === "identity" || key === "1,0,0,1,0,0";

export const startTransformSampler = async (page: Page, selector: string): Promise<void> => {
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) throw new Error(`transform sampler: no element for ${sel}`);
    const w = window as unknown as { __tf?: { stop(): void } };
    w.__tf?.stop();
    const samples: TransformSample[] = [];
    let running = true;
    const norm = (t: string): string => {
      if (!t || t === "none") return "identity";
      const nums = t.match(/-?\d*\.?\d+(e-?\d+)?/g) ?? [];
      return nums.map((v) => Math.round(Number.parseFloat(v) * 1000) / 1000).join(",");
    };
    const tick = () => {
      if (!running) return;
      samples.push({ t: performance.now(), key: norm(getComputedStyle(el as Element).transform) });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    (window as unknown as { __tf: unknown }).__tf = { samples, stop: () => (running = false) };
  }, selector);
};

export const readTransformSamples = (page: Page): Promise<TransformSample[]> =>
  page.evaluate(() => {
    const w = window as unknown as { __tf?: { stop(): void; samples: TransformSample[] } };
    w.__tf?.stop();
    return w.__tf?.samples ?? [];
  });

export type InterpolationStats = {
  total: number;
  distinct: number;
  intermediate: number; // distinct keys that are neither the first nor the last sample
  first: string;
  last: string;
};

export const interpolationStats = (samples: TransformSample[]): InterpolationStats => {
  const keys = samples.map((s) => s.key);
  const first = keys[0] ?? "identity";
  const last = keys[keys.length - 1] ?? "identity";
  const uniq = [...new Set(keys)];
  return {
    total: keys.length,
    distinct: uniq.length,
    intermediate: uniq.filter((k) => k !== first && k !== last).length,
    first,
    last,
  };
};

// Convenience: jump the story to a resting face via a (non-adjacent = instant) Go button,
// so a scenario can start from an arbitrary face. Waits out the settle timer (duration+delay
// elapses even for instant moves) so the box is fully idle before the scenario begins.
export const settleAt = async (page: Page, face: number): Promise<void> => {
  await page.getByRole("button", { name: new RegExp(`Go ${face}`) }).click();
  await page.waitForTimeout(750);
};
