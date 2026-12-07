/**
 * Admin UI organization tests — integration mode only.
 *
 * Tests the Phase Two Organizations UI within the phasetwo-ui admin console:
 *   - List page renders
 *   - Create org via UI
 *   - View org detail
 *   - Members tab — add a member
 *   - Roles tab — assign a role to a member
 *   - Invitations — role picker contents, POST body and 401 handling
 *
 * Run with: PLAYWRIGHT_INTEGRATION=true pnpm test:e2e
 */

import { test, expect } from "@playwright/test";
import {
  getAdminToken,
  findOrgByName,
  findUserId,
  deleteOrg,
  removeMember,
} from "../helpers/api";
import { LOOKUP_ADA } from "../helpers/user-lookup-fixtures";

const KC_BASE = process.env.KC_BASE_URL ?? "http://localhost:8080/auth";
const KC_REALM = process.env.KC_REALM ?? "phasetwo-ui";
const ADMIN_CONSOLE = `${KC_BASE}/admin/${KC_REALM}/console`;
const UI_ORG_NAME = "ui-test-org";

test.afterAll(async () => {
  const token = await getAdminToken();
  const org = await findOrgByName(token, UI_ORG_NAME);
  if (org) await deleteOrg(token, org.id);

  // Undo the member added by "can invite/add a member via the UI".
  const fixtureOrg = await findOrgByName(token, "e2e-test-org");
  const userId = await findUserId(token, LOOKUP_ADA.username);
  if (fixtureOrg && userId) {
    await removeMember(token, fixtureOrg.id, userId).catch(() => {});
  }
});

// ── Organizations list ────────────────────────────────────────────────────────

test("Organizations list page loads", async ({ page }) => {
  await page.goto(`${ADMIN_CONSOLE}/#/${KC_REALM}/ext-organizations`);
  await expect(
    page.getByRole("heading", { name: /organizations/i })
  ).toBeVisible({ timeout: 15_000 });
});

test("fixture org appears in the list", async ({ page }) => {
  await page.goto(`${ADMIN_CONSOLE}/#/${KC_REALM}/ext-organizations`);
  await expect(page.getByText("e2e-test-org")).toBeVisible({ timeout: 10_000 });
});

// ── Create org via UI ─────────────────────────────────────────────────────────

test("can create an organization via the UI", async ({ page }) => {
  await page.goto(`${ADMIN_CONSOLE}/#/${KC_REALM}/ext-organizations`);

  // Click the create / add button
  await page.getByRole("button", { name: /create organization|add organization/i }).click();

  // Fill in the org name
  const nameInput = page.getByLabel(/name/i).first();
  await nameInput.fill(UI_ORG_NAME);

  // Save
  await page.getByRole("button", { name: /save|create/i }).click();

  // Verify we land on the org detail page or the list now contains it
  await expect(
    page.getByText(UI_ORG_NAME)
  ).toBeVisible({ timeout: 10_000 });
});

// ── Members tab ───────────────────────────────────────────────────────────────

test("can navigate to members tab and see existing members", async ({
  page,
}) => {
  await page.goto(`${ADMIN_CONSOLE}/#/${KC_REALM}/ext-organizations`);
  await page.getByRole("link", { name: "e2e-test-org" }).click();

  await page.getByRole("tab", { name: /members/i }).click();

  // Both fixture members should be listed (global setup adds more members whose usernames
  // start with these, so match the usernames exactly)
  await expect(page.getByRole("link", { name: "org-admin", exact: true })).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByRole("link", { name: "org-member", exact: true })).toBeVisible();
});

test("can invite/add a member via the UI", async ({ page }) => {
  // Navigate to a fresh org members tab
  await page.goto(`${ADMIN_CONSOLE}/#/${KC_REALM}/ext-organizations`);
  await page.getByRole("link", { name: "e2e-test-org" }).click();
  await page.getByRole("tab", { name: /members/i }).click();

  // Open the add member dialog
  const addButton = page.getByRole("button", { name: /add member|invite/i });
  await addButton.click();

  // Look up a user who is not a member yet (existing members are hidden)
  const searchInput = page.getByRole("dialog").getByTestId("user-lookup-value");
  await searchInput.fill(LOOKUP_ADA.username);
  await searchInput.press("Enter");

  // Select the user from results
  await page
    .getByRole("dialog")
    .getByRole("row", { name: new RegExp(LOOKUP_ADA.username) })
    .getByRole("checkbox")
    .check();

  // Confirm
  const confirmBtn = page.getByRole("dialog").getByRole("button", {
    name: /add|confirm|save/i,
  });
  await confirmBtn.click();

  // Member should appear in the list
  await expect(
    page.getByRole("link", { name: LOOKUP_ADA.username, exact: true })
  ).toBeVisible({ timeout: 10_000 });
});

// ── Roles tab ─────────────────────────────────────────────────────────────────

test("can view roles tab and see available roles", async ({ page }) => {
  await page.goto(`${ADMIN_CONSOLE}/#/${KC_REALM}/ext-organizations`);
  await page.getByRole("link", { name: "e2e-test-org" }).click();

  await page.getByRole("tab", { name: /roles/i }).click();

  // Phase Two creates permission-scoped roles by default (e.g. manage-organization)
  await expect(page.getByText("manage-organization")).toBeVisible({ timeout: 10_000 });
});

