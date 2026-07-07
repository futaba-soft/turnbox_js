import { currentFaceContractSuite } from "../../../tests/contracts/current-face-contract.js";
import { createReactAdapter } from "./adapters/react.js";
import { createReactComponentAdapter } from "./adapters/react-component.js";

currentFaceContractSuite([
  ["React", createReactAdapter],
  ["React (Component)", createReactComponentAdapter],
]);
