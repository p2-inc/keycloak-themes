/**
 * Frontend URL checks for the realm General tab.
 *
 * A realm's Frontend URL must point at a hostname that routes to this
 * Keycloak. We can't know every valid custom domain in the browser, so the
 * only thing checked here is whether the value's host matches the host the
 * admin console is served from. A different host is a warning, not an error.
 */

/** Host (hostname plus non-default port) this console is served from. */
export const currentHost = () => window.location.host;

export type FrontendUrlCheck =
  | { status: "empty" }
  | { status: "invalid" }
  | { status: "same"; host: string }
  | { status: "different"; host: string };

/**
 * Compare a Frontend URL value with the host the console is served from.
 * `currentHost` is `window.location.host` (hostname plus a non-default port).
 */
export const checkFrontendUrl = (
  value: unknown,
  currentHost: string,
): FrontendUrlCheck => {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (trimmed === "") return { status: "empty" };

  let host: string;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return { status: "invalid" };
    }
    host = url.host.toLowerCase();
  } catch {
    return { status: "invalid" };
  }
  if (host === "") return { status: "invalid" };

  return host === currentHost.toLowerCase()
    ? { status: "same", host }
    : { status: "different", host };
};

/**
 * Saving needs an explicit confirmation when the Frontend URL changed and the
 * new value doesn't match the console's host (or isn't a usable URL).
 */
export const frontendUrlNeedsConfirmation = (
  newValue: unknown,
  savedValue: unknown,
  currentHost: string,
): boolean => {
  const normalize = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  if (normalize(newValue) === normalize(savedValue)) return false;
  const { status } = checkFrontendUrl(newValue, currentHost);
  return status === "different" || status === "invalid";
};
