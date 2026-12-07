import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Edge } from "reactflow";
import type { WfNode } from "./model";

export interface Snapshot {
  nodes: WfNode[];
  edges: Edge[];
}

const LIMIT = 100;
/** Edits closer together than this (typing in a field) become one undo step. */
const SETTLE_MS = 500;

/** Which blocks there are and how they connect; a change here is never merged with typing. */
const structure = (s: Snapshot) =>
  JSON.stringify([s.nodes.map((n) => n.id), s.edges.map((e) => [e.source, e.target])]);

const signature = (s: Snapshot) =>
  JSON.stringify([s.nodes.map((n) => [n.id, n.data]), s.edges.map((e) => [e.source, e.target])]);

/**
 * Undo and redo for the builder. It watches the graph and records a snapshot once edits settle,
 * so every kind of change (canvas, inspector, YAML, examples) is covered without each one having
 * to report itself. Positions and selection are not part of a snapshot.
 */
export function useHistory(current: Snapshot, restore: (s: Snapshot) => void) {
  const past = useRef<Snapshot[]>([]);
  const future = useRef<Snapshot[]>([]);
  const base = useRef<{ snap: Snapshot; sig: string } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(current);
  const [state, setState] = useState({ canUndo: false, canRedo: false });

  const sync = useCallback(
    (pending = false) =>
      setState({
        canUndo: past.current.length > 0 || pending,
        canRedo: future.current.length > 0,
      }),
    [],
  );

  const commit = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    const sig = signature(latest.current);
    if (!base.current || sig === base.current.sig) return sync();
    past.current.push(base.current.snap);
    if (past.current.length > LIMIT) past.current.shift();
    future.current = [];
    base.current = { snap: latest.current, sig };
    sync();
  }, [sync]);

  useLayoutEffect(() => {
    const prev = latest.current;
    latest.current = current;
    if (!base.current) {
      base.current = { snap: current, sig: signature(current) };
      return;
    }
    const sig = signature(current);
    if (sig === base.current.sig) {
      window.clearTimeout(timer.current);
      timer.current = undefined;
      sync();
      return;
    }
    if (structure(current) !== structure(prev)) {
      // Adding, removing or reordering blocks is its own undo step. Typing that was still
      // settling becomes the step before it.
      window.clearTimeout(timer.current);
      timer.current = undefined;
      const prevSig = signature(prev);
      if (prevSig !== base.current.sig && prev !== current) {
        past.current.push(base.current.snap);
        base.current = { snap: prev, sig: prevSig };
      }
      past.current.push(base.current.snap);
      if (past.current.length > LIMIT) past.current.splice(0, past.current.length - LIMIT);
      future.current = [];
      base.current = { snap: current, sig };
      sync();
      return;
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(commit, SETTLE_MS);
    sync(true);
  }, [current, commit, sync]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const go = useCallback(
    (from: { current: Snapshot[] }, to: { current: Snapshot[] }) => {
      commit();
      const snap = from.current.pop();
      if (!snap || !base.current) return;
      to.current.push(base.current.snap);
      base.current = { snap, sig: signature(snap) };
      restore(snap);
      sync();
    },
    [commit, restore, sync],
  );

  const undo = useCallback(() => go(past, future), [go]);
  const redo = useCallback(() => go(future, past), [go]);

  return { undo, redo, ...state };
}
