import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useAlerts, useEnvironment } from "@/shared/keycloak-ui-shared";
import { useAdminClient } from "../../admin-client";
import { useAccess } from "../../context/access/Access";
import { useWhoAmI } from "../../context/whoami/WhoAmI";
import { useRealm } from "../../context/realm-context/RealmContext";
import type { Environment } from "../../environment-types";
import { routes } from "../../routes";
import useIsFeatureEnabled, { Feature } from "../../utils/useIsFeatureEnabled";
import { usePhaseTwoClient } from "../api/client";
import { hasOrganizationsAccess } from "../access/access";
import {
  AGENT_SETUP_GUIDE_URL,
  buildAgentPrompt,
  docsSearchUrl,
  matchesAgentKeywords,
} from "./agent";
import {
  cachedRealmIndex,
  ensureRealmIndex,
  indexKey,
  isFresh,
  searchRealm,
  type RealmIndexContext,
} from "./realm-index";
import { rankItems } from "./score";
import { buildStaticItems } from "./static-index";
import { SECTION_BADGE_KEY, type QuickFindItem, type Section } from "./types";

import "./quick-find.css";

/** Most rows rendered for a query. Keep typing to narrow. */
const MAX_RESULTS = 50;
const MAX_RECENT = 6;
const SERVER_SEARCH_DELAY_MS = 250;
/** Fallback delay before the background preload where requestIdleCallback is missing. */
const PRELOAD_FALLBACK_MS = 1500;

/**
 * Row selected when the list changes. With no query the agent row sits on
 * top, so selection starts on the first destination under it.
 */
const firstRow = (query: string) => (query.trim() ? 0 : 1);

const IS_MAC =
  typeof navigator !== "undefined" &&
  /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
const SHORTCUT = IS_MAC ? "⌘K" : "Ctrl K";

/** A row in the list: a destination, or one of the two trailing actions. */
type Row =
  | { kind: "item"; item: QuickFindItem; heading?: string }
  | { kind: "docs"; heading?: string }
  | { kind: "agent"; heading?: string };

const isEditable = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    el.isContentEditable ||
    // Monaco and other code editors render into a div with a textarea inside.
    !!el.closest?.("[role='textbox'], .monaco-editor")
  );
};

/* ---- recents -------------------------------------------------------------
 * A per-browser convenience, so storage failures are ignored. Keyed by the
 * signed-in admin as well as the realm, so another admin on the same browser
 * never sees them, and every recent row is re-checked against what the admin
 * can see now before it is shown.
 */

const recentKey = (adminId: string, realm: string) =>
  `p2-quick-find-recent:${adminId}:${realm}`;

function readRecent(adminId: string, realm: string): QuickFindItem[] {
  if (!adminId) return [];
  try {
    const raw = localStorage.getItem(recentKey(adminId, realm));
    return raw ? (JSON.parse(raw) as QuickFindItem[]) : [];
  } catch {
    return [];
  }
}

function pushRecent(adminId: string, realm: string, item: QuickFindItem) {
  if (!adminId) return;
  try {
    const next = [
      item,
      ...readRecent(adminId, realm).filter((r) => r.id !== item.id),
    ].slice(0, MAX_RECENT);
    localStorage.setItem(recentKey(adminId, realm), JSON.stringify(next));
  } catch {
    // private window or storage blocked: recents just don't persist
  }
}

/** Which realm-index permission a section needs, for re-checking recents. */
const SECTION_ACCESS: Partial<Record<Section, keyof RealmIndexContext["can"]>> =
  {
    Clients: "clients",
    "Client scopes": "clientScopes",
    "Realm roles": "roles",
    Groups: "groups",
    "Identity providers": "identityProviders",
    "Authentication flows": "flows",
    "Required actions": "requiredActions",
    "User federation": "federation",
  };

/* ---- landing on a field ---------------------------------------------------
 * After navigating, bring the picked field into view. The page renders
 * asynchronously (lazy routes, data loads), so this polls briefly for an
 * element whose text is the field's label: a sub-tab is clicked, anything
 * else (form label, panel title, table cell) is scrolled to the middle of the
 * screen and flashed.
 */

const FOCUS_TIMEOUT_MS = 4000;
const FOCUS_POLL_MS = 120;
const FLASH_MS = 2200;

function flash(el: Element) {
  el.classList.remove("p2-qf-flash");
  // Restart the animation if the same element is picked twice in a row.
  void (el as HTMLElement).offsetWidth;
  el.classList.add("p2-qf-flash");
  setTimeout(() => el.classList.remove("p2-qf-flash"), FLASH_MS);
}

