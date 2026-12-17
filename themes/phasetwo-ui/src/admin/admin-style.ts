/*
 * Admin console style. Called from main-kc.tsx for the admin theme, before the
 * console renders, so the first paint is already in the shipped style (Edge).
 *
 * Fonts load separately (admin-fonts.ts) so they stay out of the login and
 * account bundles. The Theme lab panel loads only when it has been turned on
 * in this browser with `?p2-theme-lab=1`; it brings the other styles' fonts.
 */

import {
  applySettings,
  loadSettings,
  themeLabEnabled,
} from "./theme-lab/settings";
import { syncSpinners } from "./spinner-sync";

export function applyAdminStyle() {
  applySettings(loadSettings());
  syncSpinners();
  void import("./admin-fonts");
  if (themeLabEnabled()) {
    void import("./theme-lab");
  }
}
