import type KeycloakAdminClient from "@keycloak/keycloak-admin-client";
import type { Path } from "react-router-dom";
import { toClient } from "../../clients/routes/Client";
import { toClientScope } from "../../client-scopes/routes/ClientScope";
import { toRealmRole } from "../../realm-roles/routes/RealmRole";
import { toGroups } from "../../groups/routes/Groups";
import { toIdentityProvider } from "../../identity-providers/routes/IdentityProvider";
import { toFlow } from "../../authentication/routes/Flow";
import { toUserFederationLdap } from "../../user-federation/routes/UserFederationLdap";
import { toUserFederationKerberos } from "../../user-federation/routes/UserFederationKerberos";
import { toCustomUserFederation } from "../../user-federation/routes/CustomUserFederation";
import { toEditOrganization } from "../../organizations/routes/EditOrganization";
import { toOrg } from "../orgs/routes/Org";
import type { PhaseTwoClient } from "../api/client";
import type { QuickFindItem, Section } from "./types";

/**
 * The realm-data part of the index: clients, scopes, roles, groups, identity
 * providers, flows, user federation and organizations. QuickFind preloads it
 * in the background once the console is idle after a realm loads, so the
 * dialog never waits on it.
 *
 * Each collection is preloaded up to PRELOAD_CAP rows, which covers almost
 * every realm, and then searched in memory like the static index. A
 * collection with more rows than that is marked partial and is also searched
 * on the server as the user types (see searchRealm), so a realm with ten
 * thousand clients still finds the right one.
 *
 * Users are not indexed or searched at all: realms can hold millions, and
 * quick find only offers the Users page itself.
 *
 * Access: every request goes out with the signed-in admin's own token, so
 * Keycloak returns only what that admin may see (realm roles, fine-grained
 * admin permissions, Phase Two organization roles). On top of that, a
 * collection is only requested when its nav page is visible to the admin, and
 * the cache is keyed by admin, realm and that set of permissions, so an index
 * loaded under one set of access is never shown under another.
 */

export const PRELOAD_CAP = 500;

/** How long a loaded realm index is reused before it is refreshed. */
const FRESH_MS = 60_000;

export type RealmIndexKind =
  | "clients"
  | "clientScopes"
  | "roles"
  | "groups"
  | "identityProviders"
  | "flows"
  | "requiredActions"
  | "federation"
  | "organizations"
  | "phaseTwoOrgs";

export type RealmIndex = {
  items: QuickFindItem[];
  /** Collections cut at PRELOAD_CAP; these are also searched on the server. */
  partial: RealmIndexKind[];
};

export type RealmIndexContext = {
  adminClient: KeycloakAdminClient;
  phaseTwo: PhaseTwoClient;
  realm: string;
  realmId?: string;
  /** The signed-in admin (whoami userId); part of the cache key. */
  adminId: string;
  /** Which collections this admin may read. */
  can: Record<RealmIndexKind, boolean>;
  authFetch: (path: string) => Promise<Response>;
};

const cache = new Map<string, { at: number; index: RealmIndex }>();
const inflight = new Map<string, Promise<RealmIndex>>();

/** Admin + realm + the collections they may read. */
export function indexKey(ctx: RealmIndexContext): string {
  const can = (Object.keys(ctx.can) as RealmIndexKind[])
    .filter((k) => ctx.can[k])
    .sort()
    .join(",");
  return `${ctx.adminId}|${ctx.realm}|${can}`;
}

export function cachedRealmIndex(key: string): RealmIndex | undefined {
  return cache.get(key)?.index;
}

export function isFresh(key: string): boolean {
  const hit = cache.get(key);
  return !!hit && Date.now() - hit.at < FRESH_MS;
}

/**
 * Loads the index unless a fresh one is cached. Concurrent callers (the idle
 * preload and an early ⌘K) share one load.
 */
