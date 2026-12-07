import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import ReactFlow, {
  Background,
  Controls,
  EdgeLabelRenderer,
  MarkerType,
  MiniMap,
  NodeToolbar,
  Panel,
  Position,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Edge,
  type Node,
  type NodeChange,
} from "reactflow";
import "reactflow/dist/style.css";
import {
  Button,
  Dropdown,
  DropdownItem,
  DropdownList,
  MenuToggle,
  Modal,
  ModalVariant,
  Switch,
  TextInput,
  Tooltip,
} from "@patternfly/react-core";
import {
  LightbulbIcon,
  MinusIcon,
  OutlinedQuestionCircleIcon,
  PlusIcon,
  RedoIcon,
  SearchIcon,
  TimesIcon,
  UndoIcon,
} from "@patternfly/react-icons";
import type { Catalog, Lookups, StepCategory } from "./catalog";
import { CanvasContext, type CanvasCtx } from "./canvas-context";
import { DAY_MS, durationMs, stepTimings } from "./duration";
import { EXAMPLES, type WorkflowExample } from "./examples";
import { edgeTypes, nodeTypes } from "./flow-types";
import { useHistory, type Snapshot } from "./history";
import { STEP_GROUPS, type InsertMode, type PaletteItem } from "./blocks";
import { InsertMenu } from "./InsertMenu";
import { Inspector, type InspectorTiming } from "./Inspector";
import {
  NODE_WIDTH,
  WORKFLOW_ID,
  emptyStep,
  generate,
  layout,
  mainColumn,
  newId,
  parseWorkflow,
  rebuildColumn,
  styleEdge,
  walk,
  type AnyData,
  type ConditionData,
  type IssueAction,
  type WfNode,
  type WorkflowData,
  type YamlResult,
} from "./model";
import { YamlPane } from "./YamlPane";
import "./workflow-builder.css";

export type { PaletteItem } from "./blocks";

const DND_TYPE = "application/x-kc-workflow";

export interface WorkflowGraph {
  nodes: WfNode[];
  edges: Edge[];
}

export interface WorkflowBuilderProps {
  catalog: Catalog;
  lookups: Lookups;
  initial: WorkflowGraph;
  readOnly?: boolean;
  /** Offer the Examples menu. Off when editing a stored workflow, where an example would replace it. */
  allowExamples?: boolean;
  /** The realm, for sample values in notification previews. */
  realm?: string;
  onChange: (result: YamlResult) => void;
}

const marker = { type: MarkerType.ArrowClosed, width: 16, height: 16 };

const INSPECTOR_WIDTH = 340;
const INSPECTOR_WIDE = 600;
const INSPECTOR_GAP = 16;
const INSPECTOR_MAX_HEIGHT = 560;
const CANVAS_PAD = 12;
const NODE_PEEK = 100; // how much of the selected block stays visible beside a wide inspector
const NARROW = 1180; // below this the YAML pane becomes a drawer over the canvas

const YAML_WIDTH_KEY = "wfb.yamlWidth";
const YAML_COLLAPSED_KEY = "wfb.yamlCollapsed";
const YAML_MIN = 280;
const YAML_DEFAULT = 400;
const MINIMAP_KEY = "wfb.minimap";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? "⌘" : "Ctrl+";

function readPref(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writePref(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // preferences are a convenience; ignore blocked storage
  }
}

const matches = (q: string, ...fields: (string | undefined)[]) =>
  !q || fields.some((f) => f?.toLowerCase().includes(q));

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

const hasContent = (nodes: WfNode[]) =>
  nodes.some((n) => n.data.kind !== "workflow") ||
  !!(nodes.find((n) => n.id === WORKFLOW_ID)?.data as WorkflowData | undefined)?.name.trim();

type Toast = { msg: string; undo?: boolean };

