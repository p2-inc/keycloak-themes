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
  isFresh,
  loadRealmIndex,
  searchRealm,
  type RealmIndex,
  type RealmIndexContext,
} from "./realm-index";
import { rankItems } from "./score";
import { buildStaticItems } from "./static-index";
import { SECTION_BADGE, type QuickFindItem, type Section } from "./types";

import "./quick-find.css";

/** Most rows rendered for a query. Keep typing to narrow. */
const MAX_RESULTS = 50;
const MAX_RECENT = 6;
const SERVER_SEARCH_DELAY_MS = 250;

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
 * never sees them. Users are never stored (names and emails stay out of
 * browser storage), and every recent row is re-checked against what the
 * admin can see now before it is shown.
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
  if (!adminId || item.section === "Users") return;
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
    Users: "users",
    "Identity providers": "identityProviders",
    "Authentication flows": "flows",
    "User federation": "federation",
  };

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
 * clients, roles, groups, identity providers, flows, federation providers,
 * organizations and users, links to the docs, and offers to hand the task to
 * an agent through the Phase Two MCP server.
 *
 * Mounted once, from the masthead (PageHeader.tsx). It owns its trigger and
 * its dialog, so no other component needs to know it exists.
 */
export function QuickFind() {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [active, setActive] = useState(0);
  const query = useDeferredValue(search);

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

  const staticItems = useMemo(
    () =>
      buildStaticItems({
        realm,
        isMasterRealm: realm === environment.masterRealm,
        canSeePage,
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
    ],
  );

  const indexContext = useMemo<RealmIndexContext>(
    () => ({
      adminClient,
      phaseTwo,
      realm,
      realmId: realmRepresentation?.id,
      can: {
        clients: canSeePage("/clients"),
        clientScopes: canSeePage("/client-scopes"),
        roles: canSeePage("/roles"),
        groups: canSeePage("/groups"),
        users: canSeePage("/users"),
        identityProviders: canSeePage("/identity-providers"),
        flows: canSeePage("/authentication"),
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
      canSeePage,
      organizationsOn,
      phaseTwoOrgsOn,
    ],
  );

  // The loaded index, tagged with its realm so a realm switch never shows the
  // previous realm's rows. `needsLoad` is set when the dialog opens on a
  // stale (or missing) index and cleared when the load lands.
  const [loaded, setLoaded] = useState<{ realm: string; index: RealmIndex }>();
  const [needsLoad, setNeedsLoad] = useState(false);
  const realmIndex =
    loaded?.realm === realm ? loaded.index : cachedRealmIndex(realm);
  const loading = open && needsLoad;

  useEffect(() => {
    if (!open || !needsLoad) return;
    let cancelled = false;
    loadRealmIndex(indexContext)
      .then((index) => {
        if (cancelled) return;
        setLoaded({ realm, index });
        setNeedsLoad(false);
      })
      .catch(() => !cancelled && setNeedsLoad(false));
    return () => {
      cancelled = true;
    };
  }, [open, needsLoad, realm, indexContext]);

  // Server search for users and for collections too large to preload. Hits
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
        if (item.section === "Pages" || item.section === "Settings") {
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
      return [
        ...recent.map((item, i) => ({
          kind: "item" as const,
          item,
          heading: i === 0 ? "Recent" : undefined,
        })),
        ...pages.map((item, i) => ({
          kind: "item" as const,
          item,
          heading: i === 0 ? "Go to" : undefined,
        })),
        { kind: "agent", heading: "Phase Two" },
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
      heading: i === 0 ? "Results" : undefined,
    }));
    result.push({ kind: "docs", heading: "More" });
    result.push({ kind: "agent" });
    return result;
  }, [
    query,
    adminId,
    realm,
    staticItems,
    indexContext.can,
    realmIndex,
    serverHits,
  ]);

  /* ---- open / close ----------------------------------------------------- */

  const show = useCallback(() => {
    returnFocus.current = document.activeElement as HTMLElement | null;
    setActive(0);
    setNeedsLoad(!isFresh(realm));
    setOpen(true);
  }, [realm]);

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
      navigate(item.to);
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
      addAlert(
        "Copied an agent prompt. Paste it into Claude Code, Cursor or Codex.",
      );
    } catch {
      window.open(AGENT_SETUP_GUIDE_URL, "_blank", "noopener");
    }
  }, [realm, environment.serverBaseUrl, query, close, addAlert]);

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
        aria-label="Quick find"
        aria-keyshortcuts="Meta+K Control+K /"
        title={`Search pages, settings and realm data (${SHORTCUT})`}
      >
        <SearchGlyph />
        <span className="p2-qf-trigger__label">Search</span>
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
              aria-label="Quick find"
            >
              <div className="p2-qf__search">
                <SearchGlyph />
                <input
                  ref={inputRef}
                  className="p2-qf__input"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setActive(0);
                  }}
                  onKeyDown={onInputKeyDown}
                  placeholder="Search pages, settings, clients, users…"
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
                    Loading realm…
                  </span>
                )}
              </div>

              <div
                ref={listRef}
                id="p2-qf-list"
                className="p2-qf__list"
                role="listbox"
                aria-label="Results"
              >
                {query.trim() !== "" && !hasResults && (
                  <p className="p2-qf__empty">
                    Nothing in <strong>{realm}</strong> matches “{query.trim()}
                    ”.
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
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="p2-qf__footer">
                <span>
                  <kbd className="p2-qf-kbd">↑</kbd>
                  <kbd className="p2-qf-kbd">↓</kbd> move
                </span>
                <span>
                  <kbd className="p2-qf-kbd">↵</kbd> open
                </span>
                <span>
                  <kbd className="p2-qf-kbd">⇧↵</kbd> docs
                </span>
                <span>
                  <kbd className="p2-qf-kbd">esc</kbd> close
                </span>
                <span className="p2-qf__footer-users">
                  Users match exact username, email or ID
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
}: {
  row: Row;
  query: string;
  realm: string;
  highlightAgent: boolean;
}) {
  if (row.kind === "docs") {
    return (
      <>
        <span className="p2-qf__label">
          Search the Phase Two docs for “{query.trim()}”
        </span>
        <span className="p2-qf__badge">Docs ↗</span>
      </>
    );
  }
  if (row.kind === "agent") {
    const task = query.trim();
    return (
      <>
        <span className={`p2-qf__label${highlightAgent ? " is-strong" : ""}`}>
          {task ? <>Ask your agent: “{task}”</> : "Have your agent do it"}
          <span className="p2-qf__context">
            {" "}
            — copies a prompt that connects the Phase Two MCP server to {realm}
          </span>
        </span>
        <span className="p2-qf__badge">Agent</span>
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
      {item.docsUrl && (
        <a
          className="p2-qf__docs"
          href={item.docsUrl}
          target="_blank"
          rel="noopener noreferrer"
          tabIndex={-1}
          onClick={(e) => e.stopPropagation()}
        >
          Docs ↗
        </a>
      )}
      <span className="p2-qf__badge">{SECTION_BADGE[item.section]}</span>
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
