/*
 * Admin console style settings.
 *
 * Every option is applied as a data attribute on <html>, and the stylesheets in
 * ../theme-variants.css key off those attributes. Nothing here touches the
 * admin-ui React tree, so no page has to be ejected to change the look.
 *
 * The console ships in the Edge style (DEFAULTS). The Theme lab panel, which
 * switches between the styles and knobs for evaluation, is off unless it is
 * turned on in the browser with `?p2-theme-lab=1` (see themeLabEnabled).
 */

export type Option = { value: string; label: string };

export type Setting = {
  key: SettingKey;
  label: string;
  options: Option[];
  hint?: string;
};

export type SettingKey =
  | "style"
  | "mode"
  | "accent"
  | "sidebar"
  | "font"
  | "density"
  | "radius"
  | "width";

export type Settings = Record<SettingKey, string>;

export const SETTINGS: Setting[] = [
  {
    key: "style",
    label: "Style",
    options: [
      { value: "classic", label: "Classic (current)" },
      { value: "edge", label: "Edge (Cloudflare-like)" },
      { value: "ledger", label: "Ledger (Stripe-like)" },
      { value: "vault", label: "Vault (WorkOS-like)" },
    ],
  },
  {
    key: "mode",
    label: "Mode",
    options: [
      { value: "system", label: "System" },
      { value: "light", label: "Light" },
      { value: "dark", label: "Dark" },
    ],
  },
  {
    key: "accent",
    label: "Accent",
    hint: "Primary buttons, links, focus rings",
    options: [
      { value: "default", label: "Style default" },
      { value: "blue", label: "Blue" },
      { value: "indigo", label: "Indigo" },
      { value: "violet", label: "Violet" },
      { value: "orange", label: "Orange" },
      { value: "emerald", label: "Emerald" },
      { value: "mono", label: "Monochrome" },
    ],
  },
  {
    key: "sidebar",
    label: "Sidebar",
    options: [
      { value: "default", label: "Style default" },
      { value: "flush", label: "Flush (same as page)" },
      { value: "tinted", label: "Tinted (subtle panel)" },
      { value: "contrast", label: "Contrast (always dark)" },
    ],
  },
  {
    key: "font",
    label: "Font",
    options: [
      { value: "default", label: "Style default" },
      { value: "inter", label: "Inter" },
      { value: "geist", label: "Geist" },
      { value: "figtree", label: "Figtree" },
      { value: "manrope", label: "Manrope" },
      { value: "plex", label: "IBM Plex Sans" },
      { value: "system", label: "System UI" },
    ],
  },
  {
    key: "density",
    label: "Density",
    options: [
      { value: "default", label: "Style default" },
      { value: "comfortable", label: "Comfortable" },
      { value: "compact", label: "Compact" },
    ],
  },
  {
    key: "radius",
    label: "Corners",
    options: [
      { value: "default", label: "Style default" },
      { value: "sharp", label: "Sharp (2px)" },
      { value: "soft", label: "Soft (6px)" },
      { value: "round", label: "Round (10px)" },
    ],
  },
  {
    key: "width",
    label: "Width",
    hint: "Content column width",
    options: [
      { value: "default", label: "Style default" },
      { value: "full", label: "Full width" },
      { value: "contained", label: "Contained (1080px)" },
    ],
  },
];

export const DEFAULTS: Settings = {
  style: "edge",
  mode: "system",
  accent: "default",
  sidebar: "default",
  font: "default",
  density: "default",
  radius: "default",
  width: "default",
};

const STORAGE_KEY = "p2-admin-theme-lab";
const LAB_FLAG_KEY = "p2-admin-theme-lab-enabled";

/**
 * Whether the Theme lab is on in this browser. `?p2-theme-lab=1` (before the
 * `#`) turns it on and remembers that; `?p2-theme-lab=0` turns it off again.
 * docker/theme-lab.sh prints a console link with the flag set.
 */
export function themeLabEnabled(): boolean {
  const param = new URLSearchParams(location.search).get("p2-theme-lab");
  try {
    if (param === "1") localStorage.setItem(LAB_FLAG_KEY, "1");
    if (param === "0") localStorage.removeItem(LAB_FLAG_KEY);
    return localStorage.getItem(LAB_FLAG_KEY) === "1";
  } catch {
    return param === "1";
  }
}
const DARK_CLASS = "pf-v5-theme-dark";

function isValid(key: SettingKey, value: unknown): value is string {
  const setting = SETTINGS.find((s) => s.key === key);
  return (
    typeof value === "string" &&
    !!setting?.options.some((o) => o.value === value)
  );
}

/**
 * The settings to apply. Without the Theme lab that is always DEFAULTS, so a
 * choice saved while evaluating styles never sticks to a normal session. With
 * the lab on: stored settings, overridden by `?p2-style=edge&p2-mode=dark…`.
 */
export function loadSettings(): Settings {
  const settings = { ...DEFAULTS };
  if (!themeLabEnabled()) return settings;
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    for (const { key } of SETTINGS) {
      if (isValid(key, stored[key])) settings[key] = stored[key];
    }
  } catch {
    // ignore unreadable storage
  }
  const params = new URLSearchParams(location.search);
  for (const { key } of SETTINGS) {
    const value = params.get(`p2-${key}`);
    if (isValid(key, value)) settings[key] = value;
  }
  return settings;
}

export function saveSettings(settings: Settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

let modeObserver: MutationObserver | undefined;

function setDark(dark: boolean) {
  const root = document.documentElement;
  if (root.classList.contains(DARK_CLASS) !== dark) {
    root.classList.toggle(DARK_CLASS, dark);
  }
  root.style.colorScheme = dark ? "dark" : "light";
}

/**
 * Applies the settings to <html>. "system" leaves the dark class to the
 * admin-ui's own colorScheme.ts; "light"/"dark" pin it, and re-pin it if
 * colorScheme.ts flips it on a prefers-color-scheme change.
 */
export function applySettings(settings: Settings) {
  const root = document.documentElement;
  for (const { key } of SETTINGS) {
    if (key === "mode") continue;
    root.setAttribute(`data-p2-${key}`, settings[key]);
  }
  root.setAttribute("data-p2-mode", settings.mode);

  modeObserver?.disconnect();
  modeObserver = undefined;

  if (settings.mode === "system") {
    // Same rule as colorScheme.ts: the realm's "Dark mode" switch wins.
    const realmAllowsDark =
      (window.kcContext as { darkMode?: boolean } | undefined)?.darkMode !==
      false;
    setDark(
      realmAllowsDark &&
        window.matchMedia("(prefers-color-scheme: dark)").matches,
    );
    root.style.removeProperty("color-scheme");
    return;
  }

  const dark = settings.mode === "dark";
  setDark(dark);
  modeObserver = new MutationObserver(() => setDark(dark));
  modeObserver.observe(root, { attributes: true, attributeFilter: ["class"] });
}
