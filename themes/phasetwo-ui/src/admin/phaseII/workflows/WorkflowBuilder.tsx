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
import ReactFlow, {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  NodeToolbar,
  Panel,
  Position,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type NodeChange,
} from "reactflow";
import "reactflow/dist/style.css";
import {
  Button,
  Dropdown,
  DropdownItem,
  DropdownList,
  MenuToggle,
  Tooltip,
} from "@patternfly/react-core";
import {
  ExpandIcon,
  LightbulbIcon,
  MagicIcon,
  MinusIcon,
  OutlinedQuestionCircleIcon,
  PlusIcon,
  SearchIcon,
  TimesIcon,
} from "@patternfly/react-icons";
import { EXAMPLES } from "./examples";
import type { Catalog, StepCategory } from "./catalog";
import { Inspector, type Lookups } from "./Inspector";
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
  type WfNode,
  type YamlResult,
} from "./model";
import { CanvasContext, type CanvasCtx } from "./canvas-context";
import { edgeTypes, nodeTypes } from "./flow-types";
import { YamlPane } from "./YamlPane";
import "./workflow-builder.css";

type PaletteItem =
  | { kind: "event"; id: string }
  | { kind: "schedule" }
  | { kind: "condition"; id: string }
  | { kind: "step"; id: string };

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
  onChange: (result: YamlResult) => void;
}

const marker = { type: MarkerType.ArrowClosed, width: 16, height: 16 };

const INSPECTOR_WIDTH = 340;
const INSPECTOR_WIDE = 600;
const INSPECTOR_GAP = 16;
const INSPECTOR_MAX_HEIGHT = 560;
const CANVAS_PAD = 12;
const CANVAS_PAD_TOP = 56; // clear of the floating canvas buttons
const NODE_PEEK = 100; // how much of the selected block stays visible beside a wide inspector

const YAML_WIDTH_KEY = "wfb.yamlWidth";
const YAML_MIN = 280;
const YAML_DEFAULT = 400;
const MINIMAP_KEY = "wfb.minimap";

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

