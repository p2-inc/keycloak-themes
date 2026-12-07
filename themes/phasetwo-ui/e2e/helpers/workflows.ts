/**
 * Helpers for the workflow builder tests: the stock Keycloak workflow admin endpoints, the
 * workflow-catalog endpoint of this extension, and a comparison that tells whether two workflow
 * definitions mean the same thing.
 */

import YAML from "yaml";
import { KC_BASE, KC_REALM } from "./api";

/** Every workflow these tests create has a name with this prefix, so they can clean up. */
export const WF_PREFIX = "e2e-wfb-";

const adminUrl = (path: string, realm = KC_REALM) =>
  `${KC_BASE}/admin/realms/${realm}${path}`;

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

export interface WorkflowSummary {
  id: string;
  name: string;
  enabled?: boolean | string;
}

export async function listWorkflows(token: string): Promise<WorkflowSummary[]> {
  const res = await fetch(adminUrl("/workflows"), {
    headers: { ...auth(token), Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`GET /workflows: ${res.status}`);
  const text = await res.text();
  // the endpoint answers YAML unless JSON is negotiated; parse either
  return (YAML.parse(text) ?? []) as WorkflowSummary[];
}

export async function findWorkflowByName(token: string, name: string) {
  return (await listWorkflows(token)).find((w) => w.name === name);
}

/** The representation Keycloak stores, without ids, as JSON. */
export async function getWorkflow(token: string, id: string): Promise<Record<string, unknown>> {
  const res = await fetch(adminUrl(`/workflows/${id}?includeId=false`), {
    headers: { ...auth(token), Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`GET /workflows/${id}: ${res.status}`);
  return (await res.json()) as Record<string, unknown>;
}

/** POST a definition as YAML, as the admin console's create button does. */
export async function createWorkflowYaml(
  token: string,
  yaml: string,
): Promise<{ status: number; id?: string; error?: string }> {
  const res = await fetch(adminUrl("/workflows"), {
    method: "POST",
    headers: { ...auth(token), "Content-Type": "application/yaml" },
    body: yaml,
  });
  const location = res.headers.get("location") ?? "";
  const body = res.status >= 400 ? await res.text() : "";
  return {
    status: res.status,
    id: location ? location.substring(location.lastIndexOf("/") + 1) : undefined,
    error: body || undefined,
  };
}

export async function deleteWorkflow(token: string, id: string) {
  await fetch(adminUrl(`/workflows/${id}`), { method: "DELETE", headers: auth(token) });
}

export async function deleteTestWorkflows(token: string) {
  for (const w of await listWorkflows(token)) {
    if (w.name?.startsWith(WF_PREFIX)) await deleteWorkflow(token, w.id);
  }
}

export async function getCatalog(token: string) {
  return fetch(`${KC_BASE}/admin/realms/${KC_REALM}/workflow-catalog`, {
    headers: { ...auth(token), Accept: "application/json" },
  });
}

/** A group and a realm role for the workflows to refer to, so the realm looks real. */
export async function ensureWorkflowFixtures(token: string) {
  const json = { ...auth(token), "Content-Type": "application/json" };
  for (const name of ["Contractors", "Engineering"]) {
    await fetch(adminUrl("/groups"), { method: "POST", headers: json, body: JSON.stringify({ name }) });
  }
  for (const name of ["contractor", "developer", "auditor"]) {
    await fetch(adminUrl("/roles"), { method: "POST", headers: json, body: JSON.stringify({ name }) });
  }
}

// ---------- comparing definitions ----------

const READ_ONLY = ["id", "state"];
const STEP_READ_ONLY = ["id", "scheduled-at", "status"];

const scalar = (v: unknown) => (v === null || v === undefined ? v : String(v));

/** A with: value: lists are sets on the server, and a one-item list is the same as the item. */
function normalizeWithValue(v: unknown): unknown {
  if (Array.isArray(v)) {
    const items = v.map((x) => String(x)).sort();
    return items.length === 1 ? items[0] : items;
  }
  return scalar(v);
}

function normalizeMap(v: unknown, drop: string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!v || typeof v !== "object") return out;
  for (const k of Object.keys(v as object).sort()) {
    if (drop.includes(k)) continue;
    const x = (v as Record<string, unknown>)[k];
    out[k] = x && typeof x === "object" && !Array.isArray(x) ? normalizeMap(x) : scalar(x);
  }
  return out;
}

/**
 * Reduce a workflow definition to what it means, so that the YAML the builder produced and the
 * representation Keycloak returns compare equal when Keycloak stored what it was sent. Keycloak
 * returns every scalar as a string, stores with: lists as sets, adds ids, and leaves out
 * `enabled` when it is true; step order is kept.
 */
export function normalizeWorkflow(input: string | Record<string, unknown>) {
  const w = (typeof input === "string" ? YAML.parse(input) : input) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(w).sort()) {
    if (READ_ONLY.includes(k)) continue;
    const v = w[k];
    if (k === "enabled") {
      if (String(v) !== "true") out.enabled = String(v);
    } else if (k === "steps") {
      out.steps = ((v as Record<string, unknown>[]) ?? []).map((s) => {
        const step: Record<string, unknown> = {};
        for (const sk of Object.keys(s).sort()) {
          if (STEP_READ_ONLY.includes(sk)) continue;
          if (sk === "with") {
            const wv: Record<string, unknown> = {};
            const src = s.with as Record<string, unknown>;
            for (const wk of Object.keys(src ?? {}).sort()) wv[wk] = normalizeWithValue(src[wk]);
            step.with = wv;
          } else step[sk] = scalar(s[sk]);
        }
        return step;
      });
    } else if (v && typeof v === "object") out[k] = normalizeMap(v);
    else out[k] = scalar(v);
  }
  return out;
}
