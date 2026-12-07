/// <reference lib="dom" />
/**
 * Acceptance tests for the visual workflow builder on the workflow details page.
 *
 * A workflow built on the canvas is created through the stock admin console flow (Create
 * workflow, then Create), and the test then asks Keycloak's own workflow endpoint for it: the
 * stored definition must mean the same as the YAML the builder showed. The same holds after a
 * visual edit and after an edit of the YAML.
 *
 * Run with: PLAYWRIGHT_INTEGRATION=true pnpm test:e2e --project admin-ui
 */

import { test, expect, type Locator, type Page } from "@playwright/test";
import YAML from "yaml";
import { getAdminToken, KC_BASE, KC_REALM } from "../helpers/api";
import {
  WF_PREFIX,
  deleteTestWorkflows,
  ensureWorkflowFixtures,
  findWorkflowByName,
  getWorkflow,
  normalizeWorkflow,
} from "../helpers/workflows";

const CONSOLE = `${KC_BASE}/admin/${KC_REALM}/console/#/${KC_REALM}`;
const NAME = `${WF_PREFIX}contractor-access`;

let token: string;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  token = await getAdminToken();
  await ensureWorkflowFixtures(token);
  await deleteTestWorkflows(token);
});

test.afterAll(async () => {
  await deleteTestWorkflows(await getAdminToken());
});

// Wide enough for the palette, canvas and YAML pane side by side (narrower, the YAML is a drawer).
test.use({ viewport: { width: 1600, height: 1000 } });

// ---------- page helpers ----------

const yamlPane = (page: Page) => page.getByTestId("wfb-yaml-code");

/** The YAML the builder currently shows, as text. */
async function shownYaml(page: Page) {
  const lines = await yamlPane(page).locator(".wfb-lc").allInnerTexts();
  return lines.join("\n") + "\n";
}

function node(page: Page, kind: string, text?: string): Locator {
  const n = page.locator(`[data-testid^="wfb-node-${kind}"]`);
  return text ? n.filter({ hasText: text }) : n;
}

async function selectNode(page: Page, n: Locator) {
  // the view stays where the last selection panned it, so bring every block into view first
  await page.locator(".react-flow__controls-fitview").click();
  await n.locator(".wfb-node-title").click();
  await expect(page.getByTestId("wfb-inspector")).toBeVisible();
}

async function openWorkflowFromList(page: Page, name: string) {
  await page.goto(`${CONSOLE}/workflows`);
  await page.getByRole("link", { name }).click();
  await expect(page.getByTestId("workflow-builder")).toBeVisible();
  await expect(yamlPane(page)).toContainText(`name: ${name}`);
}

async function storedDefinition(name: string) {
  const summary = await findWorkflowByName(token, name);
  expect(summary, `workflow ${name} exists`).toBeTruthy();
  return getWorkflow(token, summary!.id);
}

// ---------- tests ----------

test("a workflow built on the canvas is created, and Keycloak stores what the YAML pane showed", async ({
  page,
}) => {
  await page.goto(`${CONSOLE}/workflows`);
  // the toolbar button, or the empty state's when the realm has no workflows yet
  await page.getByRole("button", { name: "Create workflow" }).or(page.getByTestId("create-workflow")).first().click();
  await expect(page.getByTestId("workflow-builder")).toBeVisible();
  await expect(page.getByTestId("save")).toBeDisabled();

  // workflow settings
  await selectNode(page, node(page, "workflow"));
  await page.getByTestId("wfb-field-name").fill(NAME);
  await page.getByTestId("wfb-field-concurrency").selectOption("restart-in-progress");

  // trigger
  await page.getByTestId("wfb-add-event-user-group-membership-added").click();
  await page.getByTestId("wfb-field-event-arg").fill("/Contractors");

  // condition, negated
  await page.getByTestId("wfb-add-condition-has-role").click();
  await page.getByRole("button", { name: "not", exact: true }).click();
  await page.getByTestId("wfb-field-condition-arg-0").fill("auditor");

  // steps, with an edit and a removal along the way
  await page.getByTestId("wfb-add-step-grant-role").click();
  await page.getByTestId("wfb-field-param-role").fill("contractor");
  await page.getByTestId("wfb-add-step-disable-user").click();
  await page.getByTestId("wfb-delete-node").click();
  await page.getByTestId("wfb-add-step-notify-user").click();
  await page.getByTestId("wfb-field-after").fill("30d");
  await page.getByTestId("wfb-field-param-subject").fill("Your contractor access ends in 7 days");
  await page.getByTestId("wfb-field-after").fill("23d");
  await page.getByTestId("wfb-add-step-leave-group").click();
  await page.getByRole("button", { name: "7d", exact: true }).click();
  await page.getByTestId("wfb-field-param-group").fill("/Contractors");

  const yaml = await shownYaml(page);
  expect(YAML.parse(yaml)).toEqual({
    name: NAME,
    on: "user-group-membership-added(/Contractors)",
    if: "not has-role(auditor)",
    concurrency: { "restart-in-progress": true },
    steps: [
      { uses: "grant-role", with: { role: "contractor" } },
      { uses: "notify-user", after: "23d", with: { subject: "Your contractor access ends in 7 days" } },
      { uses: "leave-group", after: "7d", with: { group: "/Contractors" } },
    ],
  });
  await expect(page.getByTestId("wfb-checks")).not.toContainText("error");

  await page.getByTestId("save").click();
  await expect(page.getByText("The workflow has been created.")).toBeVisible();
  await expect(page).toHaveURL(/\/workflows$/);
  await expect(page.getByRole("link", { name: NAME })).toBeVisible();

  expect(normalizeWorkflow(await storedDefinition(NAME))).toEqual(normalizeWorkflow(yaml));
});

