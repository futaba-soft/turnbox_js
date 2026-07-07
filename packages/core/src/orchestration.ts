import type { TurnBoxState, TurnBoxAction, PendingNav } from "./state-machine.js";
import { buildGoStepAction, buildGoInstantAction } from "./state-machine.js";
import type { NormalizedOptions } from "./types.js";
import { resolveTransition } from "./navigation.js";

// ─── resolveNavigation ────────────────────────────────────────────────────────

export type NavigationDecision =
  | { kind: "noop" }
  | { kind: "enqueue"; nav: PendingNav }
  | { kind: "abort" } // caller: abortAnimation(), then call resolveNavigation again
  | { kind: "go"; from: number; to: number; doAnimate: boolean };

export const resolveNavigation = (
  state: TurnBoxState,
  rawTarget: number,
  opts: NormalizedOptions,
  animation: boolean,
): NavigationDecision => {
  if (state.kind !== "idle") {
    const t = resolveTransition(state.displayFace, rawTarget, opts, animation);
    if (t.kind === "noop") return { kind: "noop" };
    const isImmediate = !animation || t.to === state.from;
    if (!isImmediate) return { kind: "enqueue", nav: { face: t.to, animation } };
    return { kind: "abort" };
  }
  const from = state.displayFace;
  const t = resolveTransition(from, rawTarget, opts, animation);
  if (t.kind === "noop") return { kind: "noop" };
  return { kind: "go", from, to: t.to, doAnimate: t.doAnimate };
};

// ─── planNavigation ───────────────────────────────────────────────────────────

// The single reducer action a renderer must dispatch, paired with the effect it must carry out
// with its own scheduler / timer / rAF / WAAPI mechanism. `abort` carries no action: the renderer
// runs its abort cleanup (which includes dispatching ABORT) and then calls planNavigation again.
export type NavigationPlan =
  | { effect: "noop" }
  | { effect: "enqueue"; action: TurnBoxAction }
  | { effect: "abort" }
  | { effect: "animate"; from: number; to: number; action: TurnBoxAction }
  | { effect: "instant"; from: number; to: number; action: TurnBoxAction };

// Centralises the decision → action mapping (GO_STEP vs GO_INSTANT vs ENQUEUE) so the three
// renderers can't drift on it. Abort cleanup, completion timers and queue draining stay
// renderer-specific — this only answers "what to dispatch and what kind of move is this".
export const planNavigation = (
  state: TurnBoxState,
  rawTarget: number,
  opts: NormalizedOptions,
  animation: boolean,
): NavigationPlan => {
  const decision = resolveNavigation(state, rawTarget, opts, animation);
  switch (decision.kind) {
    case "noop":
      return { effect: "noop" };
    case "enqueue":
      return { effect: "enqueue", action: { type: "ENQUEUE", nav: decision.nav } };
    case "abort":
      return { effect: "abort" };
    case "go":
      return decision.doAnimate
        ? {
            effect: "animate",
            from: decision.from,
            to: decision.to,
            action: buildGoStepAction(decision.to, decision.from),
          }
        : {
            effect: "instant",
            from: decision.from,
            to: decision.to,
            action: buildGoInstantAction(decision.to, decision.from),
          };
  }
};

// ─── buildDrainResult ─────────────────────────────────────────────────────────

export type DrainResult = { kind: "empty" } | { kind: "navigate"; nav: PendingNav; enqueue: PendingNav[] };

export const buildDrainResult = (settledFace: number, queue: PendingNav[], opts: NormalizedOptions): DrainResult => {
  for (let i = 0; i < queue.length; i++) {
    // biome-ignore lint/style/noNonNullAssertion: index is within bounds
    const pending = queue[i]!;
    const t = resolveTransition(settledFace, pending.face, opts, pending.animation);
    if (t.kind !== "noop") {
      return { kind: "navigate", nav: pending, enqueue: queue.slice(i + 1) };
    }
  }
  return { kind: "empty" };
};
