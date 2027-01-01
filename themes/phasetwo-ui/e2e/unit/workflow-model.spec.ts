/**
 * Unit tests for the visual workflow builder's model: canvas graph -> YAML, YAML or REST
 * representation -> canvas graph, and the checks shown beside the YAML. Pure functions, run
 * against a snapshot of the workflow-catalog response of Keycloak 26.8 with keycloak-orgs.
 *
 * Run with: pnpm test:e2e --project unit
 */

import { test, expect } from "@playwright/test";
import { readFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import YAML from "yaml";
import {
  catalogFromServerInfo,
  makeCatalog,
  type CatalogData,
} from "../../src/admin/phaseII/workflows/catalog";
import {
  generate,
  parseCondition,
  parseWorkflow,
} from "../../src/admin/phaseII/workflows/model";
import { generateYaml } from "../helpers/workflow-graph";
import { normalizeWorkflow } from "../helpers/workflows";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cat = makeCatalog(
  JSON.parse(readFileSync(path.join(__dirname, "fixtures/workflow-catalog.json"), "utf8")) as CatalogData,
  "server",
);

test("a graph built from the palette produces the documented YAML", () => {
  const { yaml, issues } = generateYaml(
    {
      name: "contractor-access",
      on: [{ event: "user-group-membership-added", param: "/Contractors" }],
      if: "not has-role(auditor)",
      steps: [
        { uses: "grant-role", params: { role: "contractor, developer" } },
        { uses: "notify-user", after: "23d", params: { subject: "Access ends in 7 days" } },
        { uses: "leave-group", after: "7d", params: { group: "/Contractors" } },
      ],
    },
    cat,
  );
  expect(yaml).toBe(
    [
      "name: contractor-access",
      "on: user-group-membership-added(/Contractors)",
      "if: not has-role(auditor)",
      "steps:",
      "  - uses: grant-role",
      "    with:",
      "      role: [contractor, developer]",
      "  - uses: notify-user",
      "    after: 23d",
      "    with:",
      "      subject: Access ends in 7 days",
      "  - uses: leave-group",
      "    after: 7d",
      "    with:",
      "      group: /Contractors",
      "",
    ].join("\n"),
  );
  expect(issues.filter((i) => i.level !== "info")).toEqual([]);
});

test("triggers combine with or, and settings are written only when they differ from the default", () => {
  const { yaml } = generateYaml(
    {
      name: "x",
      enabled: false,
      concurrency: "restart-in-progress",
      on: [{ event: "user-created" }, { event: "user-role-granted", param: "admin" }],
      steps: [{ uses: "disable-user" }],
    },
    cat,
  );
  const doc = YAML.parse(yaml);
  expect(doc.on).toBe("user-created or user-role-granted(admin)");
  expect(doc.enabled).toBe(false);
  expect(doc.concurrency).toEqual({ "restart-in-progress": true });
});

test("the representation Keycloak returns loads onto the canvas and produces the same definition", () => {
  // GET /workflows/{id}?includeId=false: every scalar is a string, lists may come back reordered
  const fromServer = {
    name: "probe",
    on: "user-group-membership-added(/Contractors) or user-created",
    concurrency: { "restart-in-progress": "true" },
    if: "has-role(admin) and not is-member-of(/x)",
    state: { errors: [] },
    steps: [
      { uses: "notify-user", after: "7d", with: { message: "<p>hello</p>", subject: "Hi" } },
      { uses: "grant-role", with: { role: ["b", "a"] } },
      { uses: "set-user-attribute", with: { dept: "eng" } },
      { uses: "delete-user", with: { "propagate-to-provider": "true" } },
      { uses: "restart", after: "1d", with: { position: "0" } },
    ],
  };
  const g = parseWorkflow(fromServer, cat);
  const out = generate(g.nodes, g.edges, cat);
  expect(normalizeWorkflow(out.yaml)).toEqual(normalizeWorkflow(fromServer));
  const doc = YAML.parse(out.yaml);
  expect(doc.state).toBeUndefined();
  expect(doc.steps[4].with.position).toBe(0);
  expect(doc.steps[3].with["propagate-to-provider"]).toBe(true);
});

test("organization steps keep a list of roles as a list, from the canvas and from Keycloak", () => {
  const { yaml, issues } = generateYaml(
    {
      name: "onboard",
      on: [{ event: "ext-org-member-added", param: "acme" }],
      steps: [
        { uses: "ext-org-grant-role", params: { role: "basic-user, reader", "add-member": "true" } },
        { uses: "ext-org-set-member-attribute", params: { key: "onboarding", value: "started" } },
      ],
    },
    cat,
  );
  expect(YAML.parse(yaml).steps).toEqual([
    { uses: "ext-org-grant-role", with: { role: ["basic-user", "reader"], "add-member": true } },
    { uses: "ext-org-set-member-attribute", with: { key: "onboarding", value: "started" } },
  ]);
  expect(issues.filter((i) => i.level !== "info")).toEqual([]);

  const fromServer = {
    name: "expire",
    schedule: { after: "1d" },
    if: "ext-org-role-held-for(trial-admin=14d)",
    steps: [
      {
        uses: "ext-org-revoke-role",
        with: { organization: "*", role: ["trial-admin", "trial-user"], "held-for": "14d" },
      },
    ],
  };
  const g = parseWorkflow(fromServer, cat);
  const out = generate(g.nodes, g.edges, cat);
  expect(normalizeWorkflow(out.yaml)).toEqual(normalizeWorkflow(fromServer));
});

test("keys the builder does not edit are kept, and server-owned keys are dropped", () => {
  const g = parseWorkflow(
    {
      id: "abc",
      name: "keep",
      "x-owner": "team-a",
      steps: [{ id: "s1", uses: "disable-user", priority: "5", "scheduled-at": "1", with: { reason: "left" } }],
    },
    cat,
  );
  const doc = YAML.parse(generate(g.nodes, g.edges, cat).yaml);
  expect(doc.id).toBeUndefined();
  expect(doc["x-owner"]).toBe("team-a");
  expect(doc.steps[0]).toEqual({ uses: "disable-user", with: { reason: "left" }, priority: "5" });
});

test("conditions the builder can edit become terms; others stay as an expression", () => {
  expect(parseCondition("has-role(a) or is-member-of(/g)")).toMatchObject({
    op: "or",
    raw: null,
    terms: [
      { fn: "has-role", param: "a", negate: false },
      { fn: "is-member-of", param: "/g", negate: false },
    ],
  });
  expect(parseCondition("not has-user-attribute(k=v)")).toMatchObject({
    raw: null,
    terms: [{ fn: "has-user-attribute", param: "k=v", negate: true }],
  });
  const nested = "has-role(a) and (is-member-of(/g) or has-role(b))";
  expect(parseCondition(nested)).toMatchObject({ raw: nested });
});

test("the checks flag what Keycloak rejects and what it accepts but ignores", () => {
  const { issues } = generateYaml(
    {
      name: "",
      on: [{ event: "client-created" }],
      steps: [
        { uses: "grant-role" },
        { uses: "disable-client", after: "7x" },
        { uses: "no-such-step" },
      ],
    },
    cat,
  );
  const has = (level: string, key: string, values?: Record<string, unknown>) =>
    issues.some(
      (i) =>
        i.level === level &&
        i.key === key &&
        (!values || Object.entries(values).every(([k, v]) => i.values?.[k] === v)),
    );
  expect(has("error", "wfbIssueNameRequired")).toBe(true);
  expect(has("warning", "wfbIssueMissingParam", { index: 0, id: "grant-role", param: "role" })).toBe(true);
  expect(has("error", "wfbIssueBadAfter", { index: 1, id: "disable-client", value: "7x" })).toBe(true);
  expect(has("error", "wfbIssueUnknownStep", { id: "no-such-step" })).toBe(true);
  expect(has("error", "wfbIssueMixedSteps")).toBe(true);
});

test("a scheduled workflow without a condition is flagged", () => {
  const { issues, yaml } = generateYaml(
    { name: "sweep", schedule: { after: "1d", batchSize: "50" }, steps: [{ uses: "disable-user" }] },
    cat,
  );
  expect(YAML.parse(yaml).schedule).toEqual({ after: "1d", "batch-size": 50 });
  expect(issues.some((i) => i.key === "wfbIssueScheduleNoCondition")).toBe(true);
});

test("without the catalog endpoint, serverinfo still lists every block", () => {
  const fallback = catalogFromServerInfo({
    providers: {
      "workflow-event": { providers: { "user-created": {}, "client-created": {} } },
      "workflow-condition": { providers: { "has-role": {} } },
      "workflow-step": { providers: { "disable-user": {}, "delete-client": {}, restart: {} } },
    },
    componentTypes: {
      "org.keycloak.models.workflow.WorkflowStepProvider": [{ id: "disable-user", helpText: "Disables the user" }],
    },
  });
  expect(fallback.events.map((e) => [e.id, e.resourceType])).toEqual([
    ["client-created", "CLIENTS"],
    ["user-created", "USERS"],
  ]);
  expect(fallback.step("delete-client")?.category).toBe("client");
  expect(fallback.step("restart")?.params[0].key).toBe("position");
  expect(fallback.step("disable-user")?.description).toBe("Disables the user");
});

test("strings that YAML 1.1 reads as booleans are quoted, so Keycloak stores them as written", () => {
  const { yaml } = generateYaml(
    {
      name: "quoting",
      on: [{ event: "user-created" }],
      steps: [
        {
          uses: "set-user-attribute",
          pairs: [
            { key: "swept", value: "yes" },
            { key: "vpn", value: "off" },
            { key: "team", value: "blue" },
          ],
        },
        { uses: "delete-user", params: { "propagate-to-provider": "true" } },
      ],
    },
    cat,
  );
  expect(yaml).toContain('swept: "yes"');
  expect(yaml).toContain('vpn: "off"');
  expect(yaml).toContain("team: blue");
  expect(yaml).toContain("propagate-to-provider: true");
  expect(yaml).toMatch(/^on: user-created$/m);
});
