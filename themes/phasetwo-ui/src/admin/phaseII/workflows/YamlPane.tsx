import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { Alert, Button } from "@patternfly/react-core";
import { CopyIcon, PencilAltIcon } from "@patternfly/react-icons";
import type { YamlResult } from "./model";

interface Props {
  result: YamlResult;
  highlight: string | null;
  readOnly?: boolean;
  onHoverNode: (id: string | null) => void;
  onSelectNode: (id: string) => void;
  /** Rebuild the canvas from YAML; throws when the text cannot be used. */
  onApply: (yaml: string) => void;
  onCopy: () => void;
  onEditingChange?: (editing: boolean) => void;
  /** Pointer down on the pane's left edge, to resize it. */
  onResizeStart?: (e: PointerEvent) => void;
}

type Tok = { t: string; c?: string };

/** A small line-based YAML highlighter, enough for workflow definitions. */
function highlightLines(yaml: string): Tok[][] {
  const lines = yaml.replace(/\n$/, "").split("\n");
  const out: Tok[][] = [];
  let blockIndent = -1;
  for (const line of lines) {
    const indent = line.length - line.trimStart().length;
    if (blockIndent >= 0) {
      if (line.trim() === "" || indent > blockIndent) {
        out.push([{ t: line, c: "str" }]);
        continue;
      }
      blockIndent = -1;
    }
    const toks: Tok[] = [];
    const m = /^(\s*)(- )?(?:([A-Za-z0-9_.*-]+)(:)(?=\s|$))?(.*)$/.exec(line)!;
    toks.push({ t: m[1] });
    if (m[2]) toks.push({ t: m[2], c: "dash" });
    if (m[3]) {
      toks.push({ t: m[3], c: "key" });
      toks.push({ t: m[4], c: "punct" });
    }
    const rest = m[5];
    const v = rest.trim();
    let cls: string | undefined;
    if (/^[|>][-+]?$/.test(v)) {
      cls = "punct";
      blockIndent = indent + (m[2] ? 2 : 0);
    } else if (/^(true|false|null)$/.test(v)) cls = "bool";
    else if (/^-?\d+(\.\d+)?$/.test(v)) cls = "num";
    else if (/^\[.*\]$/.test(v)) cls = "flow";
    else if (v.startsWith("#")) cls = "comment";
    else if (v) cls = "str";
    if (rest) toks.push({ t: rest, c: cls });
    out.push(toks);
  }
  return out;
}

