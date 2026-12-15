/**
 * Exact-match user lookup for the admin console.
 *
 * Keycloak's default `search` param runs a prefix LIKE over username, email,
 * first and last name. The name columns are wrapped in lower(), so no index
 * applies and every search reads the whole user table. On realms with
 * millions of users that is unusable, so every user search in phasetwo-ui
 * goes through these helpers instead, which only build indexed requests:
 *
 *   username / email   -> username=… / email=… with exact=true (equality on an indexed column)
 *   username or email  -> both of the above, one request each, results merged
 *   user ID            -> search=id:… (primary-key lookup)
 *   custom attribute   -> q=key:value with exact=true (equality, narrowed by attribute name)
 *
 * The `username:` / `email:` / `id:` search prefixes need Keycloak 26.7+.
 */

/**
 * Auto-detect's field for a value with an @. It can't be sent as email alone:
 * plenty of realms use the email as the username, and a user created without an
 * email (an admin-created account, or a registration that never finished) is
 * then only reachable by username. Keycloak can't OR two fields in one
 * request, so this field runs both exact lookups and merges the results.
 */
export const USERNAME_OR_EMAIL = "usernameOrEmail";

export type UserLookupField =
  | "username"
  | "email"
  | "id"
  | typeof USERNAME_OR_EMAIL;

export type UserLookupFilter = {
  /** "username", "email", "id", or a user attribute name. */
  field: string;
  value: string;
  /** Display name for attribute filters, from the user profile. */
  label?: string;
};

export type UserLookupParams = Record<string, string>;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CORE_FIELDS = ["username", "email"];

/** Fields that are not user attributes. */
const BUILT_IN_FIELDS = [...CORE_FIELDS, "id", USERNAME_OR_EMAIL];

export const isUuid = (value: string) => UUID_RE.test(value.trim());

export const isCoreField = (field: string) => CORE_FIELDS.includes(field);

export const isBuiltInField = (field: string) =>
  BUILT_IN_FIELDS.includes(field);

export const splitTerms = (value: string) =>
  value.trim().split(/\s+/).filter(Boolean);

/** Guesses which field a pasted value belongs to. */
export function detectLookupField(value: string): UserLookupField {
  const v = value.trim();
  if (isUuid(v)) return "id";
  if (v.includes("@")) return USERNAME_OR_EMAIL;
  return "username";
}

/**
 * Quotes a `q` key or value when it contains characters that
 * SearchQueryUtils.getFields would otherwise split on.
 */
export function quoteQueryPart(part: string) {
  if (!/[\s"\\:]/.test(part)) return part;
  return `"${part.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/**
 * Adds a filter to the active set. A field can only hold one value, so a new
 * value replaces the old one. An ID lookup can't be combined with anything
 * else, because the server ignores `q` and the other params when `search` is
 * set, so it replaces every other filter (and is replaced by any of them).
 */
export function addLookupFilter(
  filters: UserLookupFilter[],
  next: UserLookupFilter,
  multi = true,
): UserLookupFilter[] {
  const value = next.value.trim();
  if (!next.field || !value) return filters;
  const filter = { ...next, value };
  if (!multi || filter.field === "id") return [filter];
  return filters
    .filter((f) => f.field !== filter.field && f.field !== "id")
    .concat(filter);
}

/**
 * Builds the requests for GET /admin/realms/{realm}/users. Usually one; a
 * username-or-email filter makes two, which findInAllLookups merges.
 * Returns undefined when there is nothing to look up, so callers can skip the
 * request instead of listing the realm.
 */
export function buildUserLookupRequests(
  filters: UserLookupFilter[],
): UserLookupParams[] | undefined {
  const active = filters.filter((f) => f.field && f.value.trim());
  if (!active.length) return undefined;

  const id = active.find((f) => f.field === "id");
  if (id) return [{ search: `id:${splitTerms(id.value).join(" ")}` }];

  const params: UserLookupParams = { exact: "true" };
  const attributes: string[] = [];
  let usernameOrEmail: string | undefined;
  for (const f of active) {
    const value = f.value.trim();
    if (f.field === USERNAME_OR_EMAIL) usernameOrEmail = value;
    else if (isCoreField(f.field)) params[f.field] = value;
    else attributes.push(`${quoteQueryPart(f.field)}:${quoteQueryPart(value)}`);
  }
  if (attributes.length) params.q = attributes.join(" ");
  if (usernameOrEmail === undefined) return [params];

  // An explicit username or email filter already pins that field; only the
  // other one is left to try.
  return CORE_FIELDS.filter((field) => !(field in params)).map((field) => ({
    ...params,
    [field]: usernameOrEmail,
  }));
}

/**
 * Runs each lookup request and merges the users, dropping duplicates (a user
 * whose username is also their email matches both). With more than one
 * request, each is read from the start and the page is cut from the merged
 * list, so `first` stays correct. Exact lookups return a handful of users, so
 * the extra rows cost nothing.
 */
export async function findInAllLookups<T extends { id?: string }>(
  requests: UserLookupParams[],
  query: (params: Record<string, string | number>) => Promise<T[]>,
  first = 0,
  max = 100,
): Promise<T[]> {
  if (requests.length === 1) return query({ ...requests[0], first, max });
  const results = await Promise.all(
    requests.map((params) => query({ ...params, first: 0, max: first + max })),
  );
  const seen = new Set<string>();
  const merged = results.flat().filter((user) => {
    if (!user.id || seen.has(user.id)) return false;
    seen.add(user.id);
    return true;
  });
  return merged.slice(first, first + max);
}

/**
 * Builds the `search` params for a typeahead picker, one per kind of term.
 * Each space-separated term becomes one indexed get-by-username/email/id on
 * the server, so a pasted list of usernames works. Returns an empty array for
 * empty input.
 */
export function buildUserPickerSearches(text: string): string[] {
  const byKind = new Map<UserLookupField, string[]>();
  for (const term of splitTerms(text)) {
    const kind = detectLookupField(term);
    const kinds: UserLookupField[] =
      kind === USERNAME_OR_EMAIL ? ["username", "email"] : [kind];
    for (const k of kinds) byKind.set(k, [...(byKind.get(k) ?? []), term]);
  }
  return [...byKind].map(([kind, terms]) => `${kind}:${terms.join(" ")}`);
}
