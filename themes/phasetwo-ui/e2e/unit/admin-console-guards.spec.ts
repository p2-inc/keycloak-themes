/**
 * Unit tests for the Frontend URL check and the Phase Two console user match.
 * Pure functions — no browser and no Keycloak needed.
 *
 * Run with: pnpm test:e2e --project unit
 */

import { test, expect } from "@playwright/test";
import {
  isGuardedConsoleUserWith,
  isHostedAdminGuardsOn,
} from "../../src/admin/phaseII/hosted-guards";
import {
  checkFrontendUrl,
  frontendUrlNeedsConfirmation,
} from "../../src/admin/phaseII/realm-settings/frontend-url";
import {
  isPhaseTwoManagedUser,
  readOnlyUserAccess,
  readOnlyUserProfileMetadata,
  withholdManageUsers,
} from "../../src/admin/phaseII/user/managed-user";

const HOST = "auth.example.com";

test.describe("checkFrontendUrl", () => {
  test("treats an empty value as the default hostname", () => {
    expect(checkFrontendUrl("", HOST)).toEqual({ status: "empty" });
    expect(checkFrontendUrl("   ", HOST)).toEqual({ status: "empty" });
    expect(checkFrontendUrl(undefined, HOST)).toEqual({ status: "empty" });
  });

  test("matches the console host, ignoring case, path and default port", () => {
    expect(checkFrontendUrl("https://Auth.Example.com/auth", HOST)).toEqual({
      status: "same",
      host: HOST,
    });
    expect(checkFrontendUrl("https://auth.example.com:443", HOST).status).toBe(
      "same",
    );
  });

  test("flags a different host or port", () => {
    expect(checkFrontendUrl("https://login.example.org", HOST)).toEqual({
      status: "different",
      host: "login.example.org",
    });
    expect(checkFrontendUrl("https://auth.example.com:8443", HOST).status).toBe(
      "different",
    );
  });

  test("flags values that are not http(s) URLs", () => {
    expect(checkFrontendUrl("auth.example.com", HOST).status).toBe("invalid");
    expect(checkFrontendUrl("ftp://auth.example.com", HOST).status).toBe(
      "invalid",
    );
  });
});

test.describe("frontendUrlNeedsConfirmation", () => {
  test("does not ask when the value is unchanged", () => {
    expect(
      frontendUrlNeedsConfirmation(
        "https://login.example.org",
        "https://login.example.org",
        HOST,
      ),
    ).toBe(false);
  });

  test("does not ask when cleared or set to the console host", () => {
    expect(
      frontendUrlNeedsConfirmation("", "https://login.example.org", HOST),
    ).toBe(false);
    expect(
      frontendUrlNeedsConfirmation("https://auth.example.com", undefined, HOST),
    ).toBe(false);
  });

  test("asks when changed to another host or an invalid value", () => {
    expect(
      frontendUrlNeedsConfirmation("https://login.example.org", "", HOST),
    ).toBe(true);
    expect(frontendUrlNeedsConfirmation("not a url", "", HOST)).toBe(true);
  });
});

test.describe("isPhaseTwoManagedUser", () => {
  test("matches the console user by email, whatever the username", () => {
    expect(isPhaseTwoManagedUser({ email: "admin@do.not.edit" })).toBe(true);
    expect(isPhaseTwoManagedUser({ email: " Admin@Do.Not.Edit " })).toBe(true);
  });

  test("matches by email whatever the username", () => {
    expect(
      isPhaseTwoManagedUser({
        username: "admin-k3x9q2",
        email: "admin@do.not.edit",
      } as { email: string }),
    ).toBe(true);
    expect(
      isPhaseTwoManagedUser({
        username: "admin-k3x9q2",
        email: "someone@example.com",
      } as { email: string }),
    ).toBe(false);
  });

  test("does not match other users", () => {
    expect(isPhaseTwoManagedUser({ email: "admin@example.com" })).toBe(false);
    expect(isPhaseTwoManagedUser({})).toBe(false);
    expect(isPhaseTwoManagedUser(undefined)).toBe(false);
  });

  test("read-only access keeps view and drops every write", () => {
    expect(
      readOnlyUserAccess({
        view: true,
        manage: true,
        manageGroupMembership: true,
        mapRoles: true,
        impersonate: true,
      }),
    ).toEqual({
      view: true,
      manage: false,
      manageGroupMembership: false,
      mapRoles: false,
      impersonate: true,
    });
  });

  test("read-only profile metadata marks every attribute read-only", () => {
    const metadata = {
      groups: [],
      attributes: [
        { name: "email", readOnly: false },
        { name: "username", readOnly: true },
        { name: "firstName" },
      ],
    };
    expect(readOnlyUserProfileMetadata(metadata)).toEqual({
      groups: [],
      attributes: [
        { name: "email", readOnly: true },
        { name: "username", readOnly: true },
        { name: "firstName", readOnly: true },
      ],
    });
    expect(metadata.attributes[0].readOnly).toBe(false);
    expect(readOnlyUserProfileMetadata(undefined)).toBeUndefined();
  });

  test("withholding manage-users keeps every other role", () => {
    const roles = ["manage-users", "view-users", "query-groups"];
    const access = withholdManageUsers({
      hasAccess: (...types: string[]) => types.every((t) => roles.includes(t)),
      hasSomeAccess: (...types: string[]) =>
        types.some((t) => roles.includes(t)),
    });
    expect(access.hasAccess("view-users")).toBe(true);
    expect(access.hasAccess("manage-users")).toBe(false);
    expect(access.hasAccess("view-users", "manage-users")).toBe(false);
    expect(access.hasSomeAccess("manage-users")).toBe(false);
    expect(access.hasSomeAccess("manage-users", "view-users")).toBe(true);
    expect(access.hasSomeAccess("manage-users", "manage-realm")).toBe(false);
  });
});

test.describe("hosted admin guards flag", () => {
  const consoleUser = { email: "admin@do.not.edit" };

  test("is off unless the property is true", () => {
    expect(isHostedAdminGuardsOn(undefined)).toBe(false);
    expect(isHostedAdminGuardsOn({})).toBe(false);
    expect(
      isHostedAdminGuardsOn({ PHASETWO_HOSTED_ADMIN_GUARDS: "false" }),
    ).toBe(false);
    expect(isHostedAdminGuardsOn({ PHASETWO_HOSTED_ADMIN_GUARDS: "" })).toBe(
      false,
    );
    expect(isHostedAdminGuardsOn({ PHASETWO_HOSTED_ADMIN_GUARDS: "yes" })).toBe(
      false,
    );
    expect(
      isHostedAdminGuardsOn({ PHASETWO_HOSTED_ADMIN_GUARDS: "true" }),
    ).toBe(true);
    expect(
      isHostedAdminGuardsOn({ PHASETWO_HOSTED_ADMIN_GUARDS: " TRUE " }),
    ).toBe(true);
  });

  test("guards the console user only when on", () => {
    expect(isGuardedConsoleUserWith(undefined, consoleUser)).toBe(false);
    expect(
      isGuardedConsoleUserWith(
        { PHASETWO_HOSTED_ADMIN_GUARDS: "false" },
        consoleUser,
      ),
    ).toBe(false);
    expect(
      isGuardedConsoleUserWith(
        { PHASETWO_HOSTED_ADMIN_GUARDS: "true" },
        consoleUser,
      ),
    ).toBe(true);
    expect(
      isGuardedConsoleUserWith(
        { PHASETWO_HOSTED_ADMIN_GUARDS: "true" },
        { email: "someone@example.com" },
      ),
    ).toBe(false);
  });
});
