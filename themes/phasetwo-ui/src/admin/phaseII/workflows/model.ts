import type { Edge, Node } from "reactflow";
import YAML, { isMap, isPair, isScalar, isSeq } from "yaml";
import {
  DURATION_RE,
  PRIVILEGED_STEPS,
  type Catalog,
  type Lookup,
  type Lookups,
} from "./catalog";

// ---------- node data ----------

export type Concurrency = "none" | "restart-in-progress" | "cancel-in-progress";

export interface WorkflowData {
  kind: "workflow";
  name: string;
  enabled: boolean;
  concurrency: Concurrency;
  /** Top-level keys the builder does not edit, written back unchanged. */
  extra: Record<string, unknown>;
}

export interface EventData {
  kind: "event";
  event: string;
  param: string;
}

export interface ScheduleData {
  kind: "schedule";
  after: string;
  batchSize: string;
}

export interface ConditionTerm {
  fn: string;
  param: string;
  negate: boolean;
}

export interface ConditionData {
  kind: "condition";
  op: "and" | "or";
  terms: ConditionTerm[];
  /** When set, the expression is used verbatim (an expression too complex for the builder). */
  raw: string | null;
}

export interface KV {
  key: string;
  value: string;
}

export interface StepData {
  kind: "step";
  uses: string;
  after: string;
  params: Record<string, string>;
  /** Free key/value pairs: set-user-attribute, and keys a step's descriptor does not list. */
  pairs: KV[];
  /** Step keys other than uses/after/with, written back unchanged. */
  extra: Record<string, unknown>;
}

export type AnyData =
  | WorkflowData
  | EventData
  | ScheduleData
  | ConditionData
  | StepData;
export type WfNode = Node<AnyData>;

let seq = 0;
export const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export const WORKFLOW_ID = "workflow";

/** Keys of the representation that the server owns and the builder never writes. */
const READ_ONLY_KEYS = ["id", "state"];
const STEP_READ_ONLY_KEYS = ["id", "scheduled-at", "status"];
/** Plain scalars that a YAML 1.1 parser reads as booleans or null rather than strings. */
const YAML_11_WORDS = /^(y|yes|n|no|on|off|true|false|null|~)$/i;
const TOP_KEYS = ["name", "on", "schedule", "if", "concurrency", "enabled", "steps"];

// ---------- expressions ----------

export const eventExpr = (d: EventData) =>
  d.param.trim() ? `${d.event}(${d.param.trim()})` : d.event;

export const termExpr = (t: ConditionTerm) =>
  `${t.negate ? "not " : ""}${t.param.trim() ? `${t.fn}(${t.param.trim()})` : t.fn}`;

export const conditionExpr = (d: ConditionData) => {
  if (d.raw !== null) return d.raw.trim();
  return d.terms.map(termExpr).join(` ${d.op} `);
};

/** Split an expression on a top-level keyword (outside parentheses). */
export function splitTopLevel(expr: string, word: "and" | "or"): string[] {
  const parts: string[] = [];
  let depth = 0;
  let last = 0;
  const re = new RegExp(`\\s+${word}\\s+`, "y");
  for (let i = 0; i < expr.length; i++) {
    const c = expr[i];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (depth === 0 && /\s/.test(c)) {
      re.lastIndex = i;
      const m = re.exec(expr);
      if (m) {
        parts.push(expr.slice(last, i));
        last = i + m[0].length;
        i = last - 1;
      }
    }
  }
  parts.push(expr.slice(last));
  return parts.map((p) => p.trim());
}

const CALL_RE = /^([a-z][a-z0-9-]*)(?:\((.*)\))?$/;

function parseCall(s: string): { fn: string; param: string } | null {
  const m = CALL_RE.exec(s.trim());
  if (!m) return null;
  if (m[2] !== undefined && /[()]/.test(m[2])) return null;
  return { fn: m[1], param: m[2] ?? "" };
}