export function ensureRealmIndex(ctx: RealmIndexContext): Promise<RealmIndex> {
  const key = indexKey(ctx);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < FRESH_MS) return Promise.resolve(hit.index);
  let pending = inflight.get(key);
  if (!pending) {
    pending = loadRealmIndex(ctx, key).finally(() => inflight.delete(key));
    inflight.set(key, pending);
  }
  return pending;
}

type Loader = {
  kind: RealmIndexKind;
  load: (ctx: RealmIndexContext, max: number) => Promise<QuickFindItem[]>;
};

const item = (
  section: Section,
  id: string,
  label: string,
  to: Partial<Path>,
  context?: string,
  keywords: (string | undefined)[] = [],
): QuickFindItem => ({
  id: `${section}:${id}`,
  label,
  section,
  context,
  keywords: keywords.filter((k): k is string => !!k),
  to,
});

/**
 * Built-in clients carry message-key names like "${client_admin-cli}". Those
 * mean nothing in a search row, so they are dropped rather than shown raw.
 */
const plainName = (name?: string) =>
  name && !name.startsWith("${") ? name : undefined;

const clientItem = (
  realm: string,
  c: {
    id?: string;
    clientId?: string;
    name?: string;
    protocol?: string;
    description?: string;
  },
) => {
  const name = plainName(c.name);
  return item(
    "Clients",
    c.id!,
    c.clientId ?? c.id!,
    toClient({ realm, clientId: c.id!, tab: "settings" }),
    name && name !== c.clientId
      ? name
      : c.protocol === "saml"
        ? "SAML"
        : "OpenID Connect",
    [name, c.description, c.protocol, "client"],
  );
};

const roleItem = (
  realm: string,
  r: { id?: string; name?: string; description?: string },
) =>
  item(
    "Realm roles",
    r.id!,
    r.name ?? r.id!,
    toRealmRole({ realm, id: r.id!, tab: "details" }),
    r.description,
    ["role"],
  );

const groupItem = (
  realm: string,
  g: { id?: string; name?: string; path?: string },
) =>
  item(
    "Groups",
    g.id!,
    g.name ?? g.id!,
    toGroups({ realm, id: g.id }),
    g.path,
    ["group"],
  );

const idpItem = (
  realm: string,
  i: { alias?: string; displayName?: string; providerId?: string },
) =>
  item(
    "Identity providers",
    i.alias!,
    i.displayName || i.alias!,
    toIdentityProvider({
      realm,
      providerId: i.providerId!,
      alias: i.alias!,
      tab: "settings",
    }),
    i.displayName && i.alias !== i.providerId
      ? `${i.alias} · ${i.providerId}`
      : i.providerId,
    [i.alias, i.providerId, "idp", "sso"],
  );

const kcOrgItem = (
  realm: string,
  o: { id?: string; name?: string; alias?: string; description?: string },
) =>
  item(
    "Organizations",
    o.id!,
    o.name ?? o.id!,
    toEditOrganization({ realm, id: o.id!, tab: "settings" }),
    o.description,
    [o.alias, "organization"],
  );

const p2OrgItem = (
  realm: string,
  o: { id?: string; name?: string; displayName?: string; domains?: string[] },
) =>
  item(
    "Organizations",
    `p2:${o.id}`,
    o.displayName || o.name || o.id!,
    toOrg({ realm, orgId: o.id!, tab: "settings" }),
    o.displayName && o.name !== o.displayName ? o.name : undefined,
    [o.name, ...(o.domains ?? []), "organization"],
  );

