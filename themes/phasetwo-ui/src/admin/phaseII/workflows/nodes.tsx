import { useContext, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  BaseEdge,
  EdgeLabelRenderer,
  Handle,
  Position,
  getSmoothStepPath,
  type EdgeProps,
  type NodeProps,
} from "reactflow";
import { PlusIcon } from "@patternfly/react-icons";
import { CanvasContext } from "./canvas-context";
import { formatOffset } from "./duration";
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
  draggable?: boolean;
}) {
  const { t } = useTranslation();
  const ctx = useContext(CanvasContext);
  const issue = ctx.issuesFor.get(props.id);
  const cls = [
    "wfb-node",
    `wfb-tone-${props.tone}`,
    props.selected ? "is-selected" : "",
    ctx.hovered === props.id ? "is-hovered" : "",
    ctx.orphan.has(props.id) ? "is-orphan" : "",
    props.draggable && !ctx.readOnly ? "is-draggable" : "",
  ].join(" ");
  return (
    <div className={cls} data-testid={`wfb-node-${props.id}`}>
      {/* The column is linear and laid out for you, so handles are anchors only, not for connecting. */}
      {props.top && <Handle type="target" position={Position.Top} isConnectable={false} />}
      <div className="wfb-node-head">
        <span className="wfb-kicker">{props.kicker}</span>
        {props.badge}
        {issue && issue !== "info" && (
          <span className={`wfb-issue-dot is-${issue}`} title={t("wfbSeeChecks")} />
        )}
      </div>
      <div className="wfb-node-title">{props.title}</div>
      {props.children && <div className="wfb-node-body">{props.children}</div>}
      {props.bottom && <Handle type="source" position={Position.Bottom} isConnectable={false} />}
      {props.loop && (
        <>
          <Handle id="loop-in" type="target" position={Position.Right} className="wfb-loop-handle" isConnectable={false} />
          <Handle id="loop-out" type="source" position={Position.Right} className="wfb-loop-handle" isConnectable={false} />
        </>
      )}
    </div>
  );
}

export function WorkflowNode({ id, data, selected }: NodeProps<AnyData>) {
  const { t } = useTranslation();
  const d = data as WorkflowData;
  return (
    <Shell id={id} selected={selected} tone="workflow" kicker={t("wfbKickerWorkflow")} title={d.name || t("wfbUntitled")} top bottom>
      <div className="wfb-chips">
        <span className={`wfb-chip ${d.enabled ? "is-ok" : "is-off"}`}>
          {d.enabled ? t("wfbEnabled") : t("wfbDisabled")}
        </span>
        {d.concurrency !== "none" && <span className="wfb-chip">{d.concurrency}</span>}
      </div>
    </Shell>
  );
}

export function EventNode({ id, data, selected }: NodeProps<AnyData>) {
  const { t } = useTranslation();
  const d = data as EventData;
  const { catalog } = useContext(CanvasContext);
  const def = catalog.event(d.event);
  return (
    <Shell
      id={id}
      selected={selected}
      tone="event"
      kicker={
        def
          ? t(def.resourceType === "CLIENTS" ? "wfbKickerClientEvent" : "wfbKickerUserEvent")
          : t("wfbKickerUnknownEvent")
      }
      title={def?.label ?? d.event}
      bottom
    >
      <code>{eventExpr(d)}</code>
    </Shell>
  );
}

export function ScheduleNode({ id, data, selected }: NodeProps<AnyData>) {
  const { t } = useTranslation();
  const d = data as ScheduleData;
  return (
    <Shell id={id} selected={selected} tone="schedule" kicker={t("wfbKickerSchedule")} title={t("wfbEvery", { after: d.after || "?" })} bottom>
      {d.batchSize ? t("wfbPerSweep", { count: Number(d.batchSize) || 0 }) : t("wfbNoBatchLimit")}
    </Shell>
  );
}

export function ConditionNode({ id, data, selected }: NodeProps<AnyData>) {
  const { t } = useTranslation();
  const d = data as ConditionData;
  const expr = conditionExpr(d);
  return (
    <Shell id={id} selected={selected} tone="condition" kicker={t("wfbKickerIf")} title={t("wfbOnlyWhen")} top bottom>
      <code>{expr || t("wfbEmpty")}</code>
    </Shell>
  );
}

/** Plain text of a value, for a one-line summary on the card (messages are often HTML). */
const plain = (v: string) =>
  v
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function stepSummary(d: StepData): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(d.params)) {
    const text = plain(v);
    if (!text) continue;
    parts.push(`${k}: ${text.length > 34 ? text.slice(0, 32) + "…" : text}`);
  }
  for (const kv of d.pairs) if (kv.key) parts.push(`${kv.key}: ${kv.value}`);
  return parts.join("\n");
}

export function StepNode({ id, data, selected }: NodeProps<AnyData>) {
  const { t } = useTranslation();
  const d = data as StepData;
  const ctx = useContext(CanvasContext);
  const def = ctx.catalog.step(d.uses);
  const idx = ctx.stepIndex.get(id);
  const offset = ctx.offsetOf.get(id);
  const summary = stepSummary(d);
  return (
    <Shell
      id={id}
      selected={selected}
      tone={def?.tone ?? (def ? "step" : "unknown")}
      kicker={idx !== undefined ? t("wfbStepN", { index: idx }) : t("wfbStepUnconnected")}
      title={def?.label ?? d.uses}
      badge={
        idx !== undefined ? (
          <span className="wfb-after-badge" title={d.after ? t("wfbAfterPrevious", { after: d.after }) : undefined}>
            {offset === undefined ? "?" : formatOffset(offset, t)}
          </span>
        ) : null
      }
      top
      bottom
      loop
      draggable
    >
      {summary && <pre className="wfb-summary">{summary}</pre>}
    </Shell>
  );
}

// ---------- edges ----------

export function FlowEdge(props: EdgeProps) {
  const { t } = useTranslation();
  const ctx = useContext(CanvasContext);
  const [path, lx, ly] = getSmoothStepPath({ ...props, borderRadius: 12 });
  const after = ctx.afterOf.get(props.target);
  const isTrigger = props.target === WORKFLOW_ID && ctx.triggerCount > 1;
  const canInsert = !ctx.readOnly && ctx.insertable.has(props.source) && props.target !== WORKFLOW_ID;
  return (
    <>
      <BaseEdge path={path} markerEnd={props.markerEnd} style={props.style} />
      {(after || isTrigger || canInsert) && (
        <EdgeLabelRenderer>
          <div
            className="wfb-edge-labels"
            style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}
          >
            {(after || isTrigger) && (
              <span className={`wfb-edge-label ${after ? "is-wait" : "is-trigger"}`}>
                {after ? t("wfbWait", { after }) : t("wfbOr")}
              </span>
            )}
            {canInsert && (
              <button
                type="button"
                className="wfb-edge-add nodrag nopan"
                aria-label={t("wfbInsertStepHere")}
                title={t("wfbInsertStepHere")}
                data-testid={`wfb-insert-after-${props.source}`}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  ctx.onInsert(props.source, { x: r.right + 6, y: r.top });
                }}
              >
                <PlusIcon />
              </button>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export function RestartEdge(props: EdgeProps) {
  const { t } = useTranslation();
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
          style={{ transform: `translate(-50%, -50%) translate(${midX}px, ${midY}px)` }}
        >
          {t("wfbRestart")}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