export function YamlPane(props: Props) {
  const { result, highlight } = props;
  const [editing, setEditingState] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const codeRef = useRef<HTMLDivElement>(null);
  const lines = highlightLines(result.yaml);
  const range = highlight ? result.nodeLines.get(highlight) : undefined;

  const setEditing = (v: boolean) => {
    setEditingState(v);
    props.onEditingChange?.(v);
  };

  useEffect(() => {
    if (!range || !codeRef.current) return;
    const el = codeRef.current.querySelector<HTMLElement>(`[data-line="${range[0]}"]`);
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [range?.[0], range?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = { error: 0, warning: 0, info: 0 };
  result.issues.forEach((i) => counts[i.level]++);

  return (
    <aside className="wfb-yaml" data-testid="wfb-yaml-pane">
      {props.onResizeStart && (
        <div
          className="wfb-yaml-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize the YAML pane"
          title="Drag to resize"
          data-testid="wfb-yaml-resizer"
          onPointerDown={props.onResizeStart}
        />
      )}
      <div className="wfb-pane-head">
        <strong>Workflow definition (YAML)</strong>
        <div className="wfb-pane-actions">
          {editing ? (
            <>
              <Button
                size="sm"
                data-testid="wfb-yaml-apply"
                onClick={() => {
                  try {
                    props.onApply(draft);
                    setEditing(false);
                    setError(null);
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                Apply to canvas
              </Button>
              <Button
                size="sm"
                variant="link"
                data-testid="wfb-yaml-cancel"
                onClick={() => {
                  setEditing(false);
                  setError(null);
                }}
              >
                Cancel
              </Button>
            </>
          ) : (
            <>
              {!props.readOnly && (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<PencilAltIcon />}
                  data-testid="wfb-yaml-edit"
                  onClick={() => {
                    setDraft(result.yaml);
                    setEditing(true);
                  }}
                >
                  Edit YAML
                </Button>
              )}
              <Button
                size="sm"
                variant="plain"
                aria-label="Copy YAML"
                title="Copy YAML"
                onClick={props.onCopy}
              >
                <CopyIcon />
              </Button>
            </>
          )}
        </div>
      </div>

      {editing ? (
        <div className="wfb-yaml-edit">
          {error && (
            <Alert
              isInline
              isPlain
              variant="danger"
              title={error}
              data-testid="wfb-yaml-error"
            />
          )}
          <YamlEditor value={draft} onChange={setDraft} />
        </div>
      ) : (
        <div
          className="wfb-yaml-code"
          ref={codeRef}
          data-testid="wfb-yaml-code"
          onMouseLeave={() => props.onHoverNode(null)}
        >
          {lines.map((toks, i) => {
            const owner = result.lineToNode.get(i);
            const on = range && i >= range[0] && i <= range[1];
            return (
              <div
                key={i}
                data-line={i}
                className={`wfb-yl ${on ? "is-hl" : ""} ${owner ? "is-linked" : ""}`}
                onMouseEnter={() => props.onHoverNode(owner ?? null)}
                onClick={() => owner && props.onSelectNode(owner)}
              >
                <span className="wfb-ln">{i + 1}</span>
                <span className="wfb-lc">
                  {toks.map((t, j) =>
                    t.c ? (
                      <span key={j} className={`wfb-tk-${t.c}`}>
                        {t.t}
                      </span>
                    ) : (
                      t.t
                    ),
                  )}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <div className="wfb-checks" data-testid="wfb-checks">
        <div className="wfb-checks-head">
          <strong>Checks</strong>
          <span className="wfb-counts">
            {counts.error > 0 && (
              <span className="is-error">
                {counts.error} error{counts.error > 1 ? "s" : ""}
              </span>
            )}
            {counts.warning > 0 && (
              <span className="is-warning">
                {counts.warning} warning{counts.warning > 1 ? "s" : ""}
              </span>
            )}
            {counts.info > 0 && (
              <span className="is-info">
                {counts.info} note{counts.info > 1 ? "s" : ""}
              </span>
            )}
            {result.issues.length === 0 && <span className="is-ok">looks good</span>}
          </span>
        </div>
        <ul>
          {result.issues.map((iss, i) => (
            <li
              key={i}
              className={`is-${iss.level} ${iss.nodeId ? "is-clickable" : ""}`}
              onClick={() => iss.nodeId && props.onSelectNode(iss.nodeId)}
              onMouseEnter={() => iss.nodeId && props.onHoverNode(iss.nodeId)}
              onMouseLeave={() => props.onHoverNode(null)}
            >
              <span className="wfb-iss-icon">
                {iss.level === "error" ? "✕" : iss.level === "warning" ? "!" : "i"}
              </span>
              <span dangerouslySetInnerHTML={{ __html: md(iss.message) }} />
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}

/**
 * A plain textarea over the same highlighter the read-only view uses, so the text stays at full
 * contrast in light and dark mode. Paste works as in any textarea; Tab indents by two spaces.
 */
function YamlEditor(props: { value: string; onChange: (v: string) => void }) {
  const lines = highlightLines(props.value);
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Tab" || e.shiftKey) return;
    e.preventDefault();
    const el = e.currentTarget;
    const { selectionStart: a, selectionEnd: b, value } = el;
    const next = value.slice(0, a) + "  " + value.slice(b);
    props.onChange(next);
    requestAnimationFrame(() => el.setSelectionRange(a + 2, a + 2));
  };
  return (
    <div className="wfb-editor">
      <pre className="wfb-editor-hl" aria-hidden="true">
        {lines.map((toks, i) => (
          <span key={i}>
            {toks.map((t, j) =>
              t.c ? (
                <span key={j} className={`wfb-tk-${t.c}`}>
                  {t.t}
                </span>
              ) : (
                t.t
              ),
            )}
            {"\n"}
          </span>
        ))}
        {/* keeps the overlay as tall as the textarea when the text ends in a newline */}
        {" "}
      </pre>
      <textarea
        id="wfb-yaml-editor"
        data-testid="wfb-yaml-editor"
        aria-label="Workflow YAML"
        className="wfb-editor-input"
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        placeholder="Paste or type a workflow definition"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        onKeyDown={onKeyDown}
        autoFocus
      />
    </div>
  );
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const md = (s: string) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>");