const LOADERS: Loader[] = [
  {
    kind: "clients",
    load: async ({ adminClient, realm }, max) =>
      (await adminClient.clients.find({ realm, first: 0, max })).map((c) =>
        clientItem(realm, c),
      ),
  },
  {
    kind: "clientScopes",
    load: async ({ adminClient, realm }) =>
      (await adminClient.clientScopes.find({ realm })).map((s) =>
        item(
          "Client scopes",
          s.id!,
          s.name ?? s.id!,
          toClientScope({ realm, id: s.id!, tab: "settings" }),
          s.description,
          [s.protocol, "scope"],
        ),
      ),
  },
  {
    kind: "roles",
    load: async ({ adminClient, realm }, max) =>
      (
        await adminClient.roles.find({
          realm,
          first: 0,
          max,
          briefRepresentation: true,
        })
      ).map((r) => roleItem(realm, r)),
  },
  {
    kind: "groups",
    // Top-level groups only: subgroups are paged per parent, and walking the
    // tree on open would be one request per group.
    load: async ({ adminClient, realm }, max) =>
      (
        await adminClient.groups.find({
          realm,
          first: 0,
          max,
          briefRepresentation: true,
        })
      ).map((g) => groupItem(realm, g)),
  },
  {
    kind: "identityProviders",
    load: async ({ adminClient, realm }, max) =>
      (await adminClient.identityProviders.find({ realm, first: 0, max })).map(
        (i) => idpItem(realm, i),
      ),
  },
  {
    kind: "flows",
    // The ui-ext endpoint is what the Authentication page lists; it carries
    // usedBy, which the flow route needs.
    load: async ({ realm, authFetch }) => {
      const res = await authFetch(
        `admin/realms/${encodeURIComponent(realm)}/ui-ext/authentication-management/flows`,
      );
      if (!res.ok) return [];
      const flows: {
        id: string;
        alias: string;
        description?: string;
        builtIn?: boolean;
        usedBy?: { type?: string };
      }[] = await res.json();
      return flows.map((f) =>
        item(
          "Authentication flows",
          f.id,
          f.alias,
          toFlow({
            realm,
            id: f.id,
            usedBy: f.usedBy?.type || "notInUse",
            builtIn: f.builtIn ? "builtIn" : undefined,
          }),
          f.description,
          ["flow", "authentication"],
        ),
      );
    },
  },
  {
    kind: "requiredActions",
    // Required actions differ by realm and by installed extensions (magic
    // link, org invitations), so they are read rather than listed. A row opens
    // the Required actions tab with that action highlighted.
    load: async ({ realm, authFetch }) => {
      const res = await authFetch(
        `admin/realms/${encodeURIComponent(realm)}/authentication/required-actions`,
      );
      if (!res.ok) return [];
      const actions: { alias?: string; name?: string; enabled?: boolean }[] =
        await res.json();
      return actions.map((a) => ({
        ...item(
          "Required actions",
          a.alias!,
          a.name ?? a.alias!,
          {
            pathname: `/${encodeURIComponent(realm)}/authentication/required-actions`,
          },
          a.alias,
          ["required action", a.enabled ? "enabled" : "disabled"],
        ),
        focus: a.name ?? a.alias,
      }));
    },
  },
  {
    kind: "federation",
    load: async ({ adminClient, realm, realmId }) => {
      if (!realmId) return [];
      const components = await adminClient.components.find({
        realm,
        parent: realmId,
        type: "org.keycloak.storage.UserStorageProvider",
      });
      return components.map((c) => {
        const to =
          c.providerId === "ldap"
            ? toUserFederationLdap({ realm, id: c.id!, tab: "settings" })
            : c.providerId === "kerberos"
              ? toUserFederationKerberos({ realm, id: c.id! })
              : toCustomUserFederation({
                  realm,
                  providerId: c.providerId!,
                  id: c.id!,
                });
        return item(
          "User federation",
          c.id!,
          c.name ?? c.id!,
          to,
          c.providerId,
          [
            "federation",
            c.providerId === "ldap" ? "active directory" : undefined,
          ],
        );
      });
    },
  },
  {
    kind: "organizations",
    load: async ({ adminClient, realm }, max) =>
      (await adminClient.organizations.find({ realm, first: 0, max })).map(
        (o) => kcOrgItem(realm, o),
      ),
  },
  {
    kind: "phaseTwoOrgs",
    load: async ({ phaseTwo, realm }, max) => {
      const { data } = await phaseTwo.GET("/{realm}/orgs", {
        params: { path: { realm }, query: { first: 0, max } },
      });
      return ((data ?? []) as Parameters<typeof p2OrgItem>[1][]).map((o) =>
        p2OrgItem(realm, o),
      );
    },
  },
];

