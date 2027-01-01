/**
 * API acceptance tests for the visual workflow builder.
 *
 * 1. The workflow-catalog endpoint describes every workflow provider the server has.
 * 2. For every step in that catalog, the YAML the builder's own generator produces is accepted
 *    by Keycloak's stock workflow endpoint (POST /admin/realms/{realm}/workflows), and what
 *    Keycloak stores means the same as what the builder sent.
 *
 * Run with: pnpm test:e2e --project api   (needs the Docker Keycloak)
 */

import { test, expect } from "@playwright/test";
import { ensureUser, getAdminToken, KC_BASE, KC_REALM } from "../helpers/api";
import { makeCatalog, type Catalog, type CatalogData } from "../../src/admin/phaseII/workflows/catalog";
import { generateYaml, type GraphSpec } from "../helpers/workflow-graph";
import {
  WF_PREFIX,
  createWorkflowYaml,
  deleteTestWorkflows,
  ensureWorkflowFixtures,
  getCatalog,
  getWorkflow,
  normalizeWorkflow,
} from "../helpers/workflows";

let token: string;
let cat: Catalog;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  token = await getAdminToken();
  await ensureWorkflowFixtures(token);
  await deleteTestWorkflows(token);
  const res = await getCatalog(token);
  expect(res.status).toBe(200);
  cat = makeCatalog((await res.json()) as CatalogData, "server");
});

test.afterAll(async () => {
  await deleteTestWorkflows(token);
});

test("the catalog needs an admin token", async () => {
  const res = await fetch(`${KC_BASE}/admin/realms/${KC_REALM}/workflow-catalog`);
  expect(res.status).toBe(401);
});

