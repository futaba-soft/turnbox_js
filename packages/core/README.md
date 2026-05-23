# @synpuls/turnbox-core

Core logic package for TURNBOX.js.  
Contains only pure functions with no DOM dependency — use this when building a custom renderer.

For most use cases, prefer `@synpuls/turnbox-dom`, `@synpuls/turnbox-react`, or `@synpuls/turnbox-vue`.

---

## Installation

```bash
npm install @synpuls/turnbox-core
```

---

## Public API

### normalizeOptions(options)

Accepts a `TurnBoxOptions` object and returns a `NormalizedOptions` with all defaults filled in.

```ts
import { normalizeOptions } from "@synpuls/turnbox-core";

const opts = normalizeOptions({ faces: 4, duration: 400 });
```

### calcFaceTransform(currentFace, faceNum, opts)

Calculates the CSS transform values for a given face (`faceNum`) relative to the currently visible face (`currentFace`).

```ts
import { normalizeOptions, calcFaceTransform } from "@synpuls/turnbox-core";

const opts = normalizeOptions({ faces: 4 });
const transform = calcFaceTransform(1, 2, opts);
// { axis: "X", deg: -90, x: 0, y: 45, z: 25, zIndex: 10, transformOrigin: "50% 50%" }
```

To convert the returned `FaceTransform` into a CSS string:

```ts
const cssTransform = `rotate${transform.axis}(${transform.deg}deg) translate3d(${transform.x}px, ${transform.y}px, ${transform.z}px)`;
```

### DEFAULT_SIZE / DEFAULT_HEIGHT

Default box size constants.

```ts
import { DEFAULT_SIZE, DEFAULT_HEIGHT } from "@synpuls/turnbox-core";
// DEFAULT_SIZE = 200  (default width)
// DEFAULT_HEIGHT = 50 (default height)
```

---

## Internal API

`@synpuls/turnbox-core/internal` is a shared internal API used across `@synpuls/turnbox-*` packages.  
It may have breaking changes in minor releases — direct use from outside the monorepo is not recommended.

---

## License

MIT
