/*
 * Theme lab: a floating panel for flipping between the admin console style
 * variants while evaluating them. Mounted from main-kc.tsx for the admin theme
 * only, outside the admin-ui React tree (in a shadow root, so neither
 * PatternFly nor the variants restyle it).
 *
 * Alt+Shift+T hides/shows the panel. `?p2-style=vault&p2-mode=dark` in the URL
 * (before the #) preselects settings, e.g. for sharing a permutation.
 */

import "@fontsource-variable/inter";
import "@fontsource-variable/geist";
import "@fontsource-variable/figtree";
import "@fontsource-variable/manrope";
import "@fontsource-variable/ibm-plex-sans";
import "@fontsource-variable/jetbrains-mono";

import {
  DEFAULTS,
  SETTINGS,
  applySettings,
  loadSettings,
  saveSettings,
  type Settings,
} from "./settings";

const PANEL_CSS = `
:host { all: initial; }
.lab {
  position: fixed; right: 16px; bottom: 16px; z-index: 2147483000;
  display: flex; flex-direction: column; align-items: flex-end;
  font: 13px/1.4 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  color: #e8e8ec; color-scheme: dark;
}
.fab {
  display: flex; align-items: center; gap: 8px;
  padding: 8px 12px; border-radius: 999px; cursor: pointer;
  background: #16161a; color: #e8e8ec; border: 1px solid #34343c;
  box-shadow: 0 8px 24px rgb(0 0 0 / .35); font: inherit; font-weight: 600;
}
.fab:hover { background: #202026; }
.dot { width: 10px; height: 10px; border-radius: 50%;
  background: conic-gradient(#f6821f 0 25%, #635bff 0 50%, #6363f1 0 75%, #3b82f6 0); }
.panel {
  width: 300px; margin-bottom: 10px; padding: 14px;
  background: #16161a; border: 1px solid #34343c; border-radius: 12px;
  box-shadow: 0 16px 48px rgb(0 0 0 / .45);
}
.panel[hidden] { display: none; }
.head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 10px; }
.title { font-weight: 700; font-size: 14px; }
.sub { color: #9a9aa6; font-size: 11px; }
.row { display: grid; grid-template-columns: 78px 1fr; align-items: center; gap: 8px; margin: 7px 0; }
label { color: #b4b4be; font-size: 12px; }
select {
  width: 100%; padding: 5px 8px; border-radius: 7px; font: inherit;
  background: #0e0e11; color: #e8e8ec; border: 1px solid #34343c;
}
select:focus { outline: 2px solid #6363f1; outline-offset: 1px; }
.seg { display: flex; border: 1px solid #34343c; border-radius: 7px; overflow: hidden; }
.seg button {
  flex: 1; padding: 5px 0; font: inherit; cursor: pointer;
  background: #0e0e11; color: #b4b4be; border: 0; border-right: 1px solid #34343c;
}
.seg button:last-child { border-right: 0; }
.seg button[aria-pressed="true"] { background: #2a2a33; color: #fff; font-weight: 600; }
.foot { display: flex; gap: 8px; margin-top: 12px; }
.foot button {
  flex: 1; padding: 6px; border-radius: 7px; cursor: pointer; font: inherit;
  background: #0e0e11; color: #e8e8ec; border: 1px solid #34343c;
}
.foot button:hover { background: #202026; }
.kbd { color: #7a7a86; font-size: 11px; margin-top: 8px; text-align: center; }
`;

function mount() {
  let settings = loadSettings();
  applySettings(settings);

  const host = document.createElement("div");
  host.id = "p2-theme-lab";
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>${PANEL_CSS}</style>`;

  const lab = document.createElement("div");
  lab.className = "lab";

  const panel = document.createElement("div");
  panel.className = "panel";
  panel.hidden = localStorage.getItem("p2-admin-theme-lab-open") !== "true";
  panel.innerHTML = `
    <div class="head">
      <span class="title">Theme lab</span>
      <span class="sub">phasetwo-ui admin</span>
    </div>`;

  const update = (next: Settings) => {
    settings = next;
    applySettings(settings);
    saveSettings(settings);
    render();
  };

  const controls = document.createElement("div");
  panel.appendChild(controls);

  const render = () => {
    controls.replaceChildren();
    for (const setting of SETTINGS) {
      const row = document.createElement("div");
      row.className = "row";
      const label = document.createElement("label");
      label.textContent = setting.label;
      if (setting.hint) label.title = setting.hint;
      row.appendChild(label);

      if (setting.key === "mode") {
        const seg = document.createElement("div");
        seg.className = "seg";
        for (const option of setting.options) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = option.label;
          button.setAttribute(
            "aria-pressed",
            String(settings.mode === option.value),
          );
          button.onclick = () => update({ ...settings, mode: option.value });
          seg.appendChild(button);
        }
        row.appendChild(seg);
      } else {
        const select = document.createElement("select");
        select.setAttribute("aria-label", setting.label);
        for (const option of setting.options) {
          const el = document.createElement("option");
          el.value = option.value;
          el.textContent = option.label;
          el.selected = settings[setting.key] === option.value;
          select.appendChild(el);
        }
        select.onchange = () =>
          update({ ...settings, [setting.key]: select.value });
        row.appendChild(select);
      }
      controls.appendChild(row);
    }
  };
  render();

  const foot = document.createElement("div");
  foot.className = "foot";
  const reset = document.createElement("button");
  reset.type = "button";
  reset.textContent = "Reset knobs";
  reset.onclick = () =>
    update({ ...DEFAULTS, style: settings.style, mode: settings.mode });
  const copy = document.createElement("button");
  copy.type = "button";
  copy.textContent = "Copy link";
  copy.onclick = async () => {
    const url = new URL(location.href);
    for (const [key, value] of Object.entries(settings)) {
      url.searchParams.set(`p2-${key}`, value);
    }
    try {
      await navigator.clipboard.writeText(url.toString());
      copy.textContent = "Copied";
    } catch {
      window.prompt("Link to this permutation:", url.toString());
    }
    setTimeout(() => (copy.textContent = "Copy link"), 1500);
  };
  foot.append(reset, copy);
  panel.appendChild(foot);

  const hint = document.createElement("div");
  hint.className = "kbd";
  hint.textContent = "Alt+Shift+T hides this button";
  panel.appendChild(hint);

  const fab = document.createElement("button");
  fab.type = "button";
  fab.className = "fab";
  fab.innerHTML = `<span class="dot"></span><span>Theme lab</span>`;
  fab.onclick = () => {
    panel.hidden = !panel.hidden;
    localStorage.setItem("p2-admin-theme-lab-open", String(!panel.hidden));
  };

  lab.append(panel, fab);
  shadow.appendChild(lab);
  document.body.appendChild(host);

  window.addEventListener("keydown", (event) => {
    if (event.altKey && event.shiftKey && event.code === "KeyT") {
      host.hidden = !host.hidden;
    }
  });
}

if (document.body) {
  mount();
} else {
  document.addEventListener("DOMContentLoaded", mount, { once: true });
}