export function parseCondition(expr: string): ConditionData {
  const raw: ConditionData = { kind: "condition", op: "and", terms: [], raw: expr };
  for (const op of ["and", "or"] as const) {
    const parts = splitTopLevel(expr, op);
    const other = op === "and" ? "or" : "and";
    if (parts.some((p) => splitTopLevel(p, other).length > 1)) continue;
    const terms: ConditionTerm[] = [];
    for (const p of parts) {
      let s = p;
      let negate = false;
      if (/^not\s+/.test(s)) {
        negate = true;
        s = s.replace(/^not\s+/, "");
      }
      const call = parseCall(s);
      if (!call) return raw;
      terms.push({ fn: call.fn, param: call.param, negate });
    }
    if (parts.length > 1 || op === "or")
      return {
        kind: "condition",
        op: parts.length > 1 ? op : "and",
        terms,
        raw: null,
      };
  }
  return raw;
}

// ---------- graph traversal ----------

export interface ChainResult {
  workflow: WfNode | undefined;
  events: WfNode[];
  schedule: WfNode | undefined;
  condition: WfNode | undefined;
  steps: WfNode[];
  reached: Set<string>;
}

export function walk(nodes: WfNode[], edges: Edge[]): ChainResult {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const workflow = byId.get(WORKFLOW_ID);
  const reached = new Set<string>();
  const res: ChainResult = {
    workflow,
    events: [],
    schedule: undefined,
    condition: undefined,
    steps: [],
    reached,
  };
  if (!workflow) return res;
  reached.add(workflow.id);

  for (const e of edges) {
    if (e.target !== workflow.id) continue;
    const src = byId.get(e.source);
    if (!src) continue;
    if (src.data.kind === "event") {
      res.events.push(src);
      reached.add(src.id);
    } else if (src.data.kind === "schedule" && !res.schedule) {
      res.schedule = src;
      reached.add(src.id);
    }
  }
  res.events.sort((a, b) => a.position.x - b.position.x);

  const nextOf = (id: string) => {
    const e = edges.find((x) => x.source === id && byId.has(x.target));
    return e ? byId.get(e.target) : undefined;
  };

  let cur = nextOf(workflow.id);
  if (cur && cur.data.kind === "condition") {
    res.condition = cur;
    reached.add(cur.id);
    cur = nextOf(cur.id);
  }
  while (cur && cur.data.kind === "step" && !reached.has(cur.id)) {
    res.steps.push(cur);
    reached.add(cur.id);
    cur = nextOf(cur.id);
  }
  return res;
}

// ---------- workflow -> YAML ----------

/** A fix the checks panel offers next to an issue. */
export type IssueAction =
  | "focus-name"
  | "add-trigger"
  | "add-step"
  | "add-condition"
  | "fix-restart";

export interface Issue {
  level: "error" | "warning" | "info";
  /** Message key; the message may use `code` spans. */
  key: string;
  values?: Record<string, string | number>;
  /** Values that are themselves message keys, translated before interpolation. */
  valueKeys?: Record<string, string>;
  /** Text used verbatim instead of a key (a catalog note, already localized). */
  text?: string;
  nodeId?: string;
  action?: IssueAction;
}

export interface YamlResult {
  yaml: string;
  /** 0-based line -> node id */
  lineToNode: Map<number, string>;
  /** node id -> [startLine, endLine] inclusive, 0-based */
  nodeLines: Map<string, [number, number]>;
  issues: Issue[];
  chain: ChainResult;
}

/** The lookup lists hold at most this many entries; a full list may be truncated. */
export const LOOKUP_MAX = 500;

const LOOKUP_KEYS: Record<Lookup, string> = {
  role: "wfbIssueMissingRole",
  group: "wfbIssueMissingGroup",
  idp: "wfbIssueMissingIdp",
  client: "wfbIssueMissingClient",
  "required-action": "wfbIssueMissingRequiredAction",
};

