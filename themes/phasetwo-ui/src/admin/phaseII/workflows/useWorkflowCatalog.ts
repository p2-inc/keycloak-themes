import { useEffect, useState } from "react";
import { useEnvironment } from "@/shared/keycloak-ui-shared";
import { useAdminClient } from "../../admin-client";
import { useServerInfo } from "../../context/server-info/ServerInfoProvider";
import type { Environment } from "../../environment-types";
import { useAuthFetch } from "../api/client";
import {
  catalogFromServerInfo,
  makeCatalog,
  type Catalog,
  type CatalogData,
  type ServerInfoLike,
} from "./catalog";
import type { Lookups } from "./Inspector";

const MAX = 500;

/**
 * Loads the workflow catalog for a realm and the realm's roles, groups, identity providers and
 * clients, which the builder offers as suggestions for event, condition and step arguments.
 */
export function useWorkflowCatalog(realm: string) {
  const { environment } = useEnvironment<Environment>();
  const { adminClient } = useAdminClient();
  const serverInfo = useServerInfo() as unknown as ServerInfoLike;
  const { authFetch } = useAuthFetch();
  const [catalog, setCatalog] = useState<Catalog>();
  const [lookups, setLookups] = useState<Lookups>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let next: Catalog;
      try {
        const res = await authFetch(
          `${environment.serverBaseUrl}/admin/realms/${encodeURIComponent(realm)}/workflow-catalog`,
        );
        if (!res.ok) throw new Error(`workflow-catalog returned ${res.status}`);
        next = makeCatalog((await res.json()) as CatalogData, "server");
      } catch (e) {
        console.warn("Falling back to serverinfo for the workflow catalog", e);
        next = catalogFromServerInfo(serverInfo);
      }
      if (!cancelled) setCatalog(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [realm, environment.serverBaseUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let cancelled = false;
    const settle = async <T,>(p: Promise<T>, fallback: T) => {
      try {
        return await p;
      } catch {
        return fallback;
      }
    };
    (async () => {
      const [roles, groups, idps, clients] = await Promise.all([
        settle(adminClient.roles.find({ realm, max: MAX }), []),
        settle(adminClient.groups.find({ realm, max: MAX, briefRepresentation: true }), []),
        settle(adminClient.identityProviders.find({ realm, max: MAX }), []),
        settle(adminClient.clients.find({ realm, max: MAX }), []),
      ]);
      if (cancelled) return;
      const clientIds = clients.map((c) => c.clientId!).filter(Boolean);
      setLookups((l) => ({
        ...l,
        role: roles.map((r) => r.name!).filter(Boolean).sort(),
        group: groups.map((g) => g.path ?? `/${g.name}`).sort(),
        idp: idps.map((i) => i.alias!).filter(Boolean).sort(),
        client: clientIds.sort(),
      }));
    })();
    return () => {
      cancelled = true;
    };
  }, [realm, adminClient]);

  useEffect(() => {
    if (catalog?.requiredActions.length)
      setLookups((l) => ({ ...l, "required-action": catalog.requiredActions }));
  }, [catalog]);

  return { catalog, lookups };
}