function Builder(props: WorkflowBuilderProps) {
  const { t } = useTranslation();
  const { catalog, lookups, readOnly } = props;
  const [init] = useState(() => ({
    nodes: layout(props.initial.nodes, props.initial.edges),
    edges: props.initial.edges,
  }));
  const [nodes, setNodes, onNodesChangeBase] = useNodesState<AnyData>(init.nodes);
  const [edges, setEdges] = useEdgesState(init.edges);
  const [hovered, setHovered] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [query, setQuery] = useState("");
  const [examplesOpen, setExamplesOpen] = useState(false);
  const [pendingExample, setPendingExample] = useState<WorkflowExample | null>(null);
  const [insert, setInsert] = useState<{
    mode: InsertMode;
    after?: string;
    at: { x: number; y: number };
  } | null>(null);
  const [inspectorWide, setInspectorWide] = useState(false);
  const [canvasSize, setCanvasSize] = useState({ width: 900, height: 640 });
  const [hostWidth, setHostWidth] = useState(1400);
  const [minimapOpen, setMinimapOpen] = useState(() => readPref(MINIMAP_KEY) === "open");
  const [yamlWidth, setYamlWidth] = useState(() => {
    const v = Number(readPref(YAML_WIDTH_KEY));
    return v >= YAML_MIN ? v : YAML_DEFAULT;
  });
  const [yamlCollapsed, setYamlCollapsed] = useState(() => {
    const pref = readPref(YAML_COLLAPSED_KEY);
    return pref === null ? window.innerWidth < NARROW + 300 : pref === "true";
  });
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const rf = useReactFlow<AnyData>();
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  useLayoutEffect(() => {
    nodesRef.current = nodes;
    edgesRef.current = edges;
  }, [nodes, edges]);

  const gen = useMemo(
    () => generate(nodes, edges, catalog, lookups),
    [nodes, edges, catalog, lookups],
  );
  const selected = nodes.find((n) => n.selected) ?? null;
  const wf = nodes.find((n) => n.id === WORKFLOW_ID)?.data as WorkflowData | undefined;
  const narrow = hostWidth < NARROW;

  const { onChange } = props;
  useEffect(() => onChange(gen), [gen, onChange]);

  const flash = useCallback((msg: string, undo = false) => {
    window.clearTimeout(toastTimer.current);
    setToast({ msg, undo });
    toastTimer.current = window.setTimeout(() => setToast(null), undo ? 6000 : 2500);
  }, []);

  // ---------- history ----------
  const snapshot = useMemo<Snapshot>(() => ({ nodes, edges }), [nodes, edges]);
  const restore = useCallback(
    (s: Snapshot) => {
      setNodes(layout(s.nodes.map((n) => ({ ...n, selected: false })), s.edges));
      setEdges(s.edges);
    },
    [setNodes, setEdges],
  );
  const history = useHistory(snapshot, restore);

  // ---------- sizes ----------
  useEffect(() => {
    const el = canvasRef.current;
    const host = hostRef.current;
    if (!el || !host) return;
    const ro = new ResizeObserver(() => {
      setCanvasSize({ width: el.clientWidth, height: el.clientHeight });
      setHostWidth(host.clientWidth);
    });
    ro.observe(el);
    ro.observe(host);
    return () => ro.disconnect();
  }, []);

  const fit = useCallback(
    (delay = 150) =>
      window.setTimeout(() => rf.fitView({ padding: 0.15, maxZoom: 0.9, duration: 250 }), delay),
    [rf],
  );

  // Fit once on load. Later edits leave the view where the user put it.
  useEffect(() => {
    const id = fit(80);
    return () => window.clearTimeout(id);
  }, [fit]);

  // ---------- derived canvas state ----------
  const timings = useMemo(
    () => stepTimings(gen.chain.steps.map((s) => (s.data.kind === "step" ? s.data.after : ""))),
    [gen],
  );
  const stepsCategory = useMemo(() => {
    const cats = new Set(
      gen.chain.steps
        .map((s) => (s.data.kind === "step" ? catalog.step(s.data.uses)?.category : undefined))
        .filter((c): c is StepCategory => c === "user" || c === "client"),
    );
    return cats.size === 1 ? [...cats][0] : undefined;
  }, [gen, catalog]);
  const blocked: StepCategory | undefined =
    stepsCategory === "user" ? "client" : stepsCategory === "client" ? "user" : undefined;

  const openInsertAt = useCallback(
    (mode: InsertMode, client: { x: number; y: number }, after?: string) => {
      const box = canvasRef.current?.getBoundingClientRect();
      if (!box) return;
      const w = 300;
      const h = 360;
      setInsert({
        mode,
        after,
        at: {
          x: Math.max(8, Math.min(client.x - box.left, box.width - w - 8)),
          y: Math.max(8, Math.min(client.y - box.top, box.height - h - 8)),
        },
      });
    },
    [],
  );

  const ctx: CanvasCtx = useMemo(() => {
    const stepIndex = new Map(gen.chain.steps.map((s, i) => [s.id, i]));
    const afterOf = new Map<string, string>();
    for (const n of nodes)
      if (n.data.kind === "step" && n.data.after.trim()) afterOf.set(n.id, n.data.after.trim());
    const orphan = new Set(nodes.filter((n) => !gen.chain.reached.has(n.id)).map((n) => n.id));
    const issuesFor = new Map<string, "error" | "warning" | "info">();
    const rank = { error: 3, warning: 2, info: 1 };
    for (const i of gen.issues) {
      if (!i.nodeId) continue;
      const prev = issuesFor.get(i.nodeId);
      if (!prev || rank[i.level] > rank[prev]) issuesFor.set(i.nodeId, i.level);
    }
    const offsetOf = new Map(
      gen.chain.steps.map((s, i) => [s.id, timings[i].unknown ? undefined : timings[i].ms]),
    );
    return {
      catalog,
      stepIndex,
      afterOf,
      hovered,
      orphan,
      issuesFor,
      triggerCount: gen.chain.events.length + (gen.chain.schedule ? 1 : 0),
      offsetOf,
      insertable: new Set(mainColumn(gen.chain)),
      readOnly: !!readOnly,
      onInsert: (afterId, at) => openInsertAt("step", at, afterId),
    };
  }, [gen, nodes, hovered, catalog, timings, readOnly, openInsertAt]);

  const displayEdges = useMemo(() => {
    const out: Edge[] = edges.map((e) => ({ ...e, markerEnd: marker, focusable: false }));
    gen.chain.steps.forEach((s, i) => {
      if (s.data.kind !== "step" || s.data.uses !== "restart") return;
      const pos = Number(s.data.params.position || "0");
      const target = gen.chain.steps[pos];
      if (!target || pos >= i) return;
      out.push({
        id: `restart-${s.id}`,
        source: s.id,
        sourceHandle: "loop-out",
        target: target.id,
        targetHandle: "loop-in",
        type: "restart",
        className: "wfb-restart-edge",
        deletable: false,
        focusable: false,
        markerEnd: marker,
      });
    });
    return out;
  }, [edges, gen]);

  // ---------- graph operations ----------
  const apply = useCallback(
    (nextNodes: WfNode[], nextEdges: Edge[], select?: string) => {
      // keep each restart step pointing at the same target step when the chain changes
      const before = walk(nodesRef.current, edgesRef.current).steps;
      const after = walk(nextNodes, nextEdges).steps;
      const newIndex = new Map(after.map((s, i) => [s.id, i]));
      const retarget = new Map<string, string>();
      for (const s of before) {
        if (s.data.kind !== "step" || s.data.uses !== "restart") continue;
        const target = before[Number(s.data.params.position || "0")];
        const ni = target ? newIndex.get(target.id) : undefined;
        if (ni !== undefined && String(ni) !== s.data.params.position) retarget.set(s.id, String(ni));
      }
      if (retarget.size)
        nextNodes = nextNodes.map((n) =>
          retarget.has(n.id) && n.data.kind === "step"
            ? { ...n, data: { ...n.data, params: { ...n.data.params, position: retarget.get(n.id)! } } }
            : n,
        );
      const laid = layout(nextNodes, nextEdges);
      setNodes(select ? laid.map((n) => ({ ...n, selected: n.id === select })) : laid);
      setEdges(nextEdges);
    },
    [setNodes, setEdges],
  );

  const loadYaml = useCallback(
    (text: string) => {
      const g = parseWorkflow(text, catalog);
      setNodes(layout(g.nodes, g.edges));
      setEdges(g.edges);
      fit();
    },
    [catalog, setNodes, setEdges, fit],
  );

  /** Where a step dropped at flow y goes in the column: after the last block above it. */
  const afterForY = useCallback((y: number): string => {
    const chain = walk(nodesRef.current, edgesRef.current);
    const column = mainColumn(chain);
    let after = column[chain.condition ? 1 : 0];
    for (const s of chain.steps) {
      const mid = s.position.y + (s.height ?? 100) / 2;
      if (mid < y) after = s.id;
    }
    return after;
  }, []);

  const addItem = useCallback(
    (item: PaletteItem, opts: { after?: string } = {}) => {
      if (readOnly) return;
      const cur = nodesRef.current;
      const curEdges = edgesRef.current;
      const chain = walk(cur, curEdges);
      const column = mainColumn(chain);
      if (item.kind === "event") {
        const id = newId("event");
        apply(
          [...cur, { id, type: "event", position: { x: 0, y: 0 }, data: { kind: "event", event: item.id, param: "" } }],
          [...curEdges, styleEdge({ id: newId("e"), source: id, target: WORKFLOW_ID })],
          id,
        );
        return;
      }
      if (item.kind === "schedule") {
        if (chain.schedule) {
          apply(cur, curEdges, chain.schedule.id);
          flash(t("wfbOneSchedule"));
          return;
        }
        const id = newId("schedule");
        apply(
          [...cur, { id, type: "schedule", position: { x: 0, y: 0 }, data: { kind: "schedule", after: "1d", batchSize: "100" } }],
          [...curEdges, styleEdge({ id: newId("e"), source: id, target: WORKFLOW_ID })],
          id,
        );
        return;
      }
      if (item.kind === "condition") {
        const term = { fn: item.id, param: "", negate: false };
        if (chain.condition) {
          const c = chain.condition;
          const d = c.data as ConditionData;
          const data: ConditionData =
            d.raw !== null ? { ...d, raw: `${d.raw} and ${item.id}()` } : { ...d, terms: [...d.terms, term] };
          apply(cur.map((n) => (n.id === c.id ? { ...n, data } : n)), curEdges, c.id);
          return;
        }
        const id = newId("condition");
        const col = [WORKFLOW_ID, id, ...column.slice(1)];
        apply(
          [...cur, { id, type: "condition", position: { x: 0, y: 0 }, data: { kind: "condition", op: "and", terms: [term], raw: null } }],
          rebuildColumn(curEdges, col),
          id,
        );
        return;
      }
      const def = catalog.step(item.id);
      if (def && blocked && def.category === blocked) {
        flash(t("wfbCannotMixSteps"));
        return;
      }
      const id = newId("step");
      const data = emptyStep(item.id, catalog);
      const sel = cur.find((n) => n.selected);
      const afterId =
        opts.after && column.includes(opts.after)
          ? opts.after
          : sel && column.includes(sel.id) && sel.data.kind === "step"
            ? sel.id
            : column[column.length - 1];
      const at = column.indexOf(afterId) + 1;
      const col = [...column.slice(0, at), id, ...column.slice(at)];
      apply([...cur, { id, type: "step", position: { x: 0, y: 0 }, data }], rebuildColumn(curEdges, col), id);
    },
    [apply, catalog, readOnly, flash, blocked, t],
  );

  const deleteNodes = useCallback(
    (ids: string[]) => {
      const del = new Set(ids.filter((id) => id !== WORKFLOW_ID));
      if (!del.size) return;
      const chain = walk(nodesRef.current, edgesRef.current);
      const column = mainColumn(chain);
      const remaining = nodesRef.current.filter((n) => !del.has(n.id));
      let nextEdges = edgesRef.current.filter((e) => !del.has(e.source) && !del.has(e.target));
      if (column.some((id) => del.has(id)))
        nextEdges = rebuildColumn(nextEdges, column.filter((id) => !del.has(id)));
      apply(remaining, nextEdges);
      flash(t("wfbDeleted", { count: del.size }), true);
    },
    [apply, flash, t],
  );

  const moveStep = useCallback(
    (id: string, dir: -1 | 1) => {
      const chain = walk(nodesRef.current, edgesRef.current);
      const column = mainColumn(chain);
      const i = column.indexOf(id);
      const firstStep = column.length - chain.steps.length;
      const j = i + dir;
      if (i < firstStep || j < firstStep || j >= column.length) return;
      [column[i], column[j]] = [column[j], column[i]];
      apply(nodesRef.current, rebuildColumn(edgesRef.current, column), id);
    },
    [apply],
  );

  const updateData = useCallback(
    (id: string, data: AnyData) => setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, data } : n))),
    [setNodes],
  );

  const updateWorkflow = (patch: Partial<WorkflowData>) => {
    if (wf) updateData(WORKFLOW_ID, { ...wf, ...patch });
  };

  const selectNode = useCallback(
    (id: string) => setNodes((ns) => ns.map((n) => ({ ...n, selected: n.id === id }))),
    [setNodes],
  );

  const closeInspector = useCallback(
    () => setNodes((ns) => ns.map((n) => (n.selected ? { ...n, selected: false } : n))),
    [setNodes],
  );

  // Keyboard deletion goes through deleteNodes, which keeps the chain connected.
  const onNodesChange = useCallback(
    (changes: NodeChange[]) => {
      const removed = changes.filter((c) => c.type === "remove").map((c) => (c as { id: string }).id);
      const rest = changes.filter((c) => c.type !== "remove");
      if (rest.length) onNodesChangeBase(rest);
      if (removed.length && !readOnly) deleteNodes(removed);
    },
    [onNodesChangeBase, deleteNodes, readOnly],
  );

  // The column's edges follow from the order of its blocks, so they are never edited directly.
  const onEdgesChange = useCallback(() => {}, []);

  /** Dropping a dragged step reorders the column by height on the canvas, then snaps it back in line. */
  const onNodeDragStop = useCallback(
    (_: unknown, node: Node<AnyData>) => {
      if (node.data.kind !== "step") return;
      const chain = walk(nodesRef.current, edgesRef.current);
      if (!chain.steps.some((s) => s.id === node.id)) return;
      const mid = (n: WfNode) => n.position.y + (n.height ?? 100) / 2;
      const steps = chain.steps
        .map((s) => (s.id === node.id ? { ...s, position: node.position } : s))
        .sort((a, b) => mid(a) - mid(b));
      const column = [WORKFLOW_ID, ...(chain.condition ? [chain.condition.id] : []), ...steps.map((s) => s.id)];
      apply(nodesRef.current, rebuildColumn(edgesRef.current, column), node.id);
    },
    [apply],
  );

  // ---------- drag and drop from the palette ----------
  const onDrop = useCallback(
    (e: DragEvent) => {
      e.preventDefault();
      const raw = e.dataTransfer.getData(DND_TYPE);
      if (!raw) return;
      const item = JSON.parse(raw) as PaletteItem;
      const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
      addItem(item, item.kind === "step" ? { after: afterForY(p.y) } : {});
    },
    [rf, addItem, afterForY],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(gen.yaml);
      flash(t("wfbYamlCopied"));
    } catch {
      flash(t("wfbCopyBlocked"));
    }
  };

  // ---------- examples ----------
  const loadExample = (ex: WorkflowExample) => {
    try {
      loadYaml(ex.yaml);
      flash(t("wfbExampleLoaded", { title: t(ex.titleKey) }), true);
    } catch (err) {
      flash((err as Error).message);
    }
  };
  const pickExample = (ex: WorkflowExample) => {
    setExamplesOpen(false);
    if (hasContent(nodesRef.current)) setPendingExample(ex);
    else loadExample(ex);
  };

  // ---------- keyboard ----------
  const inspecting = !!selected && !readOnly;
  useEffect(() => {
    if (readOnly) return;
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && !isTyping(e.target)) {
        const k = e.key.toLowerCase();
        if (k === "z" && !e.shiftKey) {
          e.preventDefault();
          history.undo();
        } else if ((k === "z" && e.shiftKey) || k === "y") {
          e.preventDefault();
          history.redo();
        }
      } else if (e.key === "Escape" && !e.defaultPrevented) {
        if (insert) setInsert(null);
        else if (inspecting) closeInspector();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [readOnly, history, insert, inspecting, closeInspector]);

  // ---------- inspector placement ----------
  const canvasHeight = canvasSize.height;
  // Expanded, the inspector takes what the canvas can spare, keeping a sliver of the block in view.
  const inspectorWidth = inspectorWide
    ? Math.max(
        INSPECTOR_WIDTH,
        Math.min(INSPECTOR_WIDE, canvasSize.width - CANVAS_PAD * 2 - INSPECTOR_GAP - NODE_PEEK),
      )
    : INSPECTOR_WIDTH;
  const inspectorHeight = Math.max(
    240,
    inspectorWide
      ? canvasHeight - CANVAS_PAD * 2
      : Math.min(INSPECTOR_MAX_HEIGHT, canvasHeight - CANVAS_PAD * 2),
  );

  // Cards are laid out before React Flow has measured them, and grow as their fields are edited.
  // Once heights are known, re-run the layout whenever a card in the column overlaps the next.
  const overlapKey = useMemo(() => {
    const col = mainColumn(gen.chain);
    for (let i = 1; i < col.length; i++) {
      const a = nodes.find((n) => n.id === col[i - 1]);
      const b = nodes.find((n) => n.id === col[i]);
      if (a?.height && b && !b.dragging && b.position.y < a.position.y + a.height + 16)
        return col.map((id) => nodes.find((n) => n.id === id)?.height).join(",");
    }
    return null;
  }, [nodes, gen.chain]);
  useEffect(() => {
    if (!overlapKey) return;
    setNodes((ns) => layout(ns, edgesRef.current));
  }, [overlapKey, setNodes]);

  // The inspector opens beside the selected block. Pan only when it would be cut off.
  const selectedId = inspecting ? selected!.id : null;
  useEffect(() => {
    if (!selectedId) return;
    const id = window.setTimeout(() => {
      const node = rf.getNode(selectedId);
      const box = canvasRef.current?.getBoundingClientRect();
      if (!node || !box) return;
      const { x, y, zoom } = rf.getViewport();
      const pad = CANVAS_PAD;
      const left = node.position.x * zoom + x;
      const top = node.position.y * zoom + y;
      const nodeRight = left + (node.width ?? NODE_WIDTH) * zoom;
      const right = nodeRight + INSPECTOR_GAP + inspectorWidth;
      const shown = canvasRef.current?.querySelector<HTMLElement>('[data-testid="wfb-inspector"]');
      const height = Math.min(inspectorHeight, shown?.offsetHeight ?? inspectorHeight);
      let dx = 0;
      let dy = 0;
      if (right > box.width - pad) dx = box.width - pad - right;
      if (left + dx < pad) {
        // Keep the whole block in view when the inspector still fits; otherwise keep a sliver.
        const whole = pad - left;
        dx = right + whole <= box.width - pad ? whole : Math.max(dx, pad + NODE_PEEK - nodeRight);
      }
      if (top + height > box.height - pad) dy = box.height - pad - (top + height);
      if (top + dy < pad) dy = pad - top;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1)
        rf.setViewport({ x: x + dx, y: y + dy, zoom }, { duration: 200 });
    }, 120);
    return () => window.clearTimeout(id);
  }, [selectedId, rf, inspectorWidth, inspectorHeight]);

  // ---------- issue actions ----------
  const endOfColumn = useCallback(() => {
    const chain = walk(nodesRef.current, edgesRef.current);
    const column = mainColumn(chain);
    return rf.getNode(column[column.length - 1]);
  }, [rf]);

  const openInsertBelow = useCallback(
    (mode: InsertMode, node: Node | undefined, after?: string) => {
      const box = canvasRef.current?.getBoundingClientRect();
      if (!node || !box) return;
      const { x, y, zoom } = rf.getViewport();
      const below = {
        x: box.left + node.position.x * zoom + x,
        y: box.top + (node.position.y + (node.height ?? 80)) * zoom + y + 12,
      };
      const above = {
        x: box.left + node.position.x * zoom + x,
        y: box.top + node.position.y * zoom + y - 370,
      };
      openInsertAt(mode, mode === "trigger" ? above : below, after);
    },
    [rf, openInsertAt],
  );

  const onAction = (action: IssueAction, nodeId?: string) => {
    if (action === "focus-name") nameRef.current?.focus();
    else if (action === "add-trigger") openInsertBelow("trigger", rf.getNode(WORKFLOW_ID));
    else if (action === "add-step") {
      const last = endOfColumn();
      openInsertBelow("step", last, last?.id);
    } else if (action === "add-condition")
      addItem({ kind: "condition", id: catalog.conditions[0]?.id ?? "has-role" });
    else if (action === "fix-restart" && nodeId) {
      const n = nodesRef.current.find((x) => x.id === nodeId);
      if (n?.data.kind === "step") updateData(nodeId, { ...n.data, params: { ...n.data.params, position: "0" } });
      selectNode(nodeId);
    }
  };

  // ---------- YAML pane ----------
  const startResize = (e: ReactPointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = yamlWidth;
    const host = hostRef.current?.getBoundingClientRect().width ?? 1400;
    // leave room for the palette and a usable canvas
    const max = Math.max(YAML_MIN, host - (readOnly ? 0 : 232) - 360);
    let last = startW;
    const move = (ev: PointerEvent) => {
      last = Math.min(max, Math.max(YAML_MIN, startW - (ev.clientX - startX)));
      setYamlWidth(last);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.classList.remove("wfb-resizing");
      writePref(YAML_WIDTH_KEY, String(Math.round(last)));
    };
    document.body.classList.add("wfb-resizing");
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const toggleYaml = () =>
    setYamlCollapsed((c) => {
      writePref(YAML_COLLAPSED_KEY, String(!c));
      return !c;
    });

  const toggleMinimap = () =>
    setMinimapOpen((o) => {
      writePref(MINIMAP_KEY, o ? "closed" : "open");
      return !o;
    });

  // ---------- palette ----------
  const q = query.trim().toLowerCase();
  const events = catalog.events.filter((e) => matches(q, e.label, e.id, e.description));
  const showSchedule = matches(q, t("wfbSchedule"), "schedule", t("wfbScheduleDescription"));
  const conditions = catalog.conditions.filter((c) => matches(q, c.label, c.id, c.description));
  const stepsFor = (category: StepCategory) =>
    catalog.steps.filter((s) => s.category === category && matches(q, s.label, s.id, s.description));
  const nothingMatches =
    !!q &&
    !events.length &&
    !showSchedule &&
    !conditions.length &&
    !catalog.steps.some((s) => matches(q, s.label, s.id, s.description));

  const highlight = hovered ?? selected?.id ?? null;
  const empty =
    !readOnly &&
    !gen.chain.events.length &&
    !gen.chain.schedule &&
    !gen.chain.condition &&
    !gen.chain.steps.length;

  // timing for the selected step
  const selIndex = selected ? ctx.stepIndex.get(selected.id) : undefined;
  let selTiming: InspectorTiming | undefined;
  if (selIndex !== undefined) {
    const next = gen.chain.steps[selIndex + 1];
    const nextMs = next?.data.kind === "step" ? durationMs(next.data.after) : undefined;
    selTiming = { ...timings[selIndex], nextDays: nextMs !== undefined ? Math.floor(nextMs / DAY_MS) : undefined };
  }

  // the "+" below the last block in the column
  const last = !readOnly ? nodes.find((n) => n.id === mainColumn(gen.chain).at(-1)) : undefined;

  const gridStyle = {
    "--wfb-yaml-w": yamlCollapsed || narrow ? "36px" : `${yamlWidth}px`,
  } as CSSProperties;

  return (
    <div className="wfb-host" ref={hostRef}>
      <div className="wfb-topbar">
        {readOnly ? (
          <strong className="wfb-topbar-name">{wf?.name}</strong>
        ) : (
          <>
            <label className="wfb-topbar-label" htmlFor="wfb-field-name">
              {t("wfbName")} <span className="wfb-required">*</span>
            </label>
            <TextInput
              ref={nameRef}
              id="wfb-field-name"
              data-testid="wfb-field-name"
              className="wfb-topbar-input"
              value={wf?.name ?? ""}
              placeholder={t("wfbNamePlaceholder")}
              validated={wf && !wf.name.trim() ? "error" : "default"}
              aria-describedby="wfb-name-help"
              onChange={(_, v) => updateWorkflow({ name: v })}
            />
            <span id="wfb-name-help" className="wfb-sr-only">
              {t("wfbNameHelp")}
            </span>
            <Switch
              id="wfb-field-enabled"
              data-testid="wfb-field-enabled"
              label={t("wfbEnabled")}
              labelOff={t("wfbDisabled")}
              isChecked={wf?.enabled ?? true}
              onChange={(_, c) => updateWorkflow({ enabled: c })}
            />
            <span className="wfb-topbar-spacer" />
            <Tooltip content={t("wfbUndoShortcut", { key: `${MOD}Z` })}>
              <Button
                variant="plain"
                aria-label={t("wfbUndo")}
                data-testid="wfb-undo"
                isDisabled={!history.canUndo}
                onClick={history.undo}
              >
                <UndoIcon />
              </Button>
            </Tooltip>
            <Tooltip content={t("wfbRedoShortcut", { key: isMac ? "⇧⌘Z" : "Ctrl+Y" })}>
              <Button
                variant="plain"
                aria-label={t("wfbRedo")}
                data-testid="wfb-redo"
                isDisabled={!history.canRedo}
                onClick={history.redo}
              >
                <RedoIcon />
              </Button>
            </Tooltip>
            {props.allowExamples && (
              <Dropdown
                isOpen={examplesOpen}
                onOpenChange={setExamplesOpen}
                popperProps={{ position: "right" }}
                toggle={(ref) => (
                  <MenuToggle
                    ref={ref}
                    variant="secondary"
                    className="wfb-examples-toggle"
                    icon={<LightbulbIcon />}
                    isExpanded={examplesOpen}
                    onClick={() => setExamplesOpen((o) => !o)}
                    data-testid="wfb-examples"
                  >
                    {t("wfbExamples")}
                  </MenuToggle>
                )}
              >
                <DropdownList className="wfb-examples-list">
                  {EXAMPLES.map((ex) => (
                    <DropdownItem
                      key={ex.titleKey}
                      description={t(ex.descriptionKey)}
                      data-testid={`wfb-example-${ex.titleKey}`}
                      onClick={() => pickExample(ex)}
                    >
                      {t(ex.titleKey)}
                    </DropdownItem>
                  ))}
                </DropdownList>
              </Dropdown>
            )}
          </>
        )}
      </div>

      <div
        className={`wfb ${readOnly ? "is-readonly" : ""} ${narrow ? "is-narrow" : ""}`}
        data-testid="workflow-builder"
        style={gridStyle}
      >
        {!readOnly && (
          <aside className="wfb-palette" data-testid="wfb-palette">
            <div className="wfb-palette-search">
              <div className="wfb-search">
                <SearchIcon className="wfb-search-icon" />
                <input
                  type="search"
                  aria-label={t("wfbSearchBlocks")}
                  placeholder={t("wfbSearchBlocks")}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Escape" && (e.preventDefault(), setQuery(""))}
                  data-testid="wfb-palette-search"
                />
                {query && (
                  <button
                    type="button"
                    className="wfb-search-clear"
                    aria-label={t("wfbClearSearch")}
                    onClick={() => setQuery("")}
                  >
                    <TimesIcon />
                  </button>
                )}
              </div>
              <Tooltip content={<div>{t("wfbPaletteHelp")}</div>}>
                <Button variant="plain" size="sm" aria-label={t("wfbPaletteHelpLabel")} className="wfb-palette-help">
                  <OutlinedQuestionCircleIcon />
                </Button>
              </Tooltip>
            </div>
            {(events.length > 0 || showSchedule) && (
              <PaletteSection title={t("wfbTriggers")}>
                {events.map((e) => (
                  <PaletteBtn
                    key={e.id}
                    testId={`wfb-add-event-${e.id}`}
                    item={{ kind: "event", id: e.id }}
                    tone="event"
                    label={e.label}
                    description={e.description}
                    code={e.id}
                    onAdd={addItem}
                  />
                ))}
                {showSchedule && (
                  <PaletteBtn
                    testId="wfb-add-schedule"
                    item={{ kind: "schedule" }}
                    tone="schedule"
                    label={t("wfbSchedule")}
                    description={t("wfbScheduleDescription")}
                    code="schedule"
                    onAdd={addItem}
                  />
                )}
              </PaletteSection>
            )}
            {conditions.length > 0 && (
              <PaletteSection title={t("wfbConditions")}>
                {conditions.map((c) => (
                  <PaletteBtn
                    key={c.id}
                    testId={`wfb-add-condition-${c.id}`}
                    item={{ kind: "condition", id: c.id }}
                    tone="condition"
                    label={c.label}
                    description={c.description}
                    code={c.id}
                    onAdd={addItem}
                  />
                ))}
              </PaletteSection>
            )}
            {STEP_GROUPS.map(([category, key]) => {
              const steps = stepsFor(category);
              if (!steps.length) return null;
              const off = blocked === category;
              return (
                <PaletteSection key={category} title={t(key)} note={off ? t("wfbCannotMixSteps") : undefined}>
                  {steps.map((s) => (
                    <PaletteBtn
                      key={s.id}
                      testId={`wfb-add-step-${s.id}`}
                      item={{ kind: "step", id: s.id }}
                      tone={s.tone ?? "step"}
                      label={s.label}
                      description={s.description}
                      code={s.id}
                      disabledReason={off ? t("wfbCannotMixSteps") : undefined}
                      onAdd={addItem}
                    />
                  ))}
                </PaletteSection>
              );
            })}
            {nothingMatches && <p className="wfb-hint">{t("wfbNoBlocksMatch", { query: query.trim() })}</p>}
            {catalog.source === "serverinfo" && <p className="wfb-hint">{t("wfbCatalogFallback")}</p>}
          </aside>
        )}

        <section
          ref={canvasRef}
          className="wfb-canvas"
          data-testid="wfb-canvas"
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop}
        >
          <CanvasContext.Provider value={ctx}>
            <ReactFlow
              nodes={nodes}
              edges={displayEdges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onNodeDragStop={onNodeDragStop}
              nodesConnectable={false}
              nodesDraggable={!readOnly}
              edgesFocusable={false}
              edgesUpdatable={false}
              onNodeMouseEnter={(_, n) => setHovered(n.id)}
              onNodeMouseLeave={() => setHovered(null)}
              deleteKeyCode={readOnly ? null : ["Backspace", "Delete"]}
              minZoom={0.2}
              maxZoom={1.5}
              proOptions={{ hideAttribution: true }}
            >
              <Background gap={20} size={1} />
              <Controls showInteractive={false} fitViewOptions={{ padding: 0.15, maxZoom: 0.9, duration: 250 }} />
              <Panel position="bottom-right" className="wfb-minimap-panel">
                {minimapOpen && (
                  <MiniMap
                    pannable
                    zoomable
                    nodeBorderRadius={6}
                    nodeClassName={(n) => `wfb-mm-${n.type ?? "step"}`}
                    maskColor="transparent"
                  />
                )}
                <button
                  type="button"
                  className={`wfb-minimap-toggle ${minimapOpen ? "is-open" : ""}`}
                  aria-label={minimapOpen ? t("wfbHideMinimap") : t("wfbShowMinimap")}
                  title={minimapOpen ? t("wfbHideMinimap") : t("wfbShowMinimap")}
                  data-testid="wfb-minimap-toggle"
                  onClick={toggleMinimap}
                >
                  {minimapOpen ? <MinusIcon /> : <PlusIcon />}
                </button>
              </Panel>
              {last && !empty && (
                <EdgeLabelRenderer>
                  <button
                    type="button"
                    className="wfb-edge-add is-end nodrag nopan"
                    style={{
                      transform: `translate(-50%, 0) translate(${last.position.x + (last.width ?? NODE_WIDTH) / 2}px, ${
                        last.position.y + (last.height ?? 80) + 18
                      }px)`,
                    }}
                    aria-label={t("wfbAddStep")}
                    title={t("wfbAddStep")}
                    data-testid="wfb-add-step-end"
                    onClick={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      openInsertAt("step", { x: r.right + 6, y: r.top }, last.id);
                    }}
                  >
                    <PlusIcon />
                  </button>
                </EdgeLabelRenderer>
              )}
              {selected && !readOnly && (
                <NodeToolbar
                  nodeId={selected.id}
                  isVisible
                  position={Position.Right}
                  align="start"
                  offset={INSPECTOR_GAP}
                  className="wfb-inspector-toolbar nodrag nopan nowheel"
                >
                  <Inspector
                    key={selected.id}
                    node={selected}
                    catalog={catalog}
                    lookups={lookups}
                    realm={props.realm}
                    stepIndex={selIndex}
                    stepCount={gen.chain.steps.length}
                    timing={selTiming}
                    expanded={inspectorWide}
                    onToggleExpanded={() => setInspectorWide((w) => !w)}
                    style={{ width: inspectorWidth, maxHeight: inspectorHeight }}
                    onChange={(d) => updateData(selected.id, d)}
                    onDelete={() => deleteNodes([selected.id])}
                    onMove={(dir) => moveStep(selected.id, dir)}
                    onClose={closeInspector}
                  />
                </NodeToolbar>
              )}
            </ReactFlow>
          </CanvasContext.Provider>
          {empty && (
            <div className="wfb-empty" data-testid="wfb-empty">
              <strong>{t("wfbEmptyTitle")}</strong>
              <p>{t("wfbEmptyText")}</p>
              <div className="wfb-empty-actions">
                <Button
                  size="sm"
                  icon={<PlusIcon />}
                  data-testid="wfb-empty-add-trigger"
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    openInsertAt("trigger", { x: r.left, y: r.bottom + 6 });
                  }}
                >
                  {t("wfbAddTrigger")}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<PlusIcon />}
                  data-testid="wfb-empty-add-step"
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    openInsertAt("step", { x: r.left, y: r.bottom + 6 });
                  }}
                >
                  {t("wfbAddStep")}
                </Button>
              </div>
              {props.allowExamples && (
                <>
                  <span className="wfb-muted">{t("wfbOrStartFromExample")}</span>
                  <div className="wfb-empty-examples">
                    {EXAMPLES.filter((ex) => !ex.blank).map((ex) => (
                      <button
                        key={ex.titleKey}
                        type="button"
                        className="wfb-example-card"
                        data-testid={`wfb-empty-example-${ex.titleKey}`}
                        onClick={() => loadExample(ex)}
                      >
                        <span className="wfb-pi-label">{t(ex.titleKey)}</span>
                        <span className="wfb-insert-desc">{t(ex.descriptionKey)}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
          {insert && (
            <InsertMenu
              mode={insert.mode}
              catalog={catalog}
              at={insert.at}
              blocked={blocked}
              onClose={() => setInsert(null)}
              onPick={(item) => {
                setInsert(null);
                addItem(item, { after: insert.after });
              }}
            />
          )}
          {toast && (
            <div className="wfb-toast" role="status">
              {toast.msg}
              {toast.undo && history.canUndo && (
                <button
                  type="button"
                  className="wfb-toast-action"
                  data-testid="wfb-toast-undo"
                  onClick={() => {
                    history.undo();
                    setToast(null);
                  }}
                >
                  {t("wfbUndo")}
                </button>
              )}
            </div>
          )}
        </section>

        <YamlPane
          result={gen}
          catalog={catalog}
          highlight={highlight}
          readOnly={readOnly}
          name={wf?.name ?? ""}
          collapsed={yamlCollapsed}
          onToggleCollapsed={toggleYaml}
          onHoverNode={setHovered}
          onSelectNode={selectNode}
          onApply={(text) => {
            loadYaml(text);
            flash(t("wfbCanvasRebuilt"), true);
          }}
          onCopy={copy}
          onAction={onAction}
          onResizeStart={narrow ? undefined : startResize}
        />
      </div>

      <Modal
        variant={ModalVariant.small}
        title={t("wfbReplaceCanvasTitle")}
        isOpen={!!pendingExample}
        onClose={() => setPendingExample(null)}
        actions={[
          <Button
            key="replace"
            data-testid="wfb-confirm-example"
            onClick={() => {
              if (pendingExample) loadExample(pendingExample);
              setPendingExample(null);
            }}
          >
            {t("wfbReplace")}
          </Button>,
          <Button key="cancel" variant="link" onClick={() => setPendingExample(null)}>
            {t("cancel")}
          </Button>,
        ]}
      >
        {pendingExample && t("wfbReplaceCanvasText", { title: t(pendingExample.titleKey) })}
      </Modal>
    </div>
  );
}

function PaletteSection(props: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="wfb-palette-section">
      <h3>{props.title}</h3>
      {props.note && <p className="wfb-hint wfb-palette-note">{props.note}</p>}
      {props.children}
    </div>
  );
}

function PaletteBtn(props: {
  testId: string;
  item: PaletteItem;
  tone: string;
  label: string;
  description?: string;
  /** The id as it appears in the YAML. */
  code: string;
  /** Set when the block cannot be added; shown in the tooltip instead of being silently inert. */
  disabledReason?: string;
  onAdd: (i: PaletteItem) => void;
}) {
  const off = !!props.disabledReason;
  return (
    <Tooltip
      position="right"
      entryDelay={300}
      content={
        <div className="wfb-palette-tip">
          <strong>{props.label}</strong>
          {off ? (
            <span>{props.disabledReason}</span>
          ) : (
            props.description && <span>{props.description}</span>
          )}
          <code>{props.code}</code>
        </div>
      }
    >
      <button
        type="button"
        className={`wfb-palette-item wfb-tone-${props.tone}`}
        data-testid={props.testId}
        // aria-disabled rather than disabled, so the tooltip still explains why
        aria-disabled={off || undefined}
        draggable={!off}
        onDragStart={(e) => {
          e.dataTransfer.setData(DND_TYPE, JSON.stringify(props.item));
          e.dataTransfer.effectAllowed = "move";
        }}
        onClick={() => !off && props.onAdd(props.item)}
      >
        <span className="wfb-pi-label">{props.label}</span>
      </button>
    </Tooltip>
  );
}

export function WorkflowBuilder(props: WorkflowBuilderProps) {
  return (
    <ReactFlowProvider>
      <Builder {...props} />
    </ReactFlowProvider>
  );
}
