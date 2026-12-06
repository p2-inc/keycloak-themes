/**
 * Builds a workflow builder graph in code, the way the palette does when blocks are clicked, so
 * tests can run the builder's own YAML generation without a browser.
 */

import type { Catalog } from "../../src/admin/phaseII/workflows/catalog";
import {
  WORKFLOW_ID,
  emptyStep,
  emptyWorkflow,
  generate,
  mainColumn,
  newId,
  parseCondition,
  rebuildColumn,
  styleEdge,
  walk,
  type Concurrency,
  type KV,
  type WfNode,
} from "../../src/admin/phaseII/workflows/model";

export interface GraphSpec {
  name: string;
  enabled?: boolean;
  concurrency?: Concurrency;
  on?: { event: string; param?: string }[];
  schedule?: { after: string; batchSize?: string };
  if?: string;
  steps: { uses: string; after?: string; params?: Record<string, string>; pairs?: KV[] }[];
}

export function buildGraph(spec: GraphSpec, cat: Catalog) {
  const g = emptyWorkflow();
  let { nodes, edges } = g;
  nodes = nodes.map((n) =>
    n.data.kind === "workflow"
      ? {
          ...n,
          data: {
            ...n.data,
            name: spec.name,
            enabled: spec.enabled ?? true,
            concurrency: spec.concurrency ?? "none",
          },
        }
      : n,
  );
  for (const e of spec.on ?? []) {
    const id = newId("event");
    nodes.push({
      id,
      type: "event",
      position: { x: 0, y: 0 },
      data: { kind: "event", event: e.event, param: e.param ?? "" },
    });
    edges.push(styleEdge({ id: newId("e"), source: id, target: WORKFLOW_ID }));
  }
  if (spec.schedule) {
    const id = newId("schedule");
    nodes.push({
      id,
      type: "schedule",
      position: { x: 0, y: 0 },
      data: { kind: "schedule", after: spec.schedule.after, batchSize: spec.schedule.batchSize ?? "" },
    });
    edges.push(styleEdge({ id: newId("e"), source: id, target: WORKFLOW_ID }));
  }
  if (spec.if) {
    const id = newId("condition");
    nodes.push({ id, type: "condition", position: { x: 0, y: 0 }, data: parseCondition(spec.if) });
    edges = rebuildColumn(edges, [WORKFLOW_ID, id]);
  }
  for (const s of spec.steps) {
    const id = newId("step");
    const data = emptyStep(s.uses, cat);
    data.after = s.after ?? "";
    Object.assign(data.params, s.params ?? {});
    if (s.pairs) data.pairs = s.pairs;
    const node: WfNode = { id, type: "step", position: { x: 0, y: 0 }, data };
    nodes.push(node);
    const column = mainColumn(walk(nodes, edges));
    edges = rebuildColumn(edges, [...column, id]);
  }
  return { nodes, edges };
}

export const generateYaml = (spec: GraphSpec, cat: Catalog) => {
  const g = buildGraph(spec, cat);
  return generate(g.nodes, g.edges, cat);
};