function focusOnPage(text: string) {
  const target = text.trim().toLowerCase();
  const started = Date.now();
  const same = (el: Element) => el.textContent?.trim().toLowerCase() === target;

  const attempt = () => {
    const main = document.querySelector("main") ?? document.body;

    const tab = [
      ...main.querySelectorAll<HTMLElement>(".pf-v5-c-tabs__link"),
    ].find(same);
    if (tab) {
      const current = tab
        .closest(".pf-v5-c-tabs__item")
        ?.classList.contains("pf-m-current");
      if (!current) tab.click();
      tab.scrollIntoView({ block: "nearest" });
      flash(tab);
      return true;
    }

    const match = [
      ...main.querySelectorAll<HTMLElement>(
        ".pf-v5-c-form__label-text, .kc-form-panel__title, .pf-v5-c-card__title-text, .pf-v5-c-title, td",
      ),
    ].find(same);
    if (match) {
      const box =
        match.closest(".pf-v5-c-form__group, tr, .pf-v5-c-card") ?? match;
      box.scrollIntoView({ block: "center", behavior: "smooth" });
      flash(box);
      return true;
    }
    return false;
  };

  const tick = () => {
    if (attempt() || Date.now() - started > FOCUS_TIMEOUT_MS) return;
    setTimeout(tick, FOCUS_POLL_MS);
  };
  setTimeout(tick, FOCUS_POLL_MS);
}

/* ---- access, the same rule the nav uses ---------------------------------- */

function useCanSeePage() {
  const { hasAccess } = useAccess();
  return useCallback(
    (path: string) => {
      const route = routes.find(
        (r) => r.path.replace(/\/:.+?(\?|(?:(?!\/).)*|$)/g, "") === path,
      );
      if (!route) return false;
      const access = route.handle.access;
      return access instanceof Array ? hasAccess(...access) : hasAccess(access);
    },
    [hasAccess],
  );
}

/**
 * Quick find: one search box for the whole console. ⌘K / Ctrl K or "/" opens
 * it from anywhere; it jumps to pages, settings tabs and the realm's own
 * clients, roles, groups, identity providers, flows, federation providers
 * and organizations, links to the docs, and offers to hand the task to an
 * agent through the Phase Two MCP server. Users are not searched; the Users
 * page is.
 *
 * The realm data is preloaded in the background once the console is idle
 * after a realm loads, and refreshed in the background when it goes stale, so
 * opening the dialog never waits on the network.
 *
 * Mounted once, from the masthead (PageHeader.tsx). It owns its trigger and
 * its dialog, so no other component needs to know it exists.
 */