test("the stored workflow opens on the canvas, and a visual edit is saved", async ({ page }) => {
  await openWorkflowFromList(page, NAME);
  await expect(node(page, "event")).toHaveCount(1);
  await expect(node(page, "condition")).toHaveCount(1);
  await expect(node(page, "step")).toHaveCount(3);
  expect(normalizeWorkflow(await shownYaml(page))).toEqual(
    normalizeWorkflow(await storedDefinition(NAME)),
  );

  await selectNode(page, node(page, "step", "Leave group"));
  await page.getByTestId("wfb-field-after").fill("14d");
  await selectNode(page, node(page, "step", "Grant role"));
  await page.getByTestId("wfb-field-param-role").fill("contractor, developer");
  await page.getByTestId("wfb-add-step-set-user-attribute").click();
  await page.getByTestId("wfb-pair-key-0").fill("contract");
  await page.getByTestId("wfb-pair-value-0").fill("active");

  const yaml = await shownYaml(page);
  await page.getByTestId("save").click();
  // the review dialog shows the change before it is saved
  await expect(page.getByTestId("wfb-diff")).toContainText("after: 14d");
  await page.getByTestId("wfb-confirm-save").click();
  await expect(page.getByText("Workflow updated successfully")).toBeVisible();

  const stored = await storedDefinition(NAME);
  expect(normalizeWorkflow(stored)).toEqual(normalizeWorkflow(yaml));
  const steps = stored.steps as { uses: string; after?: string; with?: Record<string, unknown> }[];
  expect(steps.map((s) => s.uses)).toEqual([
    "grant-role",
    "set-user-attribute",
    "notify-user",
    "leave-group",
  ]);
  expect(steps[3].after).toBe("14d");
});

test("a YAML edit rebuilds the canvas and is saved", async ({ page }) => {
  await openWorkflowFromList(page, NAME);
  await page.getByTestId("wfb-yaml-edit").click();
  const editor = page.locator("textarea#wfb-yaml-editor");
  const text = await editor.inputValue();
  // steps is the last key, so a step appended to the text is the last step
  expect(text.trimEnd().split("\n").pop()).toMatch(/^ {6}group: \/Contractors$/);
  const edited =
    text
      .replace("Your contractor access ends in 7 days", "Your access ends next week")
      .replace(/(- uses: leave-group\n {4}after: )14d/, "$130d")
      .trimEnd() + "\n  - uses: disable-user\n    after: 1d\n";
  expect(edited).not.toBe(text);
  await editor.fill(edited);
  await page.getByTestId("wfb-yaml-apply").click();

  await expect(node(page, "step")).toHaveCount(5);
  await expect(node(page, "step", "Disable user")).toBeVisible();
  const yaml = await shownYaml(page);
  expect(normalizeWorkflow(yaml)).toEqual(normalizeWorkflow(edited));

  await page.getByTestId("save").click();
  await page.getByTestId("wfb-confirm-save").click();
  await expect(page.getByText("Workflow updated successfully")).toBeVisible();
  const stored = await storedDefinition(NAME);
  expect(normalizeWorkflow(stored)).toEqual(normalizeWorkflow(yaml));

  // and it is what the page shows after a reload
  await page.reload();
  await expect(yamlPane(page)).toContainText("Your access ends next week");
  expect(normalizeWorkflow(await shownYaml(page))).toEqual(normalizeWorkflow(stored));
});

test("a definition with errors cannot be saved, and creates nothing", async ({ page }) => {
  const name = `${WF_PREFIX}rejected`;
  await page.goto(`${CONSOLE}/workflows/create/new`);
  await expect(page.getByTestId("workflow-builder")).toBeVisible();
  await page.getByTestId("wfb-yaml-edit").click();
  await page
    .locator("textarea#wfb-yaml-editor")
    .fill(`name: ${name}\non: user-created\nsteps:\n  - uses: disable-user\n    after: 7x\n`);
  await page.getByTestId("wfb-yaml-apply").click();
  await expect(page.getByTestId("wfb-checks")).toContainText("is not a valid duration");
  const save = page.getByTestId("save");
  await expect(save).toHaveAttribute("aria-disabled", "true");
  await save.hover();
  await expect(page.getByText("Fix the 1 error in the checks before saving.")).toBeVisible();
  await save.click({ force: true });
  await expect(page).toHaveURL(/\/workflows\/create\/new$/);
  expect(await findWorkflowByName(token, name)).toBeUndefined();
});