test("can assign a role to a member via the UI", async ({ page }) => {
  await page.goto(`${ADMIN_CONSOLE}/#/${KC_REALM}/ext-organizations`);
  await page.getByRole("link", { name: "e2e-test-org" }).click();
  await page.getByRole("tab", { name: /members/i }).click();

  // A member's username opens their Roles tab: a checklist of the org's roles, with a
  // "Has role" column showing what the member holds now
  await page.getByRole("link", { name: "org-member", exact: true }).click();
  const roleRow = () =>
    page.getByRole("row").filter({ has: page.locator("td", { hasText: /^view-members$/ }) });
  await expect(roleRow()).toBeVisible({ timeout: 10_000 });
  const held = (await roleRow().locator("td").last().innerText()).trim() === "Yes";

  // select the role and save: it is granted (or, if the member held it, revoked)
  await roleRow().getByRole("checkbox").setChecked(!held);
  await page.getByRole("button", { name: /^save$/i }).click();
  await expect(page.getByText("Role assignments updated.").first()).toBeVisible({
    timeout: 10_000,
  });
  await expect(roleRow().locator("td").last()).toHaveText(held ? "No" : "Yes");

  // restore
  await roleRow().getByRole("checkbox").setChecked(held);
  await page.getByRole("button", { name: /^save$/i }).click();
  await expect(roleRow().locator("td").last()).toHaveText(held ? "Yes" : "No");
});

// ── Invitations — role picker ─────────────────────────────────────────────────
//
// The POST is intercepted, so these tests check what the UI sends and how it
// reacts, without creating invitations or depending on the server's role rules
// (p2-inc/keycloak-orgs#517). The test admin has realm `manage-organizations`,
// so every org role is offered.

async function openInviteModal(page: import("@playwright/test").Page) {
  await page.goto(`${ADMIN_CONSOLE}/#/${KC_REALM}/ext-organizations`);
  await page.getByRole("link", { name: "e2e-test-org" }).click();
  await page.getByRole("tab", { name: /invitations/i }).click();
  // the toolbar button, or the empty state's when the org has no invitations yet
  await page
    .getByTestId("addInvitation")
    .or(page.getByRole("button", { name: /invite user/i }))
    .first()
    .click();
  return page.getByRole("dialog");
}

test("invitation role picker sends no roles by default", async ({ page }) => {
  let body: Record<string, unknown> | undefined;
  await page.route("**/orgs/*/invitations", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    body = route.request().postDataJSON();
    await route.fulfill({ status: 201 });
  });

  const dialog = await openInviteModal(page);
  const rolesInput = dialog.getByPlaceholder(/select roles/i);
  await expect(rolesInput).toBeVisible({ timeout: 10_000 });

  await dialog.getByTestId("email-input").fill("no-roles@example.com");
  await dialog.getByTestId("createinvitation").click();

  await expect(dialog).not.toBeVisible({ timeout: 10_000 });
  expect(body?.email).toBe("no-roles@example.com");
  expect(body?.roles).toBeUndefined();
});

test("invitation role picker offers every org role and sends the selection", async ({
  page,
}) => {
  let body: Record<string, unknown> | undefined;
  await page.route("**/orgs/*/invitations", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    body = route.request().postDataJSON();
    await route.fulfill({ status: 201 });
  });

  const dialog = await openInviteModal(page);
  await dialog.getByTestId("email-input").fill("with-roles@example.com");

  const rolesInput = dialog.getByPlaceholder(/select roles/i);
  await rolesInput.click();
  // A default org role the test admin does not hold as an org member.
  await dialog.getByRole("option", { name: "view-members", exact: true }).click();

  await dialog.getByTestId("createinvitation").click();

  await expect(dialog).not.toBeVisible({ timeout: 10_000 });
  expect(body?.roles).toEqual(["view-members"]);
});

test("a 401 for the selected roles keeps the invite modal open", async ({
  page,
}) => {
  await page.route("**/orgs/*/invitations", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ error: "Unauthorized" }),
    });
  });

  const dialog = await openInviteModal(page);
  await dialog.getByTestId("email-input").fill("denied@example.com");
  await dialog.getByPlaceholder(/select roles/i).click();
  await dialog.getByRole("option", { name: "view-members", exact: true }).click();
  await dialog.getByTestId("createinvitation").click();

  await expect(
    page.getByText(/not allowed to assign one or more of the selected roles/i)
  ).toBeVisible({ timeout: 10_000 });
  await expect(dialog).toBeVisible();
});

// ── Roles — very long names (#128) ────────────────────────────────────────────
//
// Role names can be 255 characters. One that long used to stretch the table
// past the viewport, leaving the row's kebab menu (and so Delete) out of reach.
// The role list and the DELETE are intercepted, so nothing is created.

test("a role with a 255-character name can be deleted at 1280px", async ({
  page,
}) => {
  const longName = "a".repeat(255);
  await page.setViewportSize({ width: 1280, height: 720 });

  let deletedUrl: string | undefined;
  await page.route("**/orgs/*/roles", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await route.fulfill({
      json: [
        { id: "long-name", name: longName, description: "d".repeat(255) },
        { id: "view-roles", name: "view-roles" },
      ],
    });
  });
  await page.route("**/orgs/*/roles/*", async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    deletedUrl = route.request().url();
    await route.fulfill({ status: 204 });
  });

  await page.goto(`${ADMIN_CONSOLE}/#/${KC_REALM}/ext-organizations`);
  await page.getByRole("link", { name: "e2e-test-org" }).click();
  await page.getByRole("tab", { name: /roles/i }).click();

  const row = page.getByRole("row").filter({ hasText: longName });
  const kebab = row.getByRole("button", { name: /kebab toggle/i });
  await expect(kebab).toBeVisible({ timeout: 10_000 });

  // The kebab sits inside the viewport without any horizontal scrolling.
  const box = (await kebab.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(1280);

  await kebab.click();
  await page.getByRole("menuitem", { name: /delete role/i }).click();
  await page.getByTestId("confirm").click();

  await expect.poll(() => deletedUrl).toContain(`/roles/${longName}`);
});
