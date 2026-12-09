/**
 * Hosted-only admin console guards.
 *
 * The Phase Two console user lock and the Frontend URL warning only make
 * sense on Phase Two's hosted clusters, so they sit behind a theme property
 * that is off by default. Self-hosted users of the image see the stock
 * admin console. Hosted clusters set the `PHASETWO_HOSTED_ADMIN_GUARDS`
 * environment variable to `true` (see `environmentVariables` in
 * vite.config.ts).
 */

import { isPhaseTwoManagedUser } from "./user/managed-user";

export const HOSTED_ADMIN_GUARDS_ENV = "PHASETWO_HOSTED_ADMIN_GUARDS";

type Properties = Partial<Record<string, string | undefined>> | undefined;

/** True only when the property is set to "true" (any case). */
export const isHostedAdminGuardsOn = (properties: Properties): boolean =>
  properties?.[HOSTED_ADMIN_GUARDS_ENV]?.trim().toLowerCase() === "true";

/** The console user is guarded only when the flag is on. */
export const isGuardedConsoleUserWith = (
  properties: Properties,
  user: { email?: string | null } | undefined | null,
): boolean => isHostedAdminGuardsOn(properties) && isPhaseTwoManagedUser(user);
