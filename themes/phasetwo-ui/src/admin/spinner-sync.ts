/*
 * Keep every PatternFly spinner on one animation clock.
 *
 * Startup swaps the loader three times (KeycloakContext's spinner, then the
 * admin client's, then the route fallback). Each is a new element, so its CSS
 * animation would start again from zero and the loader looked like it kept
 * restarting. Pinning every spinner animation's start time to 0 on the
 * document timeline puts them all in the same phase: a new spinner carries on
 * from where the one it replaces was. index.css keeps them in the same place.
 */

const SPINNER = ".pf-v5-c-spinner";
const ANIMATIONS = new Set([
  "pf-v5-c-spinner-animation-rotate",
  "pf-v5-c-spinner-animation-dash",
]);

function alignSpinners() {
  // getAnimations() flushes style, so spinners added in this batch are included.
  for (const animation of document.getAnimations()) {
    if (
      animation instanceof CSSAnimation &&
      ANIMATIONS.has(animation.animationName) &&
      animation.startTime !== 0
    ) {
      animation.startTime = 0;
    }
  }
}

function addsSpinner(mutations: MutationRecord[]) {
  return mutations.some((mutation) =>
    Array.from(mutation.addedNodes).some(
      (node) =>
        node instanceof Element &&
        (node.matches(SPINNER) || node.querySelector(SPINNER) !== null),
    ),
  );
}

export function syncSpinners() {
  if (typeof document.getAnimations !== "function") return;
  new MutationObserver((mutations) => {
    if (addsSpinner(mutations)) alignSpinners();
  }).observe(document.documentElement, { childList: true, subtree: true });
}
