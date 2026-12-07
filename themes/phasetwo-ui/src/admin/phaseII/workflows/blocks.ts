import type { StepCategory } from "./catalog";

export type PaletteItem =
  | { kind: "event"; id: string }
  | { kind: "schedule" }
  | { kind: "condition"; id: string }
  | { kind: "step"; id: string };

export type InsertMode = "step" | "trigger";

/** Step categories in the order the palette and menus list them, with their title keys. */
export const STEP_GROUPS: [StepCategory, string][] = [
  ["user", "wfbUserSteps"],
  ["client", "wfbClientSteps"],
  ["flow", "wfbFlowControl"],
];
