import { useEffect, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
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
import { LOOKUP_MAX as MAX } from "./model";
import type { Lookups } from "./catalog";

/**
 * Translate what the server describes in English. Every label, description and help text has a
 * message key (see messages_en_override.properties); a provider the bundle does not know keeps the
 * server's text.
 */
export function localizeCatalog(data: CatalogData, t: TFunction): CatalogData {
  const tr = (key: string, fallback?: string) =>
    fallback === undefined ? undefined : t(key, { defaultValue: fallback });
  return {
    ...data,
    events: data.events.map((e) => ({
      ...e,
      label: tr(`wfbEventLabel_${e.id}`, e.label)!,
      description: tr(`wfbEventDesc_${e.id}`, e.description),
      argument: e.argument && {
        ...e.argument,
        label: tr(`wfbEventArg_${e.id}`, e.argument.label)!,
      },
    })),
    conditions: data.conditions.map((c) => ({
      ...c,
      label: tr(`wfbConditionLabel_${c.id}`, c.label)!,
      description: tr(`wfbConditionDesc_${c.id}`, c.description),
      argument: c.argument && {
        ...c.argument,
        label: tr(`wfbConditionArg_${c.id}`, c.argument.label)!,
      },
    })),
    steps: data.steps.map((st) => ({
      ...st,
      label: tr(`wfbStepLabel_${st.id}`, st.label)!,
      description: tr(`wfbStepDesc_${st.id}`, st.description),
      note: tr(`wfbStepNote_${st.id}`, st.note),
      params: st.params.map((p) => ({
        ...p,
        label: tr(`wfbParamLabel_${st.id}_${p.key}`, p.label)!,
        help: tr(`wfbParamHelp_${st.id}_${p.key}`, p.help),
      })),
    })),
  };
}

/**
 * Loads the workflow catalog for a realm and the realm's roles, groups, identity providers and
 * clients, which the builder offers as suggestions for event, condition and step arguments.
 */
export function useWorkflowCatalog(realm: string) {
  const { environment } = useEnvironment<Environment>();
  const { adminClient } = useAdminClient();
  const serverInfo = useServerInfo() as unknown as ServerInfoLike;
  const { authFetch } = useAuthFetch();
  const { t } = useTranslation();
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
        next = makeCatalog(localizeCatalog((await res.json()) as CatalogData, t), "server");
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
