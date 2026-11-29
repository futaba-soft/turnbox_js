import type { FaceTransform } from "@futaba-soft/turnbox-core";

export const toTransformString = (ft: FaceTransform): string =>
  `rotate${ft.axis}(${ft.deg}deg) translate3d(${ft.x}px, ${ft.y}px, ${ft.z}px)`;