const listValues = (v: string) =>
  v
    .replace(/^\[|\]$/g, "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/** Warn when a value names a role, group, identity provider... that the realm does not have. */
function checkLookup(
  issues: Issue[],
  lookups: Lookups,
  kind: Lookup,
  value: string,
  nodeId: string,
) {
  const known = lookups[kind];
  // unknown when the list did not load or may be cut off; values with expressions are not literal
  if (!known || known.length >= LOOKUP_MAX || /[$*{]/.test(value)) return;
  if (kind === "role" && value.includes("/")) return; // a client role: client/role
  let ok = known.includes(value);
  if (kind === "group") {
    const path = value.startsWith("/") ? value : `/${value}`;
    // only top-level groups are listed, so a subgroup path cannot be checked
    if (path.split("/").length > 2) return;
    ok = known.includes(path);
  }
  if (!ok) issues.push({ level: "warning", key: LOOKUP_KEYS[kind], values: { value }, nodeId });
}

function stepToObject(d: StepData, cat: Catalog): Record<string, unknown> {
  const def = cat.step(d.uses);
  const out: Record<string, unknown> = { uses: d.uses };
  if (d.after.trim()) out.after = d.after.trim();
  const w: Record<string, unknown> = {};
  if (def) {
    for (const p of def.params) {
      if (p.type === "kv") continue;
      const v = (d.params[p.key] ?? "").trim();
      if (!v) continue;
      if (p.type === "number" && /^-?\d+$/.test(v)) w[p.key] = Number(v);
      else if (p.type === "boolean") {
        if (v === "true") w[p.key] = true;
      } else if (p.type === "list") {
        const items = v
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        w[p.key] = items.length > 1 ? items : items[0];
      } else if (p.type === "textarea" && v.includes("\n"))
        w[p.key] = (d.params[p.key] ?? "").replace(/\s+$/, "") + "\n";
      else w[p.key] = v;
    }
  }
  for (const kv of d.pairs) {
    if (kv.key.trim()) w[kv.key.trim()] = kv.value;
  }
  if (Object.keys(w).length) out.with = w;
  return { ...out, ...d.extra };
}

export function generate(
  nodes: WfNode[],
  edges: Edge[],
  cat: Catalog,
  lookups?: Lookups,
): YamlResult {
  const chain = walk(nodes, edges);
  const issues: Issue[] = [];
  const obj: Record<string, unknown> = {};
  const keyOwner: Record<string, string> = {};

  const wf = chain.workflow?.data as WorkflowData | undefined;
  if (wf) {
    obj.name = wf.name;
    keyOwner.name = WORKFLOW_ID;
    if (!wf.name.trim())
      issues.push({
        level: "error",
        key: "wfbIssueNameRequired",
        nodeId: WORKFLOW_ID,
        action: "focus-name",
      });
  }

  if (chain.events.length) {
    obj.on = chain.events.map((n) => eventExpr(n.data as EventData)).join(" or ");
    keyOwner.on = chain.events[0].id;
    for (const n of chain.events) {
      const d = n.data as EventData;
      const def = cat.event(d.event);
      if (!def)
        issues.push({
          level: "error",
          key: "wfbIssueUnknownEvent",
          values: { id: d.event },
          nodeId: n.id,
        });
      else if (lookups && def.argument?.lookup && d.param.trim())
        checkLookup(issues, lookups, def.argument.lookup, d.param.trim(), n.id);
      if (def?.argument?.required && !d.param.trim())
        issues.push({
          level: "warning",
          key: "wfbIssueEventArgument",
          values: { id: d.event, what: def.argument.label.toLowerCase() },
          nodeId: n.id,
        });
    }
  }

  if (chain.schedule) {
    const s = chain.schedule.data as ScheduleData;
    const sched: Record<string, unknown> = {};
    if (s.after.trim()) sched.after = s.after.trim();
    if (s.batchSize.trim())
      sched["batch-size"] = /^\d+$/.test(s.batchSize.trim())
        ? Number(s.batchSize.trim())
        : s.batchSize.trim();
    obj.schedule = sched;
    keyOwner.schedule = chain.schedule.id;
    if (!s.after.trim())
      issues.push({
        level: "warning",
        key: "wfbIssueScheduleNoAfter",
        nodeId: chain.schedule.id,
      });
    else if (!DURATION_RE.test(s.after.trim()))
      issues.push({
        level: "error",
        key: "wfbIssueScheduleBadAfter",
        values: { value: s.after },
        nodeId: chain.schedule.id,
      });
  }

  if (!chain.events.length && !chain.schedule)
    issues.push({
      level: "info",
      key: "wfbIssueNoTrigger",
      nodeId: WORKFLOW_ID,
      action: "add-trigger",
    });

  if (chain.condition) {
    const c = chain.condition.data as ConditionData;
    const expr = conditionExpr(c);
    if (expr) {
      obj.if = expr;
      keyOwner.if = chain.condition.id;
    } else
      issues.push({
        level: "warning",
        key: "wfbIssueEmptyCondition",
        nodeId: chain.condition.id,
      });
    if (c.raw === null)
      for (const t of c.terms) {
        if (!cat.condition(t.fn))
          issues.push({
            level: "error",
            key: "wfbIssueUnknownCondition",
            values: { id: t.fn },
            nodeId: chain.condition.id,
          });
        else if (lookups && cat.condition(t.fn)?.argument?.lookup && t.param.trim())
          checkLookup(issues, lookups, cat.condition(t.fn)!.argument!.lookup!, t.param.trim(), chain.condition.id);
        else if (!t.param.trim() && cat.condition(t.fn)?.argument?.required)
          issues.push({
            level: "warning",
            key: "wfbIssueConditionArgument",
            values: { id: t.fn },
            nodeId: chain.condition.id,
          });
      }
  }

  if (wf && wf.concurrency !== "none") {
    obj.concurrency = { [wf.concurrency]: true };
    keyOwner.concurrency = WORKFLOW_ID;
  }
  if (wf && !wf.enabled) {
    obj.enabled = false;
    keyOwner.enabled = WORKFLOW_ID;
  }

  obj.steps = chain.steps.map((n) => stepToObject(n.data as StepData, cat));
  keyOwner.steps = WORKFLOW_ID;
  if (!chain.steps.length)
    issues.push({
      level: "error",
      key: "wfbIssueNoSteps",
      nodeId: WORKFLOW_ID,
      action: "add-step",
    });

  if (wf) {
    for (const [k, v] of Object.entries(wf.extra)) {
      obj[k] = v;
      keyOwner[k] = WORKFLOW_ID;
    }
  }

  // ----- step-level checks
  chain.steps.forEach((n, i) => {
    const d = n.data as StepData;
    const def = cat.step(d.uses);
    if (!def) {
      issues.push({
        level: "error",
        key: "wfbIssueUnknownStep",
        values: { id: d.uses },
        nodeId: n.id,
      });
      return;
    }
    if (d.after.trim() && !DURATION_RE.test(d.after.trim()))
      issues.push({
        level: "error",
        key: "wfbIssueBadAfter",
        values: { index: i, id: d.uses, value: d.after },
        nodeId: n.id,
      });
    for (const p of def.params) {
      if (!p.required) continue;
      const missing =
        p.type === "kv"
          ? !d.pairs.some((kv) => kv.key.trim())
          : !(d.params[p.key] ?? "").trim();
      if (missing)
        issues.push({
          level: "warning",
          key: "wfbIssueMissingParam",
          values: { index: i, id: d.uses, param: p.type === "kv" ? "attributes" : p.key },
          nodeId: n.id,
        });
    }
    if (d.uses === "restart") {
      const pos = Number(d.params.position || "0");
      if (!Number.isInteger(pos) || pos < 0 || pos >= i)
        issues.push({
          level: "warning",
          key: "wfbIssueRestartPosition",
          values: { position: d.params.position || 0, max: Math.max(0, i - 1) },
          nodeId: n.id,
          action: "fix-restart",
        });
    }
    if (def.note) issues.push({ level: "info", key: "", text: def.note, nodeId: n.id });
    if (lookups)
      for (const p of def.params) {
        if (!p.lookup || p.type === "kv") continue;
        for (const value of listValues(d.params[p.key] ?? ""))
          checkLookup(issues, lookups, p.lookup, value, n.id);
      }
  });

  // ----- resource type consistency
  const evResources = new Set(
    chain.events
      .map((n) => cat.event((n.data as EventData).event)?.resourceType)
      .filter(Boolean),
  );
  const stResources = new Set(
    chain.steps
      .map((n) => cat.step((n.data as StepData).uses))
      .filter((s) => s && s.category !== "flow" && s.resourceTypes.length === 1)
      .map((s) => s!.resourceTypes[0]),
  );
  if (evResources.size > 1)
    issues.push({ level: "warning", key: "wfbIssueMixedTriggers" });
  if (stResources.size > 1)
    issues.push({ level: "error", key: "wfbIssueMixedSteps" });
  else if (
    evResources.size === 1 &&
    stResources.size === 1 &&
    [...evResources][0] !== [...stResources][0]
  )
    issues.push({
      level: "warning",
      key:
        [...evResources][0] === "CLIENTS"
          ? "wfbIssueClientTriggerUserSteps"
          : "wfbIssueUserTriggerClientSteps",
    });

  // ----- documented pitfalls
  if (chain.schedule && !obj.if)
    issues.push({
      level: "warning",
      key: "wfbIssueScheduleNoCondition",
      nodeId: chain.schedule.id,
      action: "add-condition",
    });
  if (chain.condition && /has-user-attribute/.test(String(obj.if ?? ""))) {
    const priv = chain.steps.find((n) =>
      PRIVILEGED_STEPS.includes((n.data as StepData).uses),
    );
    if (priv)
      issues.push({
        level: "info",
        key: "wfbIssueAttributeSecurity",
        values: { step: (priv.data as StepData).uses },
        nodeId: chain.condition.id,
      });
  }

  for (const n of nodes) {
    if (!chain.reached.has(n.id))
      issues.push({
        level: "info",
        key: "wfbIssueUnconnected",
        values: { title: nodeTitle(n, cat) },
        nodeId: n.id,
      });
  }

  // ----- render
  const ordered: Record<string, unknown> = {};
  for (const k of TOP_KEYS) if (k in obj) ordered[k] = obj[k];
  for (const k of Object.keys(obj)) if (!(k in ordered)) ordered[k] = obj[k];
  const doc = new YAML.Document(ordered);
  YAML.visit(doc, {
    Scalar(key, node) {
      // Keycloak reads YAML 1.1 values, where yes, no, on, off... are booleans: quote such
      // strings so they arrive as written. Keys are names, so `on:` itself stays plain.
      if (key !== "key" && typeof node.value === "string" && YAML_11_WORDS.test(node.value))
        node.type = "QUOTE_DOUBLE";
    },
    Seq(_, node, path) {
      // with: lists as [a, b], as the Keycloak docs write them
      const parent = path[path.length - 1];
      if (isPair(parent) && isScalar(parent.key) && parent.key.value !== "steps")
        node.flow = true;
    },
  });
  const yaml = doc.toString({
    lineWidth: 0,
    indentSeq: true,
    flowCollectionPadding: false,
  });

  // ----- map lines <-> nodes using the parsed document's ranges
  const lineToNode = new Map<number, string>();
  const nodeLines = new Map<string, [number, number]>();
  const lineStarts = [0];
  for (let i = 0; i < yaml.length; i++) if (yaml[i] === "\n") lineStarts.push(i + 1);
  const lineOf = (off: number) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= off) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  const mark = (id: string, start: number, end: number) => {
    const a = lineOf(start);
    let b = lineOf(Math.max(start, end - 1));
    if (b > a && yaml[end - 1] === "\n") b = lineOf(end - 2);
    const prev = nodeLines.get(id);
    nodeLines.set(id, prev ? [Math.min(prev[0], a), Math.max(prev[1], b)] : [a, b]);
    for (let l = a; l <= b; l++) lineToNode.set(l, id);
  };
  type Ranged = { range?: [number, number, number] } | null;
  const parsed = YAML.parseDocument(yaml);
  if (isMap(parsed.contents)) {
    for (const pair of parsed.contents.items) {
      const key = isScalar(pair.key) ? String(pair.key.value) : "";
      const k = pair.key as Ranged;
      const v = pair.value as Ranged;
      if (!k?.range) continue;
      const end = v?.range ? v.range[1] : k.range[1];
      if (key === "steps") {
        mark(WORKFLOW_ID, k.range[0], k.range[1]);
        if (isSeq(pair.value))
          pair.value.items.forEach((item, i) => {
            const r = (item as Ranged)?.range;
            if (r && chain.steps[i]) mark(chain.steps[i].id, r[0] - 2, r[1]);
          });
      } else if (key === "on") {
        for (const n of chain.events) mark(n.id, k.range[0], end);
      } else if (keyOwner[key]) mark(keyOwner[key], k.range[0], end);
    }
  }

  return { yaml, lineToNode, nodeLines, issues, chain };
}

export function nodeTitle(n: WfNode, cat: Catalog): string {
  const d = n.data;
  switch (d.kind) {
    case "workflow":
      return "Workflow";
    case "event":
      return cat.event(d.event)?.label ?? d.event;
    case "schedule":
      return "Schedule";
    case "condition":
      return "Condition";
    case "step":
      return cat.step(d.uses)?.label ?? d.uses;
  }
}

// ---------- YAML -> graph ----------

export function emptyStep(uses: string, cat: Catalog): StepData {
  const def = cat.step(uses);
  const params: Record<string, string> = {};
  def?.params.forEach((p) => {
    if (p.type !== "kv") params[p.key] = "";
  });
  if (uses === "restart") params.position = "0";
  return {
    kind: "step",
    uses,
    after: "",
    params,
    pairs: def?.params.some((p) => p.type === "kv") ? [{ key: "", value: "" }] : [],
    extra: {},
  };
}

const str = (v: unknown): string => {
  if (v === null || v === undefined) return "";
  if (Array.isArray(v)) return v.map(str).join(", ");
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
};

const isTrue = (v: unknown) => v === true || v === "true";

export function emptyWorkflow(): { nodes: WfNode[]; edges: Edge[] } {
  return {
    nodes: [
      {
        id: WORKFLOW_ID,
        type: "workflow",
        position: { x: 0, y: 0 },
        deletable: false,
        data: {
          kind: "workflow",
          name: "",
          enabled: true,
          concurrency: "none",
          extra: {},
        },
      },
    ],
    edges: [],
  };
}

/**
 * Build the graph from a workflow definition, as YAML text or as the representation the admin
 * REST API returns (where every scalar may arrive as a string).
 */
export function parseWorkflow(
  input: string | Record<string, unknown>,
  cat: Catalog,
): { nodes: WfNode[]; edges: Edge[] } {
  const raw = (typeof input === "string" ? YAML.parse(input) : input) as
    | Record<string, unknown>
    | null;
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new Error("Expected a YAML mapping with name, on and steps.");
  const nodes: WfNode[] = [];
  const edges: Edge[] = [];
  const pos = { x: 0, y: 0 };

  let concurrency: Concurrency = "none";
  const c = raw.concurrency;
  if (c === "restart-in-progress" || c === "cancel-in-progress") concurrency = c;
  else if (c && typeof c === "object") {
    const cc = c as Record<string, unknown>;
    if (isTrue(cc["restart-in-progress"])) concurrency = "restart-in-progress";
    else if (isTrue(cc["cancel-in-progress"])) concurrency = "cancel-in-progress";
  }
  const extra: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!TOP_KEYS.includes(k) && !READ_ONLY_KEYS.includes(k)) extra[k] = v;
  }
  nodes.push({
    id: WORKFLOW_ID,
    type: "workflow",
    position: pos,
    deletable: false,
    data: {
      kind: "workflow",
      name: str(raw.name),
      enabled: raw.enabled !== false && raw.enabled !== "false",
      concurrency,
      extra,
    },
  });

  if (raw.on !== undefined && raw.on !== null && str(raw.on).trim()) {
    for (const part of splitTopLevel(str(raw.on), "or")) {
      const call = parseCall(part);
      const id = newId("event");
      nodes.push({
        id,
        type: "event",
        position: pos,
        data: {
          kind: "event",
          event: call ? call.fn : part,
          param: call ? call.param : "",
        },
      });
      edges.push({ id: newId("e"), source: id, target: WORKFLOW_ID });
    }
  }

  if (raw.schedule && typeof raw.schedule === "object") {
    const s = raw.schedule as Record<string, unknown>;
    const id = newId("schedule");
    nodes.push({
      id,
      type: "schedule",
      position: pos,
      data: {
        kind: "schedule",
        after: str(s.after),
        batchSize: str(s["batch-size"]),
      },
    });
    edges.push({ id: newId("e"), source: id, target: WORKFLOW_ID });
  }

  let prev = WORKFLOW_ID;
  if (raw.if !== undefined && raw.if !== null && str(raw.if).trim()) {
    const id = newId("condition");
    nodes.push({
      id,
      type: "condition",
      position: pos,
      data: parseCondition(str(raw.if).trim()),
    });
    edges.push({ id: newId("e"), source: prev, target: id });
    prev = id;
  }

  const steps = Array.isArray(raw.steps) ? raw.steps : [];
  for (const s of steps) {
    if (!s || typeof s !== "object") continue;
    const st = s as Record<string, unknown>;
    const uses = str(st.uses);
    const def = cat.step(uses);
    const data = emptyStep(uses, cat);
    data.after = str(st.after);
    data.pairs = [];
    for (const [k, v] of Object.entries(st)) {
      if (!["uses", "after", "with", ...STEP_READ_ONLY_KEYS].includes(k)) data.extra[k] = v;
    }
    const w = (st.with && typeof st.with === "object" ? st.with : {}) as Record<
      string,
      unknown
    >;
    for (const [k, v] of Object.entries(w)) {
      const p = def?.params.find((x) => x.key === k && x.type !== "kv");
      if (p)
        data.params[k] =
          p.type === "textarea" ? str(v).replace(/\n$/, "") : str(v);
      else data.pairs.push({ key: k, value: str(v) });
    }
    const id = newId("step");
    nodes.push({ id, type: "step", position: pos, data });
    edges.push({ id: newId("e"), source: prev, target: id });
    prev = id;
  }
  return { nodes, edges: edges.map(styleEdge) };
}