test("undo and redo restore the canvas", async ({ page }) => {
  await page.goto(`${CONSOLE}/workflows/create/new`);
  await expect(page.getByTestId("workflow-builder")).toBeVisible();
  await page.getByTestId("wfb-add-step-disable-user").click();
  await page.getByTestId("wfb-add-step-notify-user").click();
  await expect(node(page, "step")).toHaveCount(2);
  await page.getByTestId("wfb-delete-node").click();
  await expect(node(page, "step")).toHaveCount(1);
  // the toast's Undo and the toolbar's both work
  await page.getByTestId("wfb-toast-undo").click();
  await expect(node(page, "step")).toHaveCount(2);
  await page.getByTestId("wfb-undo").click();
  await expect(node(page, "step")).toHaveCount(1);
  await page.getByTestId("wfb-redo").click();
  await expect(node(page, "step")).toHaveCount(2);
});

test("a step inserted from the + on an arrow goes there, and the timeline counts from the trigger", async ({
  page,
}) => {
  await page.goto(`${CONSOLE}/workflows/create/new`);
  await page.getByTestId("wfb-empty-example-wfbExampleInactive").click();
  await expect(node(page, "step")).toHaveCount(4);
  const first = node(page, "step", "Notify user").first();
  const firstId = (await first.getAttribute("data-testid"))!.replace("wfb-node-", "");
  await page.getByTestId(`wfb-insert-after-${firstId}`).click();
  await page.getByTestId("wfb-insert-menu").locator("input").fill("grant");
  await page.keyboard.press("Enter");
  await page.getByTestId("wfb-field-param-role").fill("developer");
  const steps = YAML.parse(await shownYaml(page)).steps as { uses: string }[];
  expect(steps.map((x) => x.uses)).toEqual([
    "notify-user",
    "grant-role",
    "notify-user",
    "disable-user",
    "notify-user",
  ]);

  await page.getByTestId("wfb-tab-timeline").click();
  const timeline = page.getByTestId("wfb-timeline");
  await expect(timeline).toContainText("Day 90");
  await expect(timeline).toContainText("Day 150");
  await expect(timeline).toContainText("Day 157");
});

test("an example asks before replacing work, and leaving with unsaved changes asks first", async ({ page }) => {
  await page.goto(`${CONSOLE}/workflows/create/new`);
  await page.getByTestId("wfb-field-name").fill(`${WF_PREFIX}unsaved`);
  await page.getByTestId("wfb-examples").click();
  await page.getByTestId("wfb-example-wfbExampleOffboard").click();
  await page.getByTestId("wfb-confirm-example").click();
  await expect(page.getByTestId("wfb-field-name")).toHaveValue("Offboard leavers");
  await expect(page.getByTestId("wfb-unsaved")).toBeVisible();

  await page.getByTestId("cancel").click();
  await expect(page.getByText("Leave without saving?")).toBeVisible();
  await page.getByTestId("wfb-stay").click();
  await expect(page).toHaveURL(/\/workflows\/create\/new$/);
  await page.getByTestId("cancel").click();
  await page.getByTestId("wfb-leave").click();
  await expect(page).toHaveURL(/\/workflows$/);
});

test.describe("dark mode", () => {
  test.use({ colorScheme: "dark" });

  test("the canvas follows the admin console's dark theme", async ({ page }) => {
    await openWorkflowFromList(page, NAME);
    await expect(page.locator("html")).toHaveClass(/pf-v5-theme-dark/);
    const colors = await page.evaluate(() => {
      const bg = (sel: string) => getComputedStyle(document.querySelector(sel)!).backgroundColor;
      return { canvas: bg(".wfb-canvas"), node: bg(".wfb-node"), body: bg(".pf-v5-c-page__main-section") };
    });
    // a dark surface: every channel well below the midpoint
    for (const c of Object.values(colors)) {
      const rgb = await page.evaluate((css) => {
        const el = document.createElement("div");
        el.style.color = css;
        document.body.appendChild(el);
        const out = getComputedStyle(el).color;
        el.remove();
        const ctx = document.createElement("canvas").getContext("2d")!;
        ctx.fillStyle = out;
        ctx.fillRect(0, 0, 1, 1);
        return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
      }, c);
      expect(Math.max(...rgb), `${c} is dark`).toBeLessThan(110);
    }
  });
});