export function QuickFind() {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [active, setActive] = useState(0);
  const query = useDeferredValue(search);

  const { t } = useTranslation();
  const navigate = useNavigate();
  const { addAlert } = useAlerts();
  const { environment } = useEnvironment<Environment>();
  const { adminClient } = useAdminClient();
  const phaseTwo = usePhaseTwoClient();
  const { realm, realmRepresentation } = useRealm();
  const { hasAccess, hasSomeAccess } = useAccess();
  const canSeePage = useCanSeePage();
  const { whoAmI } = useWhoAmI();
  const adminId = whoAmI.userId;
  const isFeatureEnabled = useIsFeatureEnabled();

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  const organizationsOn =
    isFeatureEnabled(Feature.Organizations) &&
    !!realmRepresentation?.organizationsEnabled;
  const phaseTwoOrgsOn = hasAccess(hasOrganizationsAccess);

  /* ---- index ------------------------------------------------------------ */

  const indexContext = useMemo<RealmIndexContext>(
    () => ({
      adminClient,
      phaseTwo,
      realm,
      realmId: realmRepresentation?.id,
      adminId,
      can: {
        clients: canSeePage("/clients"),
        clientScopes: canSeePage("/client-scopes"),
        roles: canSeePage("/roles"),
        groups: canSeePage("/groups"),
        identityProviders: canSeePage("/identity-providers"),
        flows: canSeePage("/authentication"),
        requiredActions: canSeePage("/authentication"),
        federation: canSeePage("/user-federation"),
        organizations: organizationsOn && canSeePage("/organizations"),
        phaseTwoOrgs: phaseTwoOrgsOn,
      },
      authFetch: async (path: string) =>
        fetch(`${adminClient.baseUrl.replace(/\/?$/, "/")}${path}`, {
          headers: {
            Authorization: `Bearer ${await adminClient.getAccessToken()}`,
          },
        }),
    }),
    [
      adminClient,
      phaseTwo,
      realm,
      realmRepresentation?.id,
      adminId,
      canSeePage,
      organizationsOn,
      phaseTwoOrgsOn,
    ],
  );

  // The index lives in realm-index's cache, keyed by admin, realm and access.
  // `indexVersion` re-reads it when a load lands.
  const key = indexKey(indexContext);
  const [indexVersion, setIndexVersion] = useState(0);
  const realmIndex = useMemo(
    () => cachedRealmIndex(key),
    // indexVersion is the signal that the cache under `key` changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, indexVersion],
  );

  // Preload once the console is idle after a realm (or access) change, and
  // again on open if the cached copy has gone stale. Either way it runs in
  // the background: the dialog shows what is cached and updates in place.
  const refresh = useCallback(() => {
    if (isFresh(key)) return;
    ensureRealmIndex(indexContext)
      .then(() => setIndexVersion((v) => v + 1))
      .catch(() => undefined);
  }, [key, indexContext]);

  useEffect(() => {
    if (!realmRepresentation?.id) return;
    const idle = window.requestIdleCallback;
    if (idle) {
      const handle = idle(refresh, { timeout: 5000 });
      return () => window.cancelIdleCallback(handle);
    }
    const timer = setTimeout(refresh, PRELOAD_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [realmRepresentation?.id, refresh]);

  const loading = open && !realmIndex;

  // clientIds in the realm, so extension rows that need a client (the admin
  // portal, the IdP wizard) only show where that extension is installed.
  const clientIds = useMemo(
    () =>
      new Set(
        (realmIndex?.items ?? [])
          .filter((i) => i.section === "Clients")
          .map((i) => i.label),
      ),
    [realmIndex],
  );

  const staticItems = useMemo(
    () =>
      buildStaticItems({
        realm,
        isMasterRealm: realm === environment.masterRealm,
        canSeePage,
        t,
        serverBaseUrl: environment.serverBaseUrl,
        clientIds,
        flags: {
          organizations: organizationsOn,
          // Same gate as the Workflows nav item.
          workflows:
            hasSomeAccess("realm-admin", "admin") &&
            isFeatureEnabled(Feature.Workflows),
          permissions:
            isFeatureEnabled(Feature.AdminFineGrainedAuthzV2) &&
            !!realmRepresentation?.adminPermissionsEnabled,
          phaseTwoOrgs: phaseTwoOrgsOn,
        },
      }),
    [
      realm,
      environment.masterRealm,
      canSeePage,
      organizationsOn,
      phaseTwoOrgsOn,
      hasSomeAccess,
      isFeatureEnabled,
      realmRepresentation?.adminPermissionsEnabled,
      t,
      environment.serverBaseUrl,
      clientIds,
    ],
  );

  // Server search for collections too large to preload. Hits
  // are kept with the query they answer, so stale hits are simply ignored.
  const [server, setServer] = useState<{
    query: string;
    hits: QuickFindItem[];
  }>();
  const serverHits = useMemo(
    () => (server && server.query === query ? server.hits : []),
    [server, query],
  );
  useEffect(() => {
    if (!open || query.trim().length < 2) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      searchRealm(indexContext, query, realmIndex?.partial ?? [])
        .then((hits) => !cancelled && setServer({ query, hits }))
        .catch(() => undefined);
    }, SERVER_SEARCH_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, query, indexContext, realmIndex?.partial]);

  /* ---- rows ------------------------------------------------------------- */

  const rows = useMemo<Row[]>(() => {
    const q = query.trim();
    if (q === "") {
      const staticIds = new Set(staticItems.map((i) => i.id));
      const recent = readRecent(adminId, realm).filter((item) => {
        if (
          item.section === "Pages" ||
          item.section === "Settings" ||
          item.section === "Fields" ||
          item.section === "Extensions" ||
          item.section === "Docs"
        ) {
          return staticIds.has(item.id);
        }
        if (item.section === "Organizations") {
          return item.id.includes(":p2:")
            ? indexContext.can.phaseTwoOrgs
            : indexContext.can.organizations;
        }
        const need = SECTION_ACCESS[item.section];
        return !!need && indexContext.can[need];
      });
      const pages = staticItems.filter((i) => i.section === "Pages");
      // The agent row leads, so it's in view the moment the dialog opens; the
      // first destination below it starts selected (see firstRow).
      return [
        { kind: "agent", heading: t("quickFindPhaseTwo") },
        ...recent.map((item, i) => ({
          kind: "item" as const,
          item,
          heading: i === 0 ? t("recent") : undefined,
        })),
        ...pages.map((item, i) => ({
          kind: "item" as const,
          item,
          heading: i === 0 ? t("quickFindGoTo") : undefined,
        })),
      ];
    }

    const seen = new Set<string>();
    const pool = [
      ...staticItems,
      ...(realmIndex?.items ?? []),
      ...serverHits,
    ].filter((i) => {
      if (seen.has(i.id)) return false;
      seen.add(i.id);
      return true;
    });
    const ranked = rankItems(pool, q, MAX_RESULTS);
    const result: Row[] = ranked.map((item, i) => ({
      kind: "item",
      item,
      heading: i === 0 ? t("results") : undefined,
    }));
    result.push({ kind: "agent", heading: t("quickFindMore") });
    result.push({ kind: "docs" });
    return result;
  }, [
    query,
    adminId,
    realm,
    staticItems,
    indexContext.can,
    realmIndex,
    serverHits,
    t,
  ]);

  /* ---- open / close ----------------------------------------------------- */

  const show = useCallback(() => {
    returnFocus.current = document.activeElement as HTMLElement | null;
    setActive(firstRow(""));
    setOpen(true);
    refresh();
  }, [refresh]);

  const close = useCallback(() => {
    setOpen(false);
    setSearch("");
    returnFocus.current?.focus?.();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isK =
        event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey);
      const isSlash =
        event.key === "/" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !isEditable(event.target);
      if (!isK && !isSlash) return;
      event.preventDefault();
      if (open && isK) close();
      else if (!open) show();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, show, close]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Keep the active row in view while arrowing through a long list.
  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-row="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  /* ---- actions ---------------------------------------------------------- */

  const openItem = useCallback(
    (item: QuickFindItem) => {
      pushRecent(adminId, realm, item);
      close();
      if (item.to) {
        navigate(item.to);
        if (item.focus) focusOnPage(item.focus);
      } else if (item.href) {
        window.open(item.href, "_blank", "noopener");
      }
    },
    [adminId, realm, close, navigate],
  );

  const copyAgentPrompt = useCallback(async () => {
    const prompt = buildAgentPrompt({
      realm,
      serverUrl: environment.serverBaseUrl,
      task: query,
    });
    close();
    try {
      await navigator.clipboard.writeText(prompt);
      addAlert(t("quickFindAgentCopied"));
    } catch {
      window.open(AGENT_SETUP_GUIDE_URL, "_blank", "noopener");
    }
  }, [realm, environment.serverBaseUrl, query, close, addAlert, t]);

  const activate = useCallback(
    (row: Row, docs = false) => {
      if (row.kind === "item") {
        if (docs && row.item.docsUrl) {
          window.open(row.item.docsUrl, "_blank", "noopener");
          return;
        }
        openItem(row.item);
      } else if (row.kind === "docs") {
        window.open(docsSearchUrl(query), "_blank", "noopener");
        close();
      } else {
        void copyAgentPrompt();
      }
    },
    [openItem, query, close, copyAgentPrompt],
  );

  const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((a) => Math.min(a + 1, rows.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const row = rows[active];
      if (row) activate(row, event.shiftKey);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  };

  const hasResults = rows.some((r) => r.kind === "item");
  const showAgentHint = query.trim() !== "" && matchesAgentKeywords(query);

  /* ---- render ----------------------------------------------------------- */

  return (
    <>
      <button
        type="button"
        className="p2-qf-trigger"
        onClick={show}
        aria-label={t("quickFindTitle")}
        aria-keyshortcuts="Meta+K Control+K /"
        title={t("quickFindTooltip", { shortcut: SHORTCUT })}
      >
        <SearchGlyph />
        <span className="p2-qf-trigger__label">{t("quickFindSearch")}</span>
        <kbd className="p2-qf-kbd">{SHORTCUT}</kbd>
      </button>

      {open &&
        createPortal(
          <div
            className="p2-qf-backdrop"
            onMouseDown={(e) => e.target === e.currentTarget && close()}
          >
            <div
              className="p2-qf"
              role="dialog"
              aria-modal="true"
              aria-label={t("quickFindTitle")}
            >
              <div className="p2-qf__search">
                <SearchGlyph />
                <input
                  ref={inputRef}
                  className="p2-qf__input"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setActive(firstRow(e.target.value));
                  }}
                  onKeyDown={onInputKeyDown}
                  placeholder={t("quickFindPlaceholder")}
                  role="combobox"
                  aria-expanded="true"
                  aria-controls="p2-qf-list"
                  aria-activedescendant={
                    rows[active] ? `p2-qf-row-${active}` : undefined
                  }
                  autoComplete="off"
                  spellCheck={false}
                />
                {loading && (
                  <span className="p2-qf__loading" aria-live="polite">
                    {t("quickFindLoading")}
                  </span>
                )}
              </div>

              <div
                ref={listRef}
                id="p2-qf-list"
                className="p2-qf__list"
                role="listbox"
                aria-label={t("results")}
              >
                {query.trim() !== "" && !hasResults && (
                  <p className="p2-qf__empty">
                    {t("quickFindNoResults", { realm, query: query.trim() })}
                  </p>
                )}
                {rows.map((row, index) => (
                  <div key={rowKey(row, index)}>
                    {row.heading && (
                      <div className="p2-qf__heading">{row.heading}</div>
                    )}
                    <div
                      id={`p2-qf-row-${index}`}
                      data-row={index}
                      role="option"
                      aria-selected={index === active}
                      className={`p2-qf__row${index === active ? " is-active" : ""}`}
                      onMouseMove={() => index !== active && setActive(index)}
                      onClick={() => activate(row)}
                    >
                      <RowBody
                        row={row}
                        query={query}
                        realm={realm}
                        highlightAgent={showAgentHint}
                        t={t}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="p2-qf__footer">
                <span>
                  <kbd className="p2-qf-kbd">↑</kbd>
                  <kbd className="p2-qf-kbd">↓</kbd> {t("quickFindMove")}
                </span>
                <span>
                  <kbd className="p2-qf-kbd">↵</kbd> {t("quickFindOpen")}
                </span>
                <span>
                  <kbd className="p2-qf-kbd">⇧↵</kbd> {t("quickFindDocs")}
                </span>
                <span>
                  <kbd className="p2-qf-kbd">esc</kbd> {t("quickFindClose")}
                </span>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

const rowKey = (row: Row, index: number) =>
  row.kind === "item"
    ? `${row.heading ?? ""}${row.item.id}`
    : `${row.kind}-${index}`;

function RowBody({
  row,
  query,
  realm,
  highlightAgent,
  t,
}: {
  row: Row;
  query: string;
  realm: string;
  highlightAgent: boolean;
  t: (key: string, options?: Record<string, string>) => string;
}) {
  if (row.kind === "docs") {
    return (
      <>
        <span className="p2-qf__label">
          {t("quickFindSearchDocs", { query: query.trim() })}
        </span>
        <span className="p2-qf__badge">{t("quickFindDocs")} ↗</span>
      </>
    );
  }
  if (row.kind === "agent") {
    const task = query.trim();
    return (
      <>
        <span className={`p2-qf__label${highlightAgent ? " is-strong" : ""}`}>
          {task
            ? t("quickFindAskAgent", { query: task })
            : t("quickFindAgentDefault")}
          <span className="p2-qf__context">
            {" — "}
            {t("quickFindAgentHint", { realm })}
          </span>
        </span>
        <span className="p2-qf__badge">{t("quickFindAgent")}</span>
      </>
    );
  }
  const { item } = row;
  return (
    <>
      <span className="p2-qf__label">
        {item.label}
        {item.context && (
          <span className="p2-qf__context"> {item.context}</span>
        )}
      </span>
      {item.docsUrl && item.docsUrl !== item.href && (
        <a
          className="p2-qf__docs"
          href={item.docsUrl}
          target="_blank"
          rel="noopener noreferrer"
          tabIndex={-1}
          onClick={(e) => e.stopPropagation()}
        >
          {t("quickFindDocs")} ↗
        </a>
      )}
      <span className="p2-qf__badge">
        {t(SECTION_BADGE_KEY[item.section])}
        {item.href && !item.to ? " ↗" : ""}
      </span>
    </>
  );
}

function SearchGlyph() {
  return (
    <svg
      className="p2-qf-glyph"
      viewBox="0 0 16 16"
      width="14"
      height="14"
      aria-hidden="true"
    >
      <circle
        cx="7"
        cy="7"
        r="5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="M11 11l3.5 3.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
