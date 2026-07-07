import { currentFaceContractSuite } from "../../../tests/contracts/current-face-contract.js";
import { createVueAdapter } from "./adapters/vue.js";
import { createVueComponentAdapter } from "./adapters/vue-component.js";

currentFaceContractSuite([
  ["Vue", createVueAdapter],
  ["Vue (Component)", createVueComponentAdapter],
]);
