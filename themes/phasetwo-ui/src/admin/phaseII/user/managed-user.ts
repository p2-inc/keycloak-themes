/**
 * The Phase Two console user.
 *
 * Every hosted realm has a synthetic user that the Phase Two dashboard signs
 * in as when it opens this admin console. Editing it (disabling it, removing
 * roles, adding required actions, changing the email) breaks the dashboard's
 * console link, so the admin console shows it as managed and read-only.
 *
 * It is identified by its email: the username may not be stable.
 */

import { createContext, useContext } from "react";

export const PHASE_TWO_CONSOLE_USER_EMAIL = "admin@do.not.edit";

export const isPhaseTwoManagedUser = (
  user: { email?: string | null } | undefined | null,
): boolean =>
  typeof user?.email === "string" &&
  user.email.trim().toLowerCase() === PHASE_TWO_CONSOLE_USER_EMAIL;

type UserAccess = Record<string, boolean> | undefined;

/**
 * Access flags for a managed user: viewing stays allowed, every write is
 * turned off so the upstream tabs render their read-only state.
 */
export const readOnlyUserAccess = (access: UserAccess): UserAccess => ({
  ...access,
  manage: false,
  manageGroupMembership: false,
  mapRoles: false,
});

/**
 * When true, every `FormAccess` below the provider renders disabled.
 */
export const ManagedReadOnlyContext = createContext(false);

export const useManagedReadOnly = () => useContext(ManagedReadOnlyContext);
