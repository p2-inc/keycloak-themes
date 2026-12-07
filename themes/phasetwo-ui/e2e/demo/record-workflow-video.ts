/**
 * Records a video of the visual workflow builder in the admin console: create a workflow on the
 * canvas (with edits along the way), save it and find it in the list, edit it visually, edit its
 * YAML, save again and show that Keycloak stored the result. Ends with the same page in dark mode.
 *
 * Needs the Docker Keycloak (see the README) and runs with Node's TypeScript support:
 *
 *   node e2e/demo/record-workflow-video.ts [output-dir]
 *
 * PW_CHROMIUM_PATH points it at a Chromium other than the one Playwright installed.
 * The .webm is written to the output directory (default test-results/demo). Playwright test runs
 * empty test-results, so pass a directory outside it to keep the video.
 */

import { chromium, type Locator, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";
import YAML from "yaml";

const KC_BASE = process.env.KC_BASE_URL ?? "http://localhost:8080/auth";
const REALM = process.env.KC_REALM ?? "phasetwo-ui";
const NAME = "contractor-access";
const OUT = path.resolve(process.argv[2] ?? "test-results/demo");
const SIZE = { width: 1600, height: 1000 };

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function adminToken() {
  const res = await fetch(`${KC_BASE}/realms/master/protocol/openid-connect/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: "admin-cli",
      grant_type: "password",
      username: process.env.KC_ADMIN ?? "admin",
      password: process.env.KC_ADMIN_PASSWORD ?? "admin",
    }),
  });
  return ((await res.json()) as { access_token: string }).access_token;
}

async function api(pathname: string, init: RequestInit = {}) {
  const token = await adminToken();
  return fetch(`${KC_BASE}/admin/realms/${REALM}${pathname}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...init.headers },
  });
}

async function workflowByName(name: string) {
  const list = YAML.parse(await (await api("/workflows")).text()) as { id: string; name: string }[];
  return list?.find((w) => w.name === name);
}

