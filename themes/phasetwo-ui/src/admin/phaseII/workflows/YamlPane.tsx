import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { useTranslation } from "react-i18next";
import YAML from "yaml";
import { Alert, Button, Tooltip } from "@patternfly/react-core";
import {
  AngleDoubleLeftIcon,
  AngleDoubleRightIcon,
  CopyIcon,
  DownloadIcon,
  PencilAltIcon,
  UploadIcon,
} from "@patternfly/react-icons";
import type { Catalog } from "./catalog";
import type { Issue, IssueAction, YamlResult } from "./model";
import { Timeline } from "./Timeline";

interface Props {
  result: YamlResult;
  catalog: Catalog;
  highlight: string | null;
  readOnly?: boolean;
  /** The workflow's name, for the downloaded file. */
  name: string;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onHoverNode: (id: string | null) => void;
  onSelectNode: (id: string) => void;
  /** Rebuild the canvas from YAML; throws when the text cannot be used. */
  onApply: (yaml: string) => void;
  onCopy: () => void;
  onAction: (action: IssueAction, nodeId?: string) => void;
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

/** True when the text has YAML comments, which the builder does not keep. */
function hasComments(text: string): boolean {
  try {
    const doc = YAML.parseDocument(text);
    if (doc.commentBefore || doc.comment) return true;
    let found = false;
    YAML.visit(doc, (_, node) => {
      const n = node as { comment?: string | null; commentBefore?: string | null } | null;
      if (n && (n.comment || n.commentBefore)) {
        found = true;
        return YAML.visit.BREAK;
      }
    });
    return found;
  } catch {
    return false;
  }
}

const ACTION_KEYS: Record<IssueAction, string> = {
  "focus-name": "wfbActionSetName",
  "add-trigger": "wfbActionAddTrigger",
  "add-step": "wfbActionAddStep",
  "add-condition": "wfbActionAddCondition",
  "fix-restart": "wfbActionFixRestart",
};

export function YamlPane(props: Props) {
  const { t } = useTranslation();
  const { result, highlight } = props;
  const [tab, setTab] = useState<"yaml" | "timeline">("yaml");
  const [editing, setEditingState] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const codeRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lines = highlightLines(result.yaml);
  const range = highlight ? result.nodeLines.get(highlight) : undefined;
  const draftHasComments = useMemo(() => editing && hasComments(draft), [editing, draft]);

  const setEditing = (v: boolean) => {
    setEditingState(v);
    props.onEditingChange?.(v);
  };

  const startEditing = (text: string) => {
    setTab("yaml");
    setDraft(text);
    setError(null);
    setEditing(true);
  };

  useEffect(() => {
    if (!range || !codeRef.current) return;
    const el = codeRef.current.querySelector<HTMLElement>(`[data-line="${range[0]}"]`);
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [range?.[0], range?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = { error: 0, warning: 0, info: 0 };
  result.issues.forEach((i) => counts[i.level]++);

  const message = (iss: Issue) => {
    if (iss.text) return iss.text;
    const values: Record<string, string | number> = { ...iss.values };
    for (const [k, key] of Object.entries(iss.valueKeys ?? {})) values[k] = t(key);
    return t(iss.key, values);
  };

  const download = () => {
    const blob = new Blob([result.yaml], { type: "application/yaml" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    const base = props.name.trim().replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "") || "workflow";
    a.download = `${base}.yaml`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
    startEditing(await file.text());
    if (fileRef.current) fileRef.current.value = "";
  };

  if (props.collapsed)
    return (
      <aside className="wfb-yaml is-collapsed" data-testid="wfb-yaml-pane">
        <button
          type="button"
          className="wfb-yaml-rail"
          aria-label={t("wfbShowYaml")}
          title={t("wfbShowYaml")}
          data-testid="wfb-yaml-expand"
          onClick={props.onToggleCollapsed}
        >
          <AngleDoubleLeftIcon />
          <span className="wfb-yaml-rail-label">{t("wfbYamlShort")}</span>
          {counts.error > 0 && <span className="wfb-rail-count is-error">{counts.error}</span>}
          {counts.error === 0 && counts.warning > 0 && (
            <span className="wfb-rail-count is-warning">{counts.warning}</span>
          )}
        </button>
      </aside>
    );

  return (
    <aside className="wfb-yaml" data-testid="wfb-yaml-pane">
      {props.onResizeStart && (
        <div
          className="wfb-yaml-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label={t("wfbResizeYaml")}
          title={t("wfbResizeYaml")}
          data-testid="wfb-yaml-resizer"
          onPointerDown={props.onResizeStart}
        />
      )}
      <div className="wfb-pane-head">
        <div className="wfb-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "yaml"}
            className={tab === "yaml" ? "is-active" : ""}
            data-testid="wfb-tab-yaml"
            onClick={() => setTab("yaml")}
          >
            {t("wfbYamlShort")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "timeline"}
            className={tab === "timeline" ? "is-active" : ""}
            disabled={editing}
            data-testid="wfb-tab-timeline"
            onClick={() => setTab("timeline")}
          >
            {t("wfbTimeline")}
          </button>
        </div>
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
                {t("wfbApplyToCanvas")}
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
                {t("cancel")}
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
                  onClick={() => startEditing(result.yaml)}
                >
                  {t("wfbEditYaml")}
                </Button>
              )}
              <Tooltip content={t("wfbCopyYaml")}>
                <Button size="sm" variant="plain" aria-label={t("wfbCopyYaml")} onClick={props.onCopy}>
                  <CopyIcon />
                </Button>
              </Tooltip>
              <Tooltip content={t("wfbDownloadYaml")}>
                <Button
                  size="sm"
                  variant="plain"
                  aria-label={t("wfbDownloadYaml")}
                  data-testid="wfb-yaml-download"
                  onClick={download}
                >
                  <DownloadIcon />
                </Button>
              </Tooltip>
              {!props.readOnly && (
                <Tooltip content={t("wfbUploadYaml")}>
                  <Button
                    size="sm"
                    variant="plain"
                    aria-label={t("wfbUploadYaml")}
                    data-testid="wfb-yaml-upload"
                    onClick={() => fileRef.current?.click()}
                  >
                    <UploadIcon />
                  </Button>
                </Tooltip>
              )}
              <input
                ref={fileRef}
                type="file"
                accept=".yaml,.yml,.json,application/yaml,text/yaml,application/json"
                hidden
                data-testid="wfb-yaml-file"
                onChange={(e) => upload(e.target.files?.[0])}
              />
              <Tooltip content={t("wfbHideYaml")}>
                <Button
                  size="sm"
                  variant="plain"
                  aria-label={t("wfbHideYaml")}
                  data-testid="wfb-yaml-collapse"
                  onClick={props.onToggleCollapsed}
                >
                  <AngleDoubleRightIcon />
                </Button>
              </Tooltip>
            </>
          )}
        </div>
      </div>

      {editing ? (
        <div className="wfb-yaml-edit">
          {error && <Alert isInline isPlain variant="danger" title={error} data-testid="wfb-yaml-error" />}
          {draftHasComments && (
            <Alert
              isInline
              isPlain
              variant="warning"
              title={t("wfbCommentsDropped")}
              data-testid="wfb-yaml-comments"
            />
          )}
          <YamlEditor value={draft} onChange={setDraft} />
        </div>
      ) : tab === "timeline" ? (
        <Timeline
          chain={result.chain}
          catalog={props.catalog}
          highlight={highlight}
          onHoverNode={props.onHoverNode}
          onSelectNode={props.onSelectNode}
        />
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
                  {toks.map((tk, j) =>
                    tk.c ? (
                      <span key={j} className={`wfb-tk-${tk.c}`}>
                        {tk.t}
                      </span>
                    ) : (
                      tk.t
                    ),
                  )}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <div className="wfb-checks" data-testid="wfb-checks" aria-live="polite">
        <div className="wfb-checks-head">
          <strong>{t("wfbChecks")}</strong>
          <span className="wfb-counts">
            {counts.error > 0 && <span className="is-error">{t("wfbErrorCount", { count: counts.error })}</span>}
            {counts.warning > 0 && (
              <span className="is-warning">{t("wfbWarningCount", { count: counts.warning })}</span>
            )}
            {counts.info > 0 && <span className="is-info">{t("wfbNoteCount", { count: counts.info })}</span>}
            {result.issues.length === 0 && <span className="is-ok">{t("wfbLooksGood")}</span>}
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
              <span className="wfb-iss-icon" aria-hidden="true">
                {iss.level === "error" ? "✕" : iss.level === "warning" ? "!" : "i"}
              </span>
              <span className="wfb-iss-text">
                <span dangerouslySetInnerHTML={{ __html: md(message(iss)) }} />
                {iss.action && !props.readOnly && (
                  <Button
                    variant="link"
                    isInline
                    size="sm"
                    className="wfb-iss-action"
                    data-testid={`wfb-action-${iss.action}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      props.onAction(iss.action!, iss.nodeId);
                    }}
                  >
                    {t(ACTION_KEYS[iss.action])}
                  </Button>
                )}
              </span>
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
  const { t } = useTranslation();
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
            {toks.map((tk, j) =>
              tk.c ? (
                <span key={j} className={`wfb-tk-${tk.c}`}>
                  {tk.t}
                </span>
              ) : (
                tk.t
              ),
            )}
            {"\n"}
          </span>
        ))}
        {/* keeps the overlay as tall as the textarea when the text ends in a newline */}{" "}
      </pre>
      <textarea
        id="wfb-yaml-editor"
        data-testid="wfb-yaml-editor"
        aria-label={t("wfbYamlEditorLabel")}
        className="wfb-editor-input"
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        placeholder={t("wfbYamlEditorPlaceholder")}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        onKeyDown={onKeyDown}
        autoFocus
      />
    </div>
  );
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const md = (s: string) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>");
