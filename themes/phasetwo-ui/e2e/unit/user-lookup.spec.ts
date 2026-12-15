/**
 * Unit tests for the exact-match user lookup request builder.
 * Pure functions — no browser and no Keycloak needed.
 *
 * Run with: pnpm test:e2e --project unit
 */

import { test, expect } from "@playwright/test";
import {
  addLookupFilter,
  buildUserLookupRequests,
  buildUserPickerSearches,
  detectLookupField,
  findInAllLookups,
  quoteQueryPart,
  USERNAME_OR_EMAIL,
} from "../../src/admin/phaseII/user/user-lookup";

const ID = "8f3c2a1e-4bb2-4c1d-b6a1-535e5b85d792";

test.describe("detectLookupField", () => {
  test("treats a UUID as a user ID", () => {
    expect(detectLookupField(ID)).toBe("id");
    expect(detectLookupField(` ${ID.toUpperCase()} `)).toBe("id");
  });

  test("treats a value with @ as a username or email", () => {
    expect(detectLookupField("ada@example.test")).toBe(USERNAME_OR_EMAIL);
  });

  test("falls back to username", () => {
    expect(detectLookupField("ada")).toBe("username");
    expect(detectLookupField("8f3c2a1e")).toBe("username");
  });
});

test.describe("buildUserLookupRequests", () => {
  test("sends nothing when there are no filters", () => {
    expect(buildUserLookupRequests([])).toBeUndefined();
    expect(
      buildUserLookupRequests([{ field: "username", value: "  " }])
    ).toBeUndefined();
  });

  test("never sends the prefix-matching search param for username or email", () => {
    const requests = buildUserLookupRequests([
      { field: "username", value: "ada" },
      { field: "email", value: "ada@example.test" },
    ]);
    expect(requests).toEqual([
      { exact: "true", username: "ada", email: "ada@example.test" },
    ]);
    expect(requests?.[0]).not.toHaveProperty("search");
  });

  test("puts attributes in q with exact=true", () => {
    expect(
      buildUserLookupRequests([
        { field: "plan", value: "team" },
        { field: "region", value: "eu" },
      ])
    ).toEqual([{ exact: "true", q: "plan:team region:eu" }]);
  });

  test("combines username and attribute filters", () => {
    expect(
      buildUserLookupRequests([
        { field: "username", value: "ada" },
        { field: "plan", value: "team" },
      ])
    ).toEqual([{ exact: "true", username: "ada", q: "plan:team" }]);
  });

  test("quotes attribute keys and values the server would split on", () => {
    expect(
      buildUserLookupRequests([{ field: "legacyId", value: "LG 10401" }])
    ).toEqual([{ exact: "true", q: 'legacyId:"LG 10401"' }]);
  });

  test("uses the id: search prefix for user IDs", () => {
    expect(
      buildUserLookupRequests([{ field: "id", value: ` ${ID} ` }])
    ).toEqual([{ search: `id:${ID}` }]);
  });

  test("trims values", () => {
    expect(
      buildUserLookupRequests([{ field: "username", value: "  ada  " }])
    ).toEqual([{ exact: "true", username: "ada" }]);
  });

  test("a username-or-email filter makes one exact request per field", () => {
    expect(
      buildUserLookupRequests([
        { field: USERNAME_OR_EMAIL, value: " ada@example.test " },
        { field: "plan", value: "team" },
      ])
    ).toEqual([
      { exact: "true", q: "plan:team", username: "ada@example.test" },
      { exact: "true", q: "plan:team", email: "ada@example.test" },
    ]);
  });

  test("an explicit username filter leaves only the email request", () => {
    expect(
      buildUserLookupRequests([
        { field: "username", value: "ada" },
        { field: USERNAME_OR_EMAIL, value: "ada@example.test" },
      ])
    ).toEqual([{ exact: "true", username: "ada", email: "ada@example.test" }]);
  });
});

test.describe("findInAllLookups", () => {
  test("passes paging straight through for a single request", async () => {
    const calls: Record<string, string | number>[] = [];
    await findInAllLookups(
      [{ exact: "true", username: "ada" }],
      async (params) => {
        calls.push(params);
        return [];
      },
      20,
      10
    );
    expect(calls).toEqual([
      { exact: "true", username: "ada", first: 20, max: 10 },
    ]);
  });

  test("merges several requests, drops duplicates, and pages the result", async () => {
    const byField: Record<string, { id?: string }[]> = {
      username: [{ id: "a" }, { id: "b" }],
      email: [{ id: "b" }, { id: "c" }, {}],
    };
    const calls: Record<string, string | number>[] = [];
    const users = await findInAllLookups(
      [
        { exact: "true", username: "x@example.test" },
        { exact: "true", email: "x@example.test" },
      ],
      async (params) => {
        calls.push(params);
        return byField["username" in params ? "username" : "email"];
      },
      1,
      5
    );
    expect(users).toEqual([{ id: "b" }, { id: "c" }]);
    expect(calls.every((c) => c.first === 0 && c.max === 6)).toBe(true);
  });
});

test.describe("quoteQueryPart", () => {
  test("leaves plain values alone", () => {
    expect(quoteQueryPart("team")).toBe("team");
  });

  test("quotes and escapes", () => {
    expect(quoteQueryPart("a b")).toBe('"a b"');
    expect(quoteQueryPart("a:b")).toBe('"a:b"');
    expect(quoteQueryPart('say "hi"')).toBe('"say \\"hi\\""');
    expect(quoteQueryPart("back\\slash")).toBe('"back\\\\slash"');
  });
});

test.describe("addLookupFilter", () => {
  const username = { field: "username", value: "ada" };
  const plan = { field: "plan", value: "team" };

  test("adds filters for different fields", () => {
    expect(addLookupFilter([username], plan)).toEqual([username, plan]);
  });

  test("replaces the value of a field that is already filtered", () => {
    expect(
      addLookupFilter([username, plan], { field: "username", value: "bob" })
    ).toEqual([plan, { field: "username", value: "bob" }]);
  });

  test("an ID lookup replaces every other filter", () => {
    expect(addLookupFilter([username, plan], { field: "id", value: ID })).toEqual([
      { field: "id", value: ID },
    ]);
  });

  test("any other filter replaces an ID lookup", () => {
    expect(addLookupFilter([{ field: "id", value: ID }], plan)).toEqual([plan]);
  });

  test("keeps only the newest filter in single-filter mode", () => {
    expect(addLookupFilter([username], plan, false)).toEqual([plan]);
  });

  test("ignores empty values", () => {
    expect(addLookupFilter([username], { field: "plan", value: " " })).toEqual([
      username,
    ]);
  });
});

test.describe("buildUserPickerSearches", () => {
  test("returns nothing for empty input", () => {
    expect(buildUserPickerSearches("   ")).toEqual([]);
  });

  test("looks up several usernames in one request", () => {
    expect(buildUserPickerSearches("ada  bob")).toEqual(["username:ada bob"]);
  });

  test("groups mixed input by kind, trying a value with @ as username and email", () => {
    expect(buildUserPickerSearches(`ada ada@example.test ${ID} bob`)).toEqual([
      "username:ada ada@example.test bob",
      "email:ada@example.test",
      `id:${ID}`,
    ]);
  });
});
