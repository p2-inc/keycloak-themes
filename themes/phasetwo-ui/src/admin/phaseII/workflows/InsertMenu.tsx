import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { SearchIcon } from "@patternfly/react-icons";
import type { Catalog, StepCategory } from "./catalog";
import { STEP_GROUPS, type InsertMode, type PaletteItem } from "./blocks";

interface Props {
  mode: InsertMode;
  catalog: Catalog;
  /** Where to open, in pixels from the canvas's top-left corner. */
  at: { x: number; y: number };
  /** A step category that cannot be added (the workflow already has steps of the other kind). */
  blocked?: StepCategory;
  onPick: (item: PaletteItem) => void;
  onClose: () => void;
}

interface Entry {
  item: PaletteItem;
  label: string;
  description?: string;
  tone: string;
  disabled?: boolean;
}

/** A searchable list of blocks, opened from a "+" on the canvas or from the checks panel. */
export function InsertMenu(props: Props) {
  const { t } = useTranslation();
  const { catalog, mode, onClose } = props;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const match = (...f: (string | undefined)[]) =>
      !q || f.some((x) => x?.toLowerCase().includes(q));
    const out: { title: string; entries: Entry[] }[] = [];
    if (mode === "trigger") {
      const events: Entry[] = catalog.events
        .filter((e) => match(e.label, e.id, e.description))
        .map((e) => ({
          item: { kind: "event", id: e.id },
          label: e.label,
          description: e.description,
          tone: "event",
        }));
      if (match(t("wfbSchedule"), "schedule"))
        events.push({
          item: { kind: "schedule" },
          label: t("wfbSchedule"),
          description: t("wfbScheduleDescription"),
          tone: "schedule",
        });
      if (events.length) out.push({ title: t("wfbTriggers"), entries: events });
      return out;
    }
    for (const [category, key] of STEP_GROUPS) {
      const entries: Entry[] = catalog.steps
        .filter((s) => s.category === category && match(s.label, s.id, s.description))
        .map((s) => ({
          item: { kind: "step", id: s.id },
          label: s.label,
          description: s.description,
          tone: s.tone ?? "step",
          disabled: props.blocked === category,
        }));
      if (entries.length) out.push({ title: t(key), entries });
    }
    return out;
  }, [catalog, mode, query, props.blocked, t]);

  const flat = groups.flatMap((g) => g.entries).filter((e) => !e.disabled);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    // defer, so the click that opened the menu does not close it
    const id = window.setTimeout(() => document.addEventListener("mousedown", onDown), 0);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener("mousedown", onDown);
    };
  }, [onClose]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(flat.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter" && flat[active]) {
      e.preventDefault();
      props.onPick(flat[active].item);
    }
  };

  let index = -1;
  return (
    <div
      ref={ref}
      className="wfb-insert-menu nodrag nowheel nopan"
      style={{ left: props.at.x, top: props.at.y }}
      role="dialog"
      aria-label={mode === "trigger" ? t("wfbAddTrigger") : t("wfbAddStep")}
      data-testid="wfb-insert-menu"
      onKeyDown={onKeyDown}
    >
      <div className="wfb-search">
        <SearchIcon className="wfb-search-icon" />
        <input
          type="search"
          autoFocus
          aria-label={t("wfbSearchBlocks")}
          placeholder={mode === "trigger" ? t("wfbSearchTriggers") : t("wfbSearchSteps")}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
        />
      </div>
      <div className="wfb-insert-list" role="listbox">
        {groups.map((g) => (
          <div key={g.title}>
            <div className="wfb-insert-group">{g.title}</div>
            {g.entries.map((e) => {
              if (!e.disabled) index++;
              const i = index;
              const id = e.item.kind === "schedule" ? "schedule" : e.item.id;
              return (
                <button
                  key={`${e.item.kind}-${id}`}
                  type="button"
                  role="option"
                  aria-selected={!e.disabled && i === active}
                  className={`wfb-insert-item wfb-tone-${e.tone} ${!e.disabled && i === active ? "is-active" : ""}`}
                  disabled={e.disabled}
                  title={e.disabled ? t("wfbCannotMixSteps") : `${e.description ?? ""} (${id})`}
                  data-testid={`wfb-insert-${e.item.kind}-${id}`}
                  onMouseEnter={() => !e.disabled && setActive(i)}
                  onClick={() => props.onPick(e.item)}
                >
                  <span className="wfb-pi-label">{e.label}</span>
                  {e.description && <span className="wfb-insert-desc">{e.description}</span>}
                </button>
              );
            })}
          </div>
        ))}
        {!groups.length && <p className="wfb-hint">{t("wfbNoBlocksMatch", { query: query.trim() })}</p>}
      </div>
    </div>
  );
}
