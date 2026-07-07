import { currentFaceContractSuite } from "../../../tests/contracts/current-face-contract.js";
import { createDomAdapter } from "./adapters/dom.js";

// jQuery is intentionally excluded — the legacy reference keeps committed getCurrentFace semantics.
currentFaceContractSuite([["DOM", createDomAdapter]]);