export const styleEdge = (e: Edge): Edge => ({ ...e, type: "flow" });

// ---------- layout ----------

export const NODE_WIDTH = 248;
/** Vertical space between a block and the next one in the column. */
export const ROW_GAP = 48;
const ROW = 140;

export function layout(nodes: WfNode[], edges: Edge[]): WfNode[] {
  const chain = walk(nodes, edges);
  const posMap = new Map<string, { x: number; y: number }>();
  const top = [...chain.events, ...(chain.schedule ? [chain.schedule] : [])];
  top.forEach((n, i) =>
    posMap.set(n.id, { x: (i - (top.length - 1) / 2) * (NODE_WIDTH + 24), y: 0 }),
  );
  // Space the column by each block's rendered height when React Flow has measured it, so tall
  // blocks (a step with a long message) never overlap the next one.
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const advance = (id: string | undefined) => {
    const h = id ? byId.get(id)?.height : undefined;
    return h ? Math.max(ROW, h + ROW_GAP) : ROW;
  };
  const topH = Math.max(0, ...top.map((n) => byId.get(n.id)?.height ?? 0));
  let y = top.length ? (topH ? Math.max(ROW, topH + ROW_GAP) : ROW) : 0;
  posMap.set(WORKFLOW_ID, { x: 0, y });
  let prev: string = WORKFLOW_ID;
  if (chain.condition) {
    y += advance(prev);
    posMap.set(chain.condition.id, { x: 0, y });
    prev = chain.condition.id;
  }
  for (const s of chain.steps) {
    y += advance(prev);
    posMap.set(s.id, { x: 0, y });
    prev = s.id;
  }
  let oy = 0;
  for (const n of nodes) {
    if (!posMap.has(n.id)) {
      posMap.set(n.id, { x: NODE_WIDTH * 1.8, y: oy });
      oy += ROW * 0.8;
    }
  }
  return nodes.map((n) => ({
    ...n,
    // the column is laid out automatically; steps can be dragged to reorder them
    draggable: n.data.kind === "step",
    position: {
      x: posMap.get(n.id)!.x - NODE_WIDTH / 2,
      y: posMap.get(n.id)!.y,
    },
  }));
}

// ---------- chain editing helpers ----------

/** Ordered ids of the main column: workflow, [condition], steps... */
export function mainColumn(c: ChainResult): string[] {
  return [
    WORKFLOW_ID,
    ...(c.condition ? [c.condition.id] : []),
    ...c.steps.map((s) => s.id),
  ];
}

/** Replace the main column's chain edges so they follow `column` in order. Trigger edges are kept. */
export function rebuildColumn(edges: Edge[], column: string[]): Edge[] {
  const set = new Set(column);
  const kept = edges.filter((e) => !set.has(e.source));
  const fresh: Edge[] = [];
  for (let i = 0; i < column.length - 1; i++)
    fresh.push(styleEdge({ id: newId("e"), source: column[i], target: column[i + 1] }));
  return [...kept, ...fresh];
}
