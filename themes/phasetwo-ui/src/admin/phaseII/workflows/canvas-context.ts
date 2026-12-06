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
});
