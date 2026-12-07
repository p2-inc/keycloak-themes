import { createContext } from "react";
import { makeCatalog, type Catalog } from "./catalog";

export interface CanvasCtx {
  catalog: Catalog;
  stepIndex: Map<string, number>;
  afterOf: Map<string, string>;
  hovered: string | null;
  orphan: Set<string>;
  issuesFor: Map<string, "error" | "warning" | "info">;
  triggerCount: number;
  /** Offset from the trigger, per step id, in ms (undefined when a delay is unreadable). */
  offsetOf: Map<string, number | undefined>;
  /** Column node ids after which a step can be inserted from a "+" on the arrow. */
  insertable: Set<string>;
  readOnly: boolean;
  /** Open the insert menu for a step after `afterId`, at a point in client coordinates. */
  onInsert: (afterId: string, at: { x: number; y: number }) => void;
}

export const CanvasContext = createContext<CanvasCtx>({
  catalog: makeCatalog(
    { events: [], conditions: [], steps: [], requiredActions: [] },
    "serverinfo",
  ),
  stepIndex: new Map(),
  afterOf: new Map(),
  hovered: null,
  orphan: new Set(),
  issuesFor: new Map(),
  triggerCount: 0,
  offsetOf: new Map(),
  insertable: new Set(),
  readOnly: true,
  onInsert: () => {},
});
