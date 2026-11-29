// Re-exports from @futaba-soft/turnbox-core/internal — state machine now lives in core.
export type {
  AnimationPhase,
  PendingNav,
  IdleState,
  SettlingState,
  AnimatingState,
  TurnBoxState,
  TurnBoxAction,
} from "@futaba-soft/turnbox-core/internal";
export {
  INITIAL_STATE,
  reducer,
  toPhase,
  buildGoStepAction,
  buildGoInstantAction,
} from "@futaba-soft/turnbox-core/internal";
