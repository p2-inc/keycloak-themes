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

type ProfileMetadata<A> = { attributes?: A[] } | undefined;

/**
 * User profile metadata with every attribute marked read-only. This is what
 * the server sends when the admin can't edit the user, so the upstream
 * `UserProfileFields` render each field disabled (`isDisabled`).
 */
export const readOnlyUserProfileMetadata = <
  A extends { readOnly?: boolean },
  M extends ProfileMetadata<A>,
>(
  metadata: M,
): M =>
  metadata?.attributes
    ? {
        ...metadata,
        attributes: metadata.attributes.map((attribute) => ({
          ...attribute,
          readOnly: true,
        })),
      }
    : metadata;

/** Realm roles the managed user's tabs act as if the admin lacks. */
export const MANAGED_USER_WITHHELD_ROLES = ["manage-users"] as const;

type Access<T> = {
  hasAccess: (...types: T[]) => boolean;
  hasSomeAccess: (...types: T[]) => boolean;
};

/**
 * Wraps the admin's access checks so `manage-users` reads as missing. Upstream
 * tabs then render their own read-only state (no unlink, no available
 * identity providers, no group browsing), the same as for an admin with
 * view-users only.
 */
export const withholdManageUsers = <T>(access: Access<T>): Access<T> => {
  const withheld = (type: unknown) =>
    (MANAGED_USER_WITHHELD_ROLES as readonly unknown[]).includes(type);
  return {
    ...access,
    hasAccess: (...types: T[]) =>
      !types.some(withheld) && access.hasAccess(...types),
    hasSomeAccess: (...types: T[]) => {
      const rest = types.filter((type) => !withheld(type));
      return rest.length > 0 && access.hasSomeAccess(...rest);
    },
  };
};

/**
 * When true, every `FormAccess` below the provider renders disabled.
 */
export const ManagedReadOnlyContext = createContext(false);

export const useManagedReadOnly = () => useContext(ManagedReadOnlyContext);
