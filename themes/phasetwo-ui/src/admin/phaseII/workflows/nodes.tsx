import { useContext, type ReactNode } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  Handle,
  Position,
  getSmoothStepPath,
  type EdgeProps,
  type NodeProps,
} from "reactflow";
import { resourceLabel } from "./catalog";
import { CanvasContext } from "./canvas-context";
import {
  conditionExpr,
  eventExpr,
  WORKFLOW_ID,
  type AnyData,
  type ConditionData,
  type EventData,
  type ScheduleData,
  type StepData,
  type WorkflowData,
} from "./model";

function Shell(props: {
  id: string;
  selected: boolean;
  tone: string;
  kicker: string;
  title: string;
  children?: ReactNode;
  badge?: ReactNode;
  top?: boolean;
  bottom?: boolean;
  loop?: boolean;
}) {
  const ctx = useContext(CanvasContext);
  const issue = ctx.issuesFor.get(props.id);
  const cls = [
    "wfb-node",
    `wfb-tone-${props.tone}`,
    props.selected ? "is-selected" : "",
    ctx.hovered === props.id ? "is-hovered" : "",
    ctx.orphan.has(props.id) ? "is-orphan" : "",
  ].join(" ");
  return (
    <div className={cls} data-testid={`wfb-node-${props.id}`}>
      {props.top && <Handle type="target" position={Position.Top} />}
      <div className="wfb-node-head">
        <span className="wfb-kicker">{props.kicker}</span>
        {props.badge}
        {issue && issue !== "info" && (
          <span
            className={`wfb-issue-dot is-${issue}`}
            title="See the checks below the YAML"
          />
        )}
      </div>
      <div className="wfb-node-title">{props.title}</div>
      {props.children && <div className="wfb-node-body">{props.children}</div>}
      {props.bottom && <Handle type="source" position={Position.Bottom} />}
      {props.loop && (
        <>
          <Handle
            id="loop-in"
            type="target"
            position={Position.Right}
            className="wfb-loop-handle"
            isConnectable={false}
          />
          <Handle
            id="loop-out"
            type="source"
            position={Position.Right}
            className="wfb-loop-handle"
            isConnectable={false}
          />
        </>
      )}
    </div>
  );
}

export function WorkflowNode({ id, data, selected }: NodeProps<AnyData>) {
  const d = data as WorkflowData;
  return (
    <Shell
      id={id}
      selected={selected}
      tone="workflow"
      kicker="Workflow"
      title={d.name || "Untitled workflow"}
      top
      bottom
    >
      <div className="wfb-chips">
        <span className={`wfb-chip ${d.enabled ? "is-ok" : "is-off"}`}>
          {d.enabled ? "enabled" : "disabled"}
        </span>
        {d.concurrency !== "none" && <span className="wfb-chip">{d.concurrency}</span>}
      </div>
    </Shell>
  );
}

export function EventNode({ id, data, selected }: NodeProps<AnyData>) {
  const d = data as EventData;
  const { catalog } = useContext(CanvasContext);
  const def = catalog.event(d.event);
  return (
    <Shell
      id={id}
      selected={selected}
      tone="event"
      kicker={`on · ${def ? resourceLabel(def.resourceType) : "unknown"} event`}
      title={def?.label ?? d.event}
      bottom
    >
      <code>{eventExpr(d)}</code>
    </Shell>
  );
}

export function ScheduleNode({ id, data, selected }: NodeProps<AnyData>) {
  const d = data as ScheduleData;
  return (
    <Shell
      id={id}
      selected={selected}
      tone="schedule"
      kicker="schedule"
      title={`Every ${d.after || "?"}`}
      bottom
    >
      {d.batchSize ? `up to ${d.batchSize} per sweep` : "no batch limit"}
    </Shell>
  );
}

export function ConditionNode({ id, data, selected }: NodeProps<AnyData>) {
  const d = data as ConditionData;
  const expr = conditionExpr(d);
  return (
    <Shell
      id={id}
      selected={selected}
      tone="condition"
      kicker="if"
      title="Only when…"
      top
      bottom
    >
      <code>{expr || "(empty)"}</code>
    </Shell>
  );
}

function stepSummary(d: StepData): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(d.params)) {
    if (!v.trim()) continue;
    const short = v.split("\n")[0];
    parts.push(`${k}: ${short.length > 34 ? short.slice(0, 32) + "…" : short}`);
  }
  for (const kv of d.pairs) if (kv.key) parts.push(`${kv.key}: ${kv.value}`);
  return parts.join("\n");
}

export function StepNode({ id, data, selected }: NodeProps<AnyData>) {
  const d = data as StepData;
  const ctx = useContext(CanvasContext);
  const def = ctx.catalog.step(d.uses);
  const idx = ctx.stepIndex.get(id);
  const summary = stepSummary(d);
  return (
    <Shell
      id={id}
      selected={selected}
      tone={def?.tone ?? (def ? "step" : "unknown")}
      kicker={idx !== undefined ? `step ${idx}` : "step · unconnected"}
      title={def?.label ?? d.uses}
      badge={d.after ? <span className="wfb-after-badge">after {d.after}</span> : null}
      top
      bottom
      loop
    >
      <code className="wfb-uses">{d.uses}</code>
      {summary && <pre className="wfb-summary">{summary}</pre>}
    </Shell>
  );
}

// ---------- edges ----------

export function FlowEdge(props: EdgeProps) {
  const ctx = useContext(CanvasContext);
  const [path, lx, ly] = getSmoothStepPath({ ...props, borderRadius: 12 });
  const after = ctx.afterOf.get(props.target);
  const isTrigger = props.target === WORKFLOW_ID && ctx.triggerCount > 1;
  return (
    <>
      <BaseEdge path={path} markerEnd={props.markerEnd} style={props.style} />
      {(after || isTrigger) && (
        <EdgeLabelRenderer>
          <div
            className={`wfb-edge-label ${after ? "is-wait" : "is-trigger"}`}
            style={{
              transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)`,
            }}
          >
            {after ? `wait ${after}` : "or"}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export function RestartEdge(props: EdgeProps) {
  const { sourceX, sourceY, targetX, targetY } = props;
  const off = 70 + Math.min(120, Math.abs(sourceY - targetY) * 0.15);
  const path = `M ${sourceX},${sourceY} C ${sourceX + off},${sourceY} ${targetX + off},${targetY} ${targetX},${targetY}`;
  const midX = Math.max(sourceX, targetX) + off * 0.75;
  const midY = (sourceY + targetY) / 2;
  return (
    <>
      <BaseEdge path={path} markerEnd={props.markerEnd} style={props.style} />
      <EdgeLabelRenderer>
        <div
          className="wfb-edge-label is-restart"
          style={{
            transform: `translate(-50%, -50%) translate(${midX}px, ${midY}px)`,
          }}
        >
          restart
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