function Builder(props: WorkflowBuilderProps) {
  const { catalog, lookups, readOnly } = props;
  const [init] = useState(() => ({
    nodes: layout(props.initial.nodes, props.initial.edges),
    edges: props.initial.edges,
  }));
  const [nodes, setNodes, onNodesChangeBase] = useNodesState<AnyData>(
    init.nodes,
  );
  const [edges, setEdges, onEdgesChangeBase] = useEdgesState(init.edges);
  const [hovered, setHovered] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [examplesOpen, setExamplesOpen] = useState(false);
  const [inspectorWide, setInspectorWide] = useState(false);
  const [canvasSize, setCanvasSize] = useState({ width: 900, height: 640 });
  const [minimapOpen, setMinimapOpen] = useState(
    () => readPref(MINIMAP_KEY) !== "closed",
  );
  const [yamlWidth, setYamlWidth] = useState(() => {
    const v = Number(readPref(YAML_WIDTH_KEY));
    return v >= YAML_MIN ? v : YAML_DEFAULT;
  });
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLElement>(null);
  const rf = useReactFlow<AnyData>();
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  useLayoutEffect(() => {
    nodesRef.current = nodes;
    edgesRef.current = edges;
  }, [nodes, edges]);

  const gen = useMemo(
    () => generate(nodes, edges, catalog),
    [nodes, edges, catalog],
  );
  const selected = nodes.find((n) => n.selected) ?? null;

  const { onChange } = props;
  useEffect(() => onChange(gen), [gen, onChange]);

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2000);
  }, []);

  // ---------- derived canvas state ----------
  const ctx: CanvasCtx = useMemo(() => {
    const stepIndex = new Map(gen.chain.steps.map((s, i) => [s.id, i]));
    const afterOf = new Map<string, string>();
    for (const n of nodes)
      if (n.data.kind === "step" && n.data.after.trim())
        afterOf.set(n.id, n.data.after.trim());
    const orphan = new Set(
      nodes.filter((n) => !gen.chain.reached.has(n.id)).map((n) => n.id),
    );
    const issuesFor = new Map<string, "error" | "warning" | "info">();
    const rank = { error: 3, warning: 2, info: 1 };
    for (const i of gen.issues) {
      if (!i.nodeId) continue;
      const prev = issuesFor.get(i.nodeId);
      if (!prev || rank[i.level] > rank[prev]) issuesFor.set(i.nodeId, i.level);
    }
    return {
      catalog,
      stepIndex,
      afterOf,
      hovered,
      orphan,
      issuesFor,
      triggerCount: gen.chain.events.length + (gen.chain.schedule ? 1 : 0),
    };
  }, [gen, nodes, hovered, catalog]);

  const displayEdges = useMemo(() => {
    const out: Edge[] = edges.map((e) => ({ ...e, markerEnd: marker }));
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
    (
      nextNodes: WfNode[],
      nextEdges: Edge[],
      select?: string,
      relayout = true,
    ) => {
      // keep each restart step pointing at the same target step when the chain changes
      const before = walk(nodesRef.current, edgesRef.current).steps;
      const after = walk(nextNodes, nextEdges).steps;
      const newIndex = new Map(after.map((s, i) => [s.id, i]));
      const retarget = new Map<string, string>();
      for (const s of before) {
        if (s.data.kind !== "step" || s.data.uses !== "restart") continue;
        const target = before[Number(s.data.params.position || "0")];
        const ni = target ? newIndex.get(target.id) : undefined;
        if (ni !== undefined && String(ni) !== s.data.params.position)
          retarget.set(s.id, String(ni));
      }
      if (retarget.size)
        nextNodes = nextNodes.map((n) =>
          retarget.has(n.id) && n.data.kind === "step"
            ? {
                ...n,
                data: {
                  ...n.data,
                  params: { ...n.data.params, position: retarget.get(n.id)! },
                },
              }
            : n,
        );
      const laid = relayout ? layout(nextNodes, nextEdges) : nextNodes;
      setNodes(
        select ? laid.map((n) => ({ ...n, selected: n.id === select })) : laid,
      );
      setEdges(nextEdges);
    },
    [setNodes, setEdges],
  );

  const fit = useCallback(
    (delay = 150) =>
      window.setTimeout(
        () => rf.fitView({ padding: 0.15, maxZoom: 0.9, duration: 250 }),
        delay,
      ),
    [rf],
  );

  const loadYaml = useCallback(
    (text: string) => {
      const g = parseWorkflow(text, catalog);
      setNodes(layout(g.nodes, g.edges));
      setEdges(g.edges);
    },
    [catalog, setNodes, setEdges],
  );

  const addItem = useCallback(
    (item: PaletteItem, dropAt?: { x: number; y: number }) => {
      if (readOnly) return;
      const chain = walk(nodes, edges);
      const column = mainColumn(chain);
      if (item.kind === "event") {
        const id = newId("event");
        const node: WfNode = {
          id,
          type: "event",
          position: dropAt ?? { x: 0, y: 0 },
          data: { kind: "event", event: item.id, param: "" },
        };
        apply(
          [...nodes, node],
          [
            ...edges,
            styleEdge({ id: newId("e"), source: id, target: WORKFLOW_ID }),
          ],
          id,
          !dropAt,
        );
        return;
      }
      if (item.kind === "schedule") {
        if (chain.schedule) {
          apply(nodes, edges, chain.schedule.id, false);
          flash("A workflow has one schedule: selected the existing one.");
          return;
        }
        const id = newId("schedule");
        const node: WfNode = {
          id,
          type: "schedule",
          position: dropAt ?? { x: 0, y: 0 },
          data: { kind: "schedule", after: "1d", batchSize: "100" },
        };
        apply(
          [...nodes, node],
          [
            ...edges,
            styleEdge({ id: newId("e"), source: id, target: WORKFLOW_ID }),
          ],
          id,
          !dropAt,
        );
        return;
      }
      if (item.kind === "condition") {
        const term = { fn: item.id, param: "", negate: false };
        if (chain.condition) {
          const c = chain.condition;
          const d = c.data as ConditionData;
          const data: ConditionData =
            d.raw !== null
              ? { ...d, raw: `${d.raw} and ${item.id}()` }
              : { ...d, terms: [...d.terms, term] };
          apply(
            nodes.map((n) => (n.id === c.id ? { ...n, data } : n)),
            edges,
            c.id,
            false,
          );
          return;
        }
        const id = newId("condition");
        const node: WfNode = {
          id,
          type: "condition",
          position: dropAt ?? { x: 0, y: 0 },
          data: { kind: "condition", op: "and", terms: [term], raw: null },
        };
        if (dropAt) return apply([...nodes, node], edges, id, false);
        const col = [WORKFLOW_ID, id, ...column.slice(1)];
        apply([...nodes, node], rebuildColumn(edges, col), id);
        return;
      }
      const id = newId("step");
      const data = emptyStep(item.id, catalog);
      if (item.id === "restart") data.params.position = "0";
      const node: WfNode = {
        id,
        type: "step",
        position: dropAt ?? { x: 0, y: 0 },
        data,
      };
      if (dropAt) return apply([...nodes, node], edges, id, false);
      const sel = nodes.find((n) => n.selected);
      const at =
        sel && column.includes(sel.id)
          ? column.indexOf(sel.id) + 1
          : column.length;
      const col = [...column.slice(0, at), id, ...column.slice(at)];
      apply([...nodes, node], rebuildColumn(edges, col), id);
    },
    [nodes, edges, apply, catalog, readOnly, flash],
  );

  const deleteNodes = useCallback(
    (ids: string[]) => {
      const del = new Set(ids.filter((id) => id !== WORKFLOW_ID));
      if (!del.size) return;
      const chain = walk(nodesRef.current, edgesRef.current);
      const column = mainColumn(chain);
      const remaining = nodesRef.current.filter((n) => !del.has(n.id));
      let nextEdges = edgesRef.current.filter(
        (e) => !del.has(e.source) && !del.has(e.target),
      );
      if (column.some((id) => del.has(id)))
        nextEdges = rebuildColumn(
          nextEdges,
          column.filter((id) => !del.has(id)),
        );
      apply(remaining, nextEdges, undefined, true);
    },
    [apply],
  );

  const moveStep = useCallback(
    (id: string, dir: -1 | 1) => {
      const chain = walk(nodes, edges);
      const column = mainColumn(chain);
      const i = column.indexOf(id);
      const firstStep = column.length - chain.steps.length;
      const j = i + dir;
      if (i < firstStep || j < firstStep || j >= column.length) return;
      [column[i], column[j]] = [column[j], column[i]];
      apply(nodes, rebuildColumn(edges, column), id);
    },
    [nodes, edges, apply],
  );

  const updateData = useCallback(
    (id: string, data: AnyData) =>
      setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, data } : n))),
    [setNodes],
  );

  const selectNode = useCallback(
    (id: string) =>
      setNodes((ns) => ns.map((n) => ({ ...n, selected: n.id === id }))),
    [setNodes],
  );

  // Node deletion from the keyboard goes through deleteNodes, which keeps the chain connected.
  const onNodesChange = useCallback(
    (changes: NodeChange[]) => {
      const removed = changes
        .filter((c) => c.type === "remove")
        .map((c) => (c as { id: string }).id);
      const rest = changes.filter((c) => c.type !== "remove");
      if (rest.length) onNodesChangeBase(rest);
      if (removed.length && !readOnly) deleteNodes(removed);
    },
    [onNodesChangeBase, deleteNodes, readOnly],
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChange[]) =>
      onEdgesChangeBase(
        readOnly ? changes.filter((c) => c.type !== "remove") : changes,
      ),
    [onEdgesChangeBase, readOnly],
  );

  // ---------- connections ----------
  const isValidConnection = useCallback(
    (c: Connection) => {
      if (!c.source || !c.target || c.source === c.target) return false;
      const s = nodes.find((n) => n.id === c.source);
      const t = nodes.find((n) => n.id === c.target);
      if (!s || !t) return false;
      if (s.data.kind === "event" || s.data.kind === "schedule")
        return t.data.kind === "workflow";
      if (t.data.kind === "workflow") return false;
      if (t.data.kind === "condition") return s.data.kind === "workflow";
      return true;
    },
    [nodes],
  );

  const onConnect = useCallback(
    (c: Connection) => {
      if (!c.source || !c.target) return;
      const s = nodes.find((n) => n.id === c.source);
      const isTrigger = s?.data.kind === "event" || s?.data.kind === "schedule";
      setEdges((es) => {
        // the step chain is linear: one edge out of each node, one edge into each step or condition
        const filtered = isTrigger
          ? es.filter((e) => e.source !== c.source)
          : es.filter((e) => e.source !== c.source && e.target !== c.target);
        return [
          ...filtered,
          styleEdge({ id: newId("e"), source: c.source!, target: c.target! }),
        ];
      });
    },
    [nodes, setEdges],
  );

  // ---------- drag and drop ----------
  const onDrop = useCallback(
    (e: DragEvent) => {
      e.preventDefault();
      const raw = e.dataTransfer.getData(DND_TYPE);
      if (!raw) return;
      const item = JSON.parse(raw) as PaletteItem;
      const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
      addItem(item, { x: p.x - NODE_WIDTH / 2, y: p.y - 30 });
    },
    [rf, addItem],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(gen.yaml);
      flash("YAML copied to the clipboard");
    } catch {
      flash("The browser did not allow copying");
    }
  };

  // Refit when blocks or connections are added or removed, but not on every edit of a field.
  const structure = useMemo(
    () =>
      nodes.map((n) => n.id).join(",") +
      "|" +
      edges.map((e) => `${e.source}>${e.target}`).join(","),
    [nodes, edges],
  );
  const inspecting = !!selected && !readOnly;
  useEffect(() => {
    const t = fit(80);
    return () => window.clearTimeout(t);
  }, [fit, structure]);

  // Cards are laid out before React Flow has measured them, and grow as their fields are edited.
  // Once heights are known, re-run the layout whenever a card in the column overlaps the next.
  const overlapKey = useMemo(() => {
    const col = mainColumn(gen.chain);
    for (let i = 1; i < col.length; i++) {
      const a = nodes.find((n) => n.id === col[i - 1]);
      const b = nodes.find((n) => n.id === col[i]);
      if (a?.height && b && b.position.y < a.position.y + a.height + 16)
        return col.map((id) => nodes.find((n) => n.id === id)?.height).join(",");
    }
    return null;
  }, [nodes, gen.chain]);
  useEffect(() => {
    if (!overlapKey) return;
    setNodes((ns) => layout(ns, edgesRef.current));
  }, [overlapKey, setNodes]);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setCanvasSize({ width: el.clientWidth, height: el.clientHeight }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const canvasHeight = canvasSize.height;
  // Expanded, the inspector takes what the canvas can spare, keeping a sliver of the block in view.
  const inspectorWidth = inspectorWide
    ? Math.max(
        INSPECTOR_WIDTH,
        Math.min(
          INSPECTOR_WIDE,
          canvasSize.width - CANVAS_PAD * 2 - INSPECTOR_GAP - NODE_PEEK,
        ),
      )
    : INSPECTOR_WIDTH;
  const inspectorHeight = Math.max(
    240,
    inspectorWide
      ? canvasHeight - CANVAS_PAD - CANVAS_PAD_TOP
      : Math.min(INSPECTOR_MAX_HEIGHT, canvasHeight - CANVAS_PAD - CANVAS_PAD_TOP),
  );

  // The inspector opens beside the selected block. Pan just enough that both stay in view.
  const selectedId = inspecting ? selected!.id : null;
  useEffect(() => {
    if (!selectedId) return;
    const t = window.setTimeout(() => {
      const node = rf.getNode(selectedId);
      const box = canvasRef.current?.getBoundingClientRect();
      if (!node || !box) return;
      const { x, y, zoom } = rf.getViewport();
      const pad = CANVAS_PAD;
      const padTop = CANVAS_PAD_TOP;
      const left = node.position.x * zoom + x;
      const top = node.position.y * zoom + y;
      const right =
        (node.position.x + (node.width ?? NODE_WIDTH)) * zoom +
        x +
        INSPECTOR_GAP +
        inspectorWidth;
      const height = inspectorHeight;
      const nodeRight = left + (node.width ?? NODE_WIDTH) * zoom;
      let dx = 0;
      let dy = 0;
      if (right > box.width - pad) dx = box.width - pad - right;
      if (left + dx < pad) {
        // Keep the whole block in view when the inspector still fits; otherwise keep a sliver.
        const whole = pad - left;
        dx = right + whole <= box.width - pad ? whole : Math.max(dx, pad + NODE_PEEK - nodeRight);
      }
      if (top + height > box.height - pad) dy = box.height - pad - (top + height);
      if (top + dy < padTop) dy = padTop - top;
      if (dx || dy) rf.setViewport({ x: x + dx, y: y + dy, zoom }, { duration: 200 });
    }, 120);
    return () => window.clearTimeout(t);
  }, [selectedId, rf, inspectorWidth, inspectorHeight]);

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

  const toggleMinimap = () =>
    setMinimapOpen((o) => {
      writePref(MINIMAP_KEY, o ? "closed" : "open");
      return !o;
    });

  const q = query.trim().toLowerCase();
  const events = catalog.events.filter((e) =>
    matches(q, e.label, e.id, e.description),
  );
  const showSchedule = matches(q, "schedule", "sweep periodically");
  const conditions = catalog.conditions.filter((c) =>
    matches(q, c.label, c.id, c.description),
  );
  const stepsFor = (category: StepCategory) =>
    catalog.steps.filter(
      (s) => s.category === category && matches(q, s.label, s.id, s.description),
    );
  const nothingMatches =
    !!q &&
    !events.length &&
    !showSchedule &&
    !conditions.length &&
    !catalog.steps.some((s) => matches(q, s.label, s.id, s.description));

  const highlight = hovered ?? selected?.id ?? null;

  return (
    <div className="wfb-host" ref={hostRef}>
      <div
        className={`wfb ${readOnly ? "is-readonly" : ""}`}
        data-testid="workflow-builder"
        style={{ "--wfb-yaml-w": `${yamlWidth}px` } as CSSProperties}
      >
        {!readOnly && (
          <aside className="wfb-palette" data-testid="wfb-palette">
            <div className="wfb-palette-search">
              <div className="wfb-search">
                <SearchIcon className="wfb-search-icon" />
                <input
                  type="search"
                  aria-label="Search blocks"
                  placeholder="Search blocks"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Escape" && setQuery("")}
                  data-testid="wfb-palette-search"
                />
                {query && (
                  <button
                    type="button"
                    className="wfb-search-clear"
                    aria-label="Clear search"
                    onClick={() => setQuery("")}
                  >
                    <TimesIcon />
                  </button>
                )}
              </div>
              <Tooltip
                content={
                  <div>
                    <strong>Click</strong> a block to add it (a step goes after
                    the selected step), or <strong>drag</strong> it onto the
                    canvas and connect it.
                  </div>
                }
              >
                <Button
                  variant="plain"
                  size="sm"
                  aria-label="How to add blocks"
                  className="wfb-palette-help"
                >
                  <OutlinedQuestionCircleIcon />
                </Button>
              </Tooltip>
            </div>
            {(events.length > 0 || showSchedule) && (
              <PaletteSection title="Triggers">
                {events.map((e) => (
                  <PaletteBtn
                    key={e.id}
                    testId={`wfb-add-event-${e.id}`}
                    item={{ kind: "event", id: e.id }}
                    tone="event"
                    label={e.label}
                    sub={e.id}
                    title={e.description ?? e.id}
                    onAdd={addItem}
                  />
                ))}
                {showSchedule && (
                  <PaletteBtn
                    testId="wfb-add-schedule"
                    item={{ kind: "schedule" }}
                    tone="schedule"
                    label="Schedule"
                    sub="schedule: after, batch-size"
                    title="Sweep the realm periodically"
                    onAdd={addItem}
                  />
                )}
              </PaletteSection>
            )}
            {conditions.length > 0 && (
              <PaletteSection title="Conditions (if)">
                {conditions.map((c) => (
                  <PaletteBtn
                    key={c.id}
                    testId={`wfb-add-condition-${c.id}`}
                    item={{ kind: "condition", id: c.id }}
                    tone="condition"
                    label={c.label}
                    sub={c.id}
                    title={c.description ?? c.id}
                    onAdd={addItem}
                  />
                ))}
              </PaletteSection>
            )}
            {(
              [
                ["user", "User steps"],
                ["client", "Client steps"],
                ["flow", "Flow control"],
              ] as [StepCategory, string][]
            ).map(([category, title]) => {
              const steps = stepsFor(category);
              if (!steps.length) return null;
              return (
                <PaletteSection key={category} title={title}>
                  {steps.map((s) => (
                    <PaletteBtn
                      key={s.id}
                      testId={`wfb-add-step-${s.id}`}
                      item={{ kind: "step", id: s.id }}
                      tone={s.tone ?? "step"}
                      label={s.label}
                      sub={s.id}
                      title={s.description ?? s.id}
                      onAdd={addItem}
                    />
                  ))}
                </PaletteSection>
              );
            })}
            {nothingMatches && (
              <p className="wfb-hint">No blocks match "{query.trim()}".</p>
            )}
            {catalog.source === "serverinfo" && (
              <p className="wfb-hint">
                The workflow catalog endpoint is not available, so blocks come
                from serverinfo and their parameters are edited as free text.
              </p>
            )}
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
              onConnect={readOnly ? undefined : onConnect}
              isValidConnection={isValidConnection}
              nodesConnectable={!readOnly}
              onNodeMouseEnter={(_, n) => setHovered(n.id)}
              onNodeMouseLeave={() => setHovered(null)}
              deleteKeyCode={readOnly ? null : ["Backspace", "Delete"]}
              minZoom={0.2}
              maxZoom={1.5}
              proOptions={{ hideAttribution: true }}
            >
              <Background gap={20} size={1} />
              <Controls showInteractive={false} />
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
                  aria-label={minimapOpen ? "Hide minimap" : "Show minimap"}
                  title={minimapOpen ? "Hide minimap" : "Show minimap"}
                  data-testid="wfb-minimap-toggle"
                  onClick={toggleMinimap}
                >
                  {minimapOpen ? <MinusIcon /> : <PlusIcon />}
                </button>
              </Panel>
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
                    expanded={inspectorWide}
                    onToggleExpanded={() => setInspectorWide((w) => !w)}
                    style={{ width: inspectorWidth, maxHeight: inspectorHeight }}
                    node={selected}
                    catalog={catalog}
                    lookups={lookups}
                    stepIndex={ctx.stepIndex.get(selected.id)}
                    stepCount={gen.chain.steps.length}
                    onChange={(d) => updateData(selected.id, d)}
                    onDelete={() => deleteNodes([selected.id])}
                    onMove={(dir) => moveStep(selected.id, dir)}
                    onClose={() =>
                      setNodes((ns) => ns.map((n) => ({ ...n, selected: false })))
                    }
                  />
                </NodeToolbar>
              )}
            </ReactFlow>
          </CanvasContext.Provider>
          <div className="wfb-canvas-tools">
            <Button
              size="sm"
              variant="secondary"
              icon={<MagicIcon />}
              data-testid="wfb-tidy"
              onClick={() => {
                apply(nodes, edges);
                fit();
              }}
            >
              Tidy
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={<ExpandIcon />}
              onClick={() => fit(0)}
            >
              Fit
            </Button>
          </div>
          {!readOnly && (
            <div className="wfb-canvas-tools is-right">
              <Dropdown
                isOpen={examplesOpen}
                onOpenChange={setExamplesOpen}
                onSelect={() => setExamplesOpen(false)}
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
                    Examples
                  </MenuToggle>
                )}
              >
                <DropdownList className="wfb-examples-list">
                  {EXAMPLES.map((ex) => (
                    <DropdownItem
                      key={ex.title}
                      description={ex.description}
                      onClick={() => {
                        try {
                          loadYaml(ex.yaml);
                          flash(`Loaded "${ex.title}". It replaces the canvas.`);
                        } catch (err) {
                          flash((err as Error).message);
                        }
                      }}
                    >
                      {ex.title}
                    </DropdownItem>
                  ))}
                </DropdownList>
              </Dropdown>
            </div>
          )}
          {toast && <div className="wfb-toast">{toast}</div>}
        </section>

        <YamlPane
          result={gen}
          highlight={highlight}
          readOnly={readOnly}
          onHoverNode={setHovered}
          onSelectNode={selectNode}
          onApply={(text) => {
            loadYaml(text);
            flash("Canvas rebuilt from the YAML");
          }}
          onCopy={copy}
          onResizeStart={startResize}
        />
      </div>
    </div>
  );
}

function PaletteSection(props: { title: string; children: ReactNode }) {
  return (
    <div className="wfb-palette-section">
      <h3>{props.title}</h3>
      {props.children}
    </div>
  );
}

function PaletteBtn(props: {
  testId: string;
  item: PaletteItem;
  tone: string;
  label: string;
  sub: string;
  title: string;
  onAdd: (i: PaletteItem) => void;
}) {
  return (
    <button
      type="button"
      className={`wfb-palette-item wfb-tone-${props.tone}`}
      title={props.title}
      data-testid={props.testId}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(DND_TYPE, JSON.stringify(props.item));
        e.dataTransfer.effectAllowed = "move";
      }}
      onClick={() => props.onAdd(props.item)}
    >
      <span className="wfb-pi-label">{props.label}</span>
      <span className="wfb-pi-sub">{props.sub}</span>
    </button>
  );
}

export function WorkflowBuilder(props: WorkflowBuilderProps) {
  return (
    <ReactFlowProvider>
      <Builder {...props} />
    </ReactFlowProvider>
  );
}