/** A cursor, click ripples and a caption bar: headless video shows none of the real ones. */
const OVERLAY = () => {
  const install = () => {
    if (document.getElementById("demo-cursor")) return;
    const style = document.createElement("style");
    style.textContent = `
      #demo-cursor { position: fixed; z-index: 2147483647; pointer-events: none; width: 22px; height: 22px;
        margin: -3px 0 0 -3px; transition: transform 60ms; left: -50px; top: -50px; }
      #demo-cursor svg { filter: drop-shadow(0 1px 2px rgba(0,0,0,.5)); }
      .demo-ripple { position: fixed; z-index: 2147483646; pointer-events: none; width: 34px; height: 34px;
        margin: -17px 0 0 -17px; border-radius: 50%; border: 3px solid #f59e0b; animation: demo-ripple .5s ease-out forwards; }
      @keyframes demo-ripple { from { transform: scale(.3); opacity: 1 } to { transform: scale(1.4); opacity: 0 } }
      #demo-caption { position: fixed; z-index: 2147483645; left: 50%; bottom: 22px; transform: translateX(-50%);
        max-width: 1100px; padding: 10px 20px; border-radius: 10px; background: rgba(15, 23, 42, .92); color: #fff;
        font: 500 17px/1.4 system-ui, sans-serif; box-shadow: 0 6px 24px rgba(0,0,0,.35); pointer-events: none;
        transition: opacity .25s; }
      #demo-caption:empty { opacity: 0 }
      #demo-card { position: fixed; z-index: 2147483644; right: 28px; top: 90px; width: 560px; max-height: 760px;
        overflow: auto; padding: 16px 18px; border-radius: 12px; background: #0f172a; color: #e2e8f0;
        font: 13px/1.5 ui-monospace, Menlo, monospace; box-shadow: 0 10px 40px rgba(0,0,0,.45); white-space: pre; }
      #demo-card b { font: 600 14px/1.4 system-ui, sans-serif; color: #93c5fd; display: block; margin-bottom: 8px; white-space: normal; }`;
    document.head.appendChild(style);
    const cursor = document.createElement("div");
    cursor.id = "demo-cursor";
    cursor.innerHTML =
      '<svg width="22" height="22" viewBox="0 0 22 22"><path d="M3 2 L3 18 L7.5 14 L10.5 20.5 L13 19.4 L10.2 13 L16 13 Z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    document.body.appendChild(cursor);
    const caption = document.createElement("div");
    caption.id = "demo-caption";
    document.body.appendChild(caption);
    const saved = sessionStorage.getItem("demo-caption");
    if (saved) caption.textContent = saved;
    const pos = sessionStorage.getItem("demo-cursor");
    if (pos) {
      const [x, y] = pos.split(",");
      cursor.style.left = `${x}px`;
      cursor.style.top = `${y}px`;
    }
    document.addEventListener(
      "mousemove",
      (e) => {
        cursor.style.left = `${e.clientX}px`;
        cursor.style.top = `${e.clientY}px`;
        sessionStorage.setItem("demo-cursor", `${e.clientX},${e.clientY}`);
      },
      true,
    );
    document.addEventListener(
      "mousedown",
      (e) => {
        const r = document.createElement("div");
        r.className = "demo-ripple";
        r.style.left = `${e.clientX}px`;
        r.style.top = `${e.clientY}px`;
        document.body.appendChild(r);
        setTimeout(() => r.remove(), 600);
        cursor.style.transform = "scale(.85)";
      },
      true,
    );
    document.addEventListener("mouseup", () => (cursor.style.transform = ""), true);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", install);
  else install();
};

class Demo {
  page: Page;
  constructor(page: Page) {
    this.page = page;
  }

  async caption(text: string, hold = 0) {
    await this.page.evaluate((t) => {
      sessionStorage.setItem("demo-caption", t);
      const el = document.getElementById("demo-caption");
      if (el) el.textContent = t;
    }, text);
    if (hold) await pause(hold);
  }

  async moveTo(target: Locator) {
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    if (!box) throw new Error(`no box for ${target}`);
    await this.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 18 });
    await pause(220);
  }

  async click(target: Locator, after = 450) {
    await this.moveTo(target);
    await target.click();
    await pause(after);
  }

  async type(target: Locator, text: string, { replace = false } = {}) {
    await this.click(target, 150);
    if (replace) {
      await this.page.keyboard.press("ControlOrMeta+a");
      await pause(150);
    }
    await target.pressSequentially(text, { delay: 55 });
    await pause(350);
  }

  /** Select `find` inside a textarea and type `replacement` over it. */
  async replaceInTextarea(area: Locator, find: string, replacement: string) {
    await area.evaluate(
      (el, f) => {
        const t = el as HTMLTextAreaElement;
        const i = t.value.indexOf(f);
        if (i < 0) throw new Error(`"${f}" not in the editor`);
        t.focus();
        t.setSelectionRange(i, i + f.length);
      },
      find,
    );
    await pause(500);
    await this.page.keyboard.type(replacement, { delay: 55 });
    await pause(400);
  }

  async appendToTextarea(area: Locator, text: string) {
    await area.evaluate((el) => {
      const t = el as HTMLTextAreaElement;
      t.focus();
      t.setSelectionRange(t.value.length, t.value.length);
      t.scrollTop = t.scrollHeight;
    });
    await pause(400);
    // the editor may indent a new line: select that indent so the typed line replaces it
    for (const line of text.split("\n")) {
      await this.page.keyboard.press("Enter");
      await area.evaluate((el) => {
        const t = el as HTMLTextAreaElement;
        const end = t.selectionStart;
        const start = t.value.lastIndexOf("\n", end - 1) + 1;
        t.setSelectionRange(start, end);
      });
      await this.page.keyboard.type(line, { delay: 55 });
    }
    await pause(400);
  }

  async showCard(title: string, body: string) {
    await this.page.evaluate(
      ([t, b]) => {
        document.getElementById("demo-card")?.remove();
        const card = document.createElement("div");
        card.id = "demo-card";
        const head = document.createElement("b");
        head.textContent = t;
        card.appendChild(head);
        card.appendChild(document.createTextNode(b));
        document.body.appendChild(card);
      },
      [title, body],
    );
  }

  async hideCard() {
    await this.page.evaluate(() => document.getElementById("demo-card")?.remove());
  }
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  // start from a realm without the demo workflow
  const existing = await workflowByName(NAME);
  if (existing) await api(`/workflows/${existing.id}`, { method: "DELETE" });

  const browser = await chromium.launch({
    executablePath: process.env.PW_CHROMIUM_PATH || undefined,
  });
  const context = await browser.newContext({
    viewport: SIZE,
    colorScheme: "light",
    recordVideo: { dir: OUT, size: SIZE },
  });
  await context.addInitScript(OVERLAY);
  const page = await context.newPage();
  const d = new Demo(page);
  const t = (id: string) => page.getByTestId(id);
  const node = (kind: string, text: string) =>
    page.locator(`[data-testid^="wfb-node-${kind}"]`).filter({ hasText: text }).locator(".wfb-node-title");

  // ---------- sign in ----------
  await page.goto(`${KC_BASE}/admin/${REALM}/console/`);
  await d.caption("Keycloak 26.8 admin console with the phasetwo-ui theme", 800);
  await d.type(page.getByLabel("Username or email"), "admin");
  await d.type(page.getByLabel("Password", { exact: true }), "admin");
  await d.click(page.getByRole("button", { name: /sign in/i }), 0);
  await page.waitForSelector(".keycloak__page_nav__nav", { timeout: 20_000 });
  await pause(1200);

  // ---------- create ----------
  await d.caption("Workflows: open the list and create a new one");
  await d.click(page.getByTestId("nav-item-workflows").or(page.getByRole("link", { name: "Workflows" })).first(), 1200);
  await d.click(page.getByRole("button", { name: "Create workflow" }).or(t("create-workflow")).first(), 1500);
  await d.caption("The create page is now a canvas, with the YAML it produces beside it", 2500);

  await d.caption("Name the workflow");
  await d.click(node("workflow", "Untitled workflow"));
  await d.type(t("wfb-field-name"), NAME);
  await d.click(t("wfb-field-concurrency"), 300);
  await t("wfb-field-concurrency").selectOption("restart-in-progress");
  await pause(800);

  await d.caption("Trigger: when a user joins the Contractors group");
  await d.click(t("wfb-add-event-user-group-membership-added"), 900);
  await d.type(t("wfb-field-event-arg"), "/Contractors");

  await d.caption("Condition: unless the user is an auditor");
  await d.click(t("wfb-add-condition-has-role"), 900);
  await d.click(page.getByRole("button", { name: "not", exact: true }));
  await d.type(t("wfb-field-condition-arg-0"), "auditor");

  await d.caption("Steps: grant a role right away…");
  await d.click(t("wfb-add-step-grant-role"), 900);
  await d.type(t("wfb-field-param-role"), "contractor");

  await d.caption("…add a step by mistake, and delete it");
  await d.click(t("wfb-add-step-disable-user"), 900);
  await d.click(t("wfb-delete-node"), 900);

  await d.caption("…email a reminder 23 days later…");
  await d.click(t("wfb-add-step-notify-user"), 900);
  await d.click(page.getByRole("button", { name: "30d", exact: true }));
  await d.type(t("wfb-field-after"), "23d", { replace: true });
  await d.type(t("wfb-field-param-subject"), "Your contractor access ends in 7 days");

  await d.caption("…and remove the user from the group a week after that");
  await d.click(t("wfb-add-step-leave-group"), 900);
  await d.click(page.getByRole("button", { name: "7d", exact: true }));
  await d.type(t("wfb-field-param-group"), "/Contractors");

  await d.caption("An edit while creating: grant a second role in the first step");
  await d.click(node("step", "Grant role"), 700);
  await d.type(t("wfb-field-param-role"), "contractor, developer", { replace: true });
  await d.click(page.getByRole("button", { name: "Close" }), 900);

  await d.caption("Each block maps to its lines of YAML: hover either side");
  for (const label of ["Notify user", "Leave group"]) {
    await d.moveTo(node("step", label));
    await pause(1000);
  }
  await d.moveTo(page.locator(".wfb-yl", { hasText: "uses: grant-role" }));
  await pause(1300);

  await d.caption("Create: the admin console posts this YAML to Keycloak's workflow endpoint");
  await d.click(t("save"), 0);
  await page.getByText("The workflow has been created.").waitFor();
  await pause(1200);
  await d.caption("Saved, and listed with the realm's workflows", 2500);

  // ---------- edit visually ----------
  await d.caption("Open it again: the canvas is rebuilt from what Keycloak stored");
  await d.click(page.getByRole("link", { name: NAME }), 1800);
  await pause(1200);

  await d.caption("Edit visually: wait 14 days instead of 7 before leaving the group");
  await d.click(node("step", "Leave group"), 700);
  await d.type(t("wfb-field-after"), "14d", { replace: true });

  await d.caption("…and record the contract on the user right after the role grant");
  await d.click(node("step", "Grant role"), 700);
  await d.click(t("wfb-add-step-set-user-attribute"), 900);
  await d.type(t("wfb-pair-key-0"), "contract");
  await d.type(t("wfb-pair-value-0"), "active");
  await d.click(page.getByRole("button", { name: "Close" }), 700);

  await d.caption("Save");
  await d.click(t("save"), 0);
  await page.getByText("Workflow updated successfully").waitFor();
  await pause(2200);

  // ---------- edit the YAML ----------
  await d.caption("Now edit the YAML directly");
  await d.click(t("wfb-yaml-edit"), 900);
  const editor = page.locator("textarea#wfb-yaml-editor");
  await d.caption("Reword the reminder…");
  await d.replaceInTextarea(editor, "Your contractor access ends in 7 days", "Your access ends next week");
  await d.caption("…and add a last step: disable the user a day after they leave the group");
  await d.appendToTextarea(editor, "  - uses: disable-user\n    after: 1d");
  await pause(800);
  await d.caption("Apply to canvas: the YAML is parsed back into blocks");
  await d.click(t("wfb-yaml-apply"), 1800);
  await d.moveTo(node("step", "Disable user"));
  await pause(1200);

  await d.caption("Save again");
  await d.click(t("save"), 0);
  await page.getByText("Workflow updated successfully").waitFor();
  await pause(2000);

  // ---------- persisted ----------
  await d.caption("Back to the list, reload the page, and open the workflow");
  await d.click(page.getByRole("link", { name: "Workflows" }).first(), 1200);
  await page.reload();
  await page.getByRole("link", { name: NAME }).waitFor();
  await pause(1200);
  await d.click(page.getByRole("link", { name: NAME }), 2000);
  await d.caption("Every change was persisted: the new step, the 14 days and the new subject", 3500);

  const stored = await workflowByName(NAME);
  const json = (await (await api(`/workflows/${stored!.id}?includeId=false`)).json()) as object;
  await d.showCard(
    `GET /admin/realms/${REALM}/workflows/${stored!.id.slice(0, 8)}… (Keycloak's stored definition)`,
    YAML.stringify(json, { lineWidth: 0 }),
  );
  await d.caption("Keycloak's own REST endpoint returns the same definition", 5000);
  await d.hideCard();

  // ---------- dark mode ----------
  await d.caption("With the browser in dark mode, the canvas follows the console's dark theme");
  await page.emulateMedia({ colorScheme: "dark" });
  await pause(1500);
  await page.reload();
  await page.getByTestId("workflow-builder").waitFor();
  await pause(1500);
  await d.click(node("step", "Notify user"), 1500);
  await d.moveTo(page.locator(".wfb-yl", { hasText: "subject:" }));
  await pause(2500);
  await d.caption("", 600);

  const video = page.video();
  await context.close();
  await browser.close();
  console.log(await video?.path());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
