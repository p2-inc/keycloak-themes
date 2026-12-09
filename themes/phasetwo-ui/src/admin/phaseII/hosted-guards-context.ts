/**
 * Reads the hosted-guards flag from the theme properties Keycloak renders
 * into the page (`kcContext.properties`). Anything unexpected, including a
 * missing context, reads as off.
 */

import { getKcContext } from "../KcContext";
import {
  isGuardedConsoleUserWith,
  isHostedAdminGuardsOn,
} from "./hosted-guards";

const properties = () => {
  try {
    return getKcContext().kcContext.properties as Record<string, string>;
  } catch {
    return undefined;
  }
};

export const hostedAdminGuardsEnabled = (): boolean =>
  isHostedAdminGuardsOn(properties());

/** The Phase Two console user, when the hosted guards are on. */
export const isGuardedConsoleUser = (
  user: { email?: string | null } | undefined | null,
): boolean => isGuardedConsoleUserWith(properties(), user);