test("the catalog needs view-realm", async () => {
  const username = `${WF_PREFIX}no-admin`;
  const password = "e2e-wfb-no-admin";
  const id = await ensureUser(token, {
    username,
    email: `${username}@example.test`,
    firstName: "No",
    lastName: "Admin",
    credentials: [{ type: "password", value: password, temporary: false }],
  } as Parameters<typeof ensureUser>[1]);
  try {
    // an admin role without view-realm, so the request gets past the admin root
    const auth = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const rm = (await (
      await fetch(`${KC_BASE}/admin/realms/${KC_REALM}/clients?clientId=realm-management`, { headers: auth })
    ).json()) as { id: string }[];
    const role = await (
      await fetch(`${KC_BASE}/admin/realms/${KC_REALM}/clients/${rm[0].id}/roles/view-users`, { headers: auth })
    ).json();
    const grant = await fetch(`${KC_BASE}/admin/realms/${KC_REALM}/users/${id}/role-mappings/clients/${rm[0].id}`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify([role]),
    });
    expect(grant.ok).toBe(true);

    const tokenRes = await fetch(`${KC_BASE}/realms/${KC_REALM}/protocol/openid-connect/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: "admin-cli", grant_type: "password", username, password }),
    });
    expect(tokenRes.ok).toBe(true);
    const userToken = ((await tokenRes.json()) as { access_token: string }).access_token;
    const users = await fetch(`${KC_BASE}/admin/realms/${KC_REALM}/users?max=1`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    expect(users.status, "the token is accepted by the admin API").toBe(200);
    const res = await fetch(`${KC_BASE}/admin/realms/${KC_REALM}/workflow-catalog`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    expect(res.status).toBe(403);
  } finally {
    await fetch(`${KC_BASE}/admin/realms/${KC_REALM}/users/${id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
  }
});

test("the catalog lists every workflow provider that serverinfo lists", async () => {
  const res = await fetch(`${KC_BASE}/admin/serverinfo`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const info = (await res.json()) as {
    providers: Record<string, { providers: Record<string, unknown> }>;
  };
  const ids = (spi: string) => Object.keys(info.providers[spi].providers).sort();
  expect(cat.events.map((e) => e.id).sort()).toEqual(ids("workflow-event"));
  expect(cat.conditions.map((c) => c.id).sort()).toEqual(ids("workflow-condition"));
  expect(cat.steps.map((s) => s.id).sort()).toEqual(ids("workflow-step"));
  // what serverinfo does not have, and the builder needs
  expect(cat.event("client-created")?.resourceType).toBe("CLIENTS");
  expect(cat.event("user-role-granted")?.argument).toMatchObject({ required: true, lookup: "role" });
  expect(cat.step("grant-role")?.params).toEqual([
    expect.objectContaining({ key: "role", type: "list", required: true }),
  ]);
  expect(cat.step("delete-client")?.resourceTypes).toEqual(["CLIENTS"]);
  expect(cat.step("add-required-action")?.params[0].options).toContain("UPDATE_PASSWORD");
});

test("the providers of keycloak-orgs are described, when it is installed", async () => {
  const org = <T extends { id: string }>(list: T[]) => list.filter((d) => d.id.startsWith("ext-org-"));
  const all = [...org(cat.events), ...org(cat.conditions), ...org(cat.steps)];
  test.skip(all.length === 0, "keycloak-orgs has no workflow providers on this server");
  for (const d of all) {
    expect(d.known, d.id).toBe(true);
    expect(d.label, d.id).not.toBe(d.id);
  }
  expect(cat.step("ext-org-grant-role")?.params).toContainEqual(
    expect.objectContaining({ key: "role", type: "list", required: true }),
  );
});

/** A realistic use of each step, the way an admin fills it in on the canvas. */
const STEP_SAMPLES: Record<string, GraphSpec["steps"][number]> = {
  "notify-user": {
    uses: "notify-user",
    after: "7d",
    params: { subject: "Your access is ending", message: "<p>Hi ${user.firstName},</p>\n<p>Bye.</p>" },
  },
  "grant-role": { uses: "grant-role", params: { role: "contractor, developer" } },
  "revoke-role": { uses: "revoke-role", after: "30d", params: { role: "developer" } },
  "join-group": { uses: "join-group", params: { group: "/Engineering" } },
  "leave-group": { uses: "leave-group", after: "90d", params: { group: "/Contractors, /Engineering" } },
  "add-required-action": { uses: "add-required-action", params: { action: "UPDATE_PASSWORD" } },
  "remove-required-action": { uses: "remove-required-action", params: { action: "VERIFY_EMAIL" } },
  "set-user-attribute": {
    uses: "set-user-attribute",
    pairs: [
      { key: "department", value: "engineering" },
      { key: "onboarded", value: "true" },
    ],
  },
  "remove-user-attribute": { uses: "remove-user-attribute", params: { attribute: "onboarded" } },
  "unlink-user": { uses: "unlink-user", params: { idp: "*" } },
  "invite-user": { uses: "invite-user", params: { actions: "UPDATE_PASSWORD, VERIFY_EMAIL" } },
  "disable-user": { uses: "disable-user", after: "PT12H" },
  "delete-user": { uses: "delete-user", after: "1d", params: { "propagate-to-provider": "true" } },
  "disable-client": { uses: "disable-client", after: "30d" },
  "delete-client": { uses: "delete-client", after: "60d" },
  // from keycloak-orgs. The sample trigger is not an organization event and "*" is not allowed
  // everywhere, so they all name an organization. Keycloak does not check that it exists.
  "ext-org-add-member": { uses: "ext-org-add-member", params: { organization: "acme" } },
  "ext-org-remove-member": {
    uses: "ext-org-remove-member",
    after: "90d",
    params: { organization: "*", "held-for": "30d" },
  },
  "ext-org-grant-role": {
    uses: "ext-org-grant-role",
    params: { role: "basic-user, reader", organization: "acme", "add-member": "true" },
  },
  "ext-org-revoke-role": {
    uses: "ext-org-revoke-role",
    params: { role: "trial-admin", organization: "*", "held-for": "14d" },
  },
  "ext-org-set-member-attribute": {
    uses: "ext-org-set-member-attribute",
    params: { key: "onboarding", value: "started", organization: "acme" },
  },
};

function specFor(stepId: string): GraphSpec {
  const step = cat.step(stepId)!;
  const client = step.category === "client";
  return {
    name: `${WF_PREFIX}step-${stepId}`,
    on: client
      ? [{ event: "client-created" }]
      : [{ event: "user-group-membership-added", param: "/Contractors" }],
    if: client ? undefined : "not has-role(auditor)",
    concurrency: "restart-in-progress",
    steps: [
      ...(client ? [] : [{ uses: "notify-user", params: { subject: "Welcome" } }]),
      STEP_SAMPLES[stepId] ?? { uses: stepId },
      ...(client ? [] : [{ uses: "restart", after: "1d", params: { position: "0" } }]),
    ],
  };
}

async function expectAccepted(spec: GraphSpec) {
  const { yaml, issues } = generateYaml(spec, cat);
  expect(issues.filter((i) => i.level === "error"), yaml).toEqual([]);
  const created = await createWorkflowYaml(token, yaml);
  expect(created.status, `${created.error}\n${yaml}`).toBe(201);
  const stored = await getWorkflow(token, created.id!);
  expect(normalizeWorkflow(stored)).toEqual(normalizeWorkflow(yaml));
}

test("every step the catalog offers is accepted by Keycloak as the builder writes it", async () => {
  const stepIds = cat.steps
    .map((s) => s.id)
    .filter((id) => id !== "restart" && id !== "invite-user");
  expect(stepIds.length).toBeGreaterThanOrEqual(14);
  for (const id of stepIds) {
    await test.step(id, () => expectAccepted(specFor(id)));
  }
});

test("invite-user is rejected without a frontend URL, as its note says, and accepted with one", async () => {
  expect(cat.step("invite-user")?.note).toContain("frontendUrl");
  const { yaml } = generateYaml(specFor("invite-user"), cat);
  const rejected = await createWorkflowYaml(token, yaml);
  expect(rejected.status).toBe(400);
  expect(rejected.error).toContain("frontendUrl");

  const realmUrl = `${KC_BASE}/admin/realms/${KC_REALM}`;
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const realm = (await (await fetch(realmUrl, { headers })).json()) as {
    attributes?: Record<string, string>;
  };
  const before = realm.attributes?.frontendUrl ?? "";
  const put = (frontendUrl: string) =>
    fetch(realmUrl, {
      method: "PUT",
      headers,
      body: JSON.stringify({ attributes: { ...realm.attributes, frontendUrl } }),
    });
  try {
    expect((await put(KC_BASE)).status).toBe(204);
    await expectAccepted(specFor("invite-user"));
  } finally {
    await put(before);
  }
});

test("triggers, schedule, condition and settings are accepted as the builder writes them", async () => {
  await expectAccepted({
    name: `${WF_PREFIX}triggers`,
    enabled: false,
    concurrency: "cancel-in-progress",
    on: [
      { event: "user-created" },
      { event: "user-role-granted", param: "contractor" },
      { event: "user-federated-identity-added", param: "google" },
    ],
    if: "has-user-attribute(department=engineering) or is-member-of(/Engineering)",
    steps: [{ uses: "join-group", params: { group: "/Engineering" } }],
  });
  await expectAccepted({
    name: `${WF_PREFIX}schedule`,
    schedule: { after: "1d", batchSize: "100" },
    if: "not has-user-attribute(swept)",
    steps: [{ uses: "set-user-attribute", pairs: [{ key: "swept", value: "yes" }] }],
  });
});

test("what the builder marks as an error, Keycloak rejects", async () => {
  for (const spec of [
    { name: `${WF_PREFIX}bad-duration`, on: [{ event: "user-created" }], steps: [{ uses: "disable-user", after: "7x" }] },
    { name: `${WF_PREFIX}bad-step`, on: [{ event: "user-created" }], steps: [{ uses: "no-such-step" }] },
    {
      name: `${WF_PREFIX}mixed`,
      on: [{ event: "user-created" }],
      steps: [{ uses: "disable-user" }, { uses: "delete-client" }],
    },
    { name: "", on: [{ event: "user-created" }], steps: [{ uses: "disable-user" }] },
  ] as GraphSpec[]) {
    const { yaml, issues } = generateYaml(spec, cat);
    expect(issues.some((i) => i.level === "error"), yaml).toBe(true);
    const res = await createWorkflowYaml(token, yaml);
    expect(res.status, yaml).toBe(400);
  }
});