/**
 * Loads (or refreshes) the realm index. Collections load in parallel and a
 * failing one is skipped, so a 403 on one type never blanks the rest.
 */
async function loadRealmIndex(
  ctx: RealmIndexContext,
  key: string,
): Promise<RealmIndex> {
  const results = await Promise.all(
    LOADERS.filter((l) => ctx.can[l.kind]).map(async (l) => {
      try {
        const rows = await l.load(ctx, PRELOAD_CAP + 1);
        return {
          kind: l.kind,
          rows: rows.slice(0, PRELOAD_CAP),
          partial: rows.length > PRELOAD_CAP,
        };
      } catch (error) {
        console.info(`quick find: could not load ${l.kind}`, error);
        return { kind: l.kind, rows: [], partial: false };
      }
    }),
  );

  const index: RealmIndex = {
    items: results.flatMap((r) => r.rows),
    partial: results.filter((r) => r.partial).map((r) => r.kind),
  };
  cache.set(key, { at: Date.now(), index });
  return index;
}

const SEARCH_MAX = 20;

/**
 * Server-side search for what the preloaded index can't answer: collections
 * cut at PRELOAD_CAP. Each request is a capped search on a collection that is
 * known to be large.
 */
export async function searchRealm(
  ctx: RealmIndexContext,
  query: string,
  partial: RealmIndexKind[],
): Promise<QuickFindItem[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const { adminClient, realm } = ctx;
  const has = (kind: RealmIndexKind) => partial.includes(kind) && ctx.can[kind];

  const tasks: Promise<QuickFindItem[]>[] = [];

  if (has("clients")) {
    tasks.push(
      adminClient.clients
        .find({ realm, clientId: q, search: true, first: 0, max: SEARCH_MAX })
        .then((rows) => rows.map((c) => clientItem(realm, c))),
    );
  }
  if (has("roles")) {
    tasks.push(
      adminClient.roles
        .find({
          realm,
          search: q,
          first: 0,
          max: SEARCH_MAX,
          briefRepresentation: true,
        })
        .then((rows) => rows.map((r) => roleItem(realm, r))),
    );
  }
  if (has("groups")) {
    tasks.push(
      adminClient.groups
        .find({
          realm,
          search: q,
          first: 0,
          max: SEARCH_MAX,
          briefRepresentation: true,
        })
        .then((rows) => rows.map((g) => groupItem(realm, g))),
    );
  }
  if (has("identityProviders")) {
    tasks.push(
      adminClient.identityProviders
        .find({ realm, search: q, first: 0, max: SEARCH_MAX })
        .then((rows) => rows.map((i) => idpItem(realm, i))),
    );
  }
  if (has("organizations")) {
    tasks.push(
      adminClient.organizations
        .find({ realm, search: q, first: 0, max: SEARCH_MAX })
        .then((rows) => rows.map((o) => kcOrgItem(realm, o))),
    );
  }
  if (has("phaseTwoOrgs")) {
    tasks.push(
      ctx.phaseTwo
        .GET("/{realm}/orgs", {
          params: {
            path: { realm },
            query: { first: 0, max: SEARCH_MAX, search: q },
          },
        })
        .then(({ data }) =>
          ((data ?? []) as Parameters<typeof p2OrgItem>[1][]).map((o) =>
            p2OrgItem(realm, o),
          ),
        ),
    );
  }

  const settled = await Promise.allSettled(tasks);
  return settled.flatMap((s) => (s.status === "fulfilled" ? s.value : []));
}
