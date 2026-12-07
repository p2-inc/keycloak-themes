import helpUrls from "../../help-urls";
import type { QuickFindItem } from "./types";

/**
 * The pre-built part of the index: every page in the nav and the settings
 * tabs people go looking for, with the words they search for them by. It is
 * plain data, so it is ready the moment the dialog opens.
 *
 * Paths are relative to the realm ("/clients" becomes "/<realm>/clients").
 * `page` names the nav path whose access rule gates the row, so a row shows
 * only if its nav item would.
 */
type StaticEntry = {
  id: string;
  label: string;
  path: string;
  /** Nav path whose route access applies. Defaults to `path`. */
  page?: string;
  context?: string;
  keywords?: string[];
  docsUrl?: string;
  /** Only in the master realm. */
  masterOnly?: boolean;
  /** Only when this condition (see StaticIndexOptions.flags) holds. */
  flag?: keyof StaticIndexFlags;
};

export type StaticIndexFlags = {
  organizations: boolean;
  workflows: boolean;
  permissions: boolean;
  phaseTwoOrgs: boolean;
};

const PAGES: StaticEntry[] = [
  {
    id: "page.realms",
    label: "Manage realms",
    path: "/realms",
    keywords: ["realm list", "create realm", "switch realm"],
    docsUrl: helpUrls.realmSettingsUrl,
    masterOnly: true,
  },
  {
    id: "page.organizations",
    label: "Organizations",
    path: "/organizations",
    keywords: ["orgs", "tenants", "b2b"],
    docsUrl: helpUrls.documentationUrl,
    flag: "organizations",
  },
  {
    id: "page.clients",
    label: "Clients",
    path: "/clients",
    keywords: ["applications", "apps", "oidc", "saml", "service accounts"],
    docsUrl: helpUrls.clientsUrl,
  },
  {
    id: "page.client-scopes",
    label: "Client scopes",
    path: "/client-scopes",
    keywords: ["scopes", "claims", "protocol mappers", "token mappers"],
    docsUrl: helpUrls.clientScopesUrl,
  },
  {
    id: "page.roles",
    label: "Realm roles",
    path: "/roles",
    keywords: ["roles", "permissions", "composite roles", "default roles"],
    docsUrl: helpUrls.realmRolesUrl,
  },
  {
    id: "page.users",
    label: "Users",
    path: "/users",
    keywords: ["accounts", "people", "members", "add user"],
    docsUrl: helpUrls.usersUrl,
  },
  {
    id: "page.groups",
    label: "Groups",
    path: "/groups",
    keywords: ["teams", "group membership"],
    docsUrl: helpUrls.groupsUrl,
  },
  {
    id: "page.sessions",
    label: "Sessions",
    path: "/sessions",
    keywords: [
      "active sessions",
      "logout",
      "sign out",
      "revoke",
      "offline sessions",
    ],
    docsUrl: helpUrls.sessionsUrl,
  },
  {
    id: "page.events",
    label: "Events",
    path: "/events",
    keywords: ["audit", "login events", "logs", "history"],
    docsUrl: helpUrls.eventsUrl,
  },
  {
    id: "page.realm-settings",
    label: "Realm settings",
    path: "/realm-settings",
    keywords: ["configuration", "realm config"],
    docsUrl: helpUrls.realmSettingsUrl,
  },
  {
    id: "page.authentication",
    label: "Authentication",
    path: "/authentication",
    keywords: ["login", "sign in", "flows", "mfa", "2fa"],
    docsUrl: helpUrls.authenticationUrl,
  },
  {
    id: "page.permissions",
    label: "Permissions",
    path: "/permissions",
    keywords: ["fine-grained admin permissions", "fgap", "policies"],
    docsUrl: helpUrls.documentationUrl,
    flag: "permissions",
  },
  {
    id: "page.identity-providers",
    label: "Identity providers",
    path: "/identity-providers",
    keywords: [
      "idp",
      "sso",
      "social login",
      "federation",
      "saml",
      "oidc",
      "google",
      "microsoft",
      "entra",
      "okta",
      "github",
    ],
    docsUrl: helpUrls.identityProvidersUrl,
  },
  {
    id: "page.user-federation",
    label: "User federation",
    path: "/user-federation",
    keywords: ["ldap", "active directory", "ad", "kerberos", "user storage"],
    docsUrl: helpUrls.userFederationUrl,
  },
  {
    id: "page.workflows",
    label: "Workflows",
    path: "/workflows",
    keywords: ["automation"],
    docsUrl: helpUrls.workflowsUrl,
    flag: "workflows",
  },
  {
    id: "page.ext-organizations",
    label: "Organizations",
    context: "Phase Two",
    path: "/ext-organizations",
    keywords: [
      "orgs",
      "tenants",
      "b2b",
      "invitations",
      "domains",
      "admin portal",
    ],
    docsUrl: helpUrls.orgsUrl,
    flag: "phaseTwoOrgs",
  },
  {
    id: "page.ext-styles",
    label: "Styles",
    context: "Phase Two",
    path: "/ext-styles",
    keywords: [
      "branding",
      "colors",
      "logo",
      "login theme",
      "email template",
      "portal styles",
    ],
    docsUrl: helpUrls.stylesUrl,
  },
];

const tab = (
  page: string,
  pageLabel: string,
  slug: string,
  label: string,
  keywords: string[],
  docsUrl?: string,
): StaticEntry => ({
  id: `setting${page}.${slug}`,
  label,
  context: pageLabel,
  path: `${page}/${slug}`,
  page,
  keywords,
  docsUrl,
});

const SETTINGS: StaticEntry[] = [
  tab(
    "/realm-settings",
    "Realm settings",
    "general",
    "General",
    [
      "realm name",
      "display name",
      "frontend url",
      "require ssl",
      "html display name",
      "unmanaged attributes",
    ],
    helpUrls.realmSettingsUrl,
  ),
  tab(
    "/realm-settings",
    "Realm settings",
    "login",
    "Login",
    [
      "user registration",
      "self registration",
      "forgot password",
      "reset password",
      "remember me",
      "email as username",
      "login with email",
      "verify email",
      "edit username",
    ],
    helpUrls.realmSettingsUrl,
  ),
  tab(
    "/realm-settings",
    "Realm settings",
    "email",
    "Email",
    [
      "smtp",
      "mail server",
      "from address",
      "sender",
      "email settings",
      "test connection",
    ],
    helpUrls.realmSettingsUrl,
  ),
  tab(
    "/realm-settings",
    "Realm settings",
    "themes",
    "Themes",
    [
      "login theme",
      "account theme",
      "email theme",
      "admin theme",
      "branding",
      "dark mode",
    ],
    helpUrls.realmSettingsUrl,
  ),
  tab(
    "/realm-settings",
    "Realm settings",
    "keys",
    "Keys",
    [
      "signing keys",
      "rsa",
      "certificates",
      "key providers",
      "rotate keys",
      "hmac",
      "aes",
      "jwks",
      "public key",
    ],
    helpUrls.realmSettingsUrl,
  ),
  tab(
    "/realm-settings",
    "Realm settings",
    "events",
    "Event settings",
    [
      "event listeners",
      "save events",
      "admin events",
      "user events",
      "event expiration",
      "webhooks",
    ],
    helpUrls.eventsUrl,
  ),
  tab(
    "/realm-settings",
    "Realm settings",
    "localization",
    "Localization",
    [
      "internationalization",
      "i18n",
      "languages",
      "locales",
      "translations",
      "messages",
    ],
    helpUrls.realmSettingsUrl,
  ),
  tab(
    "/realm-settings",
    "Realm settings",
    "security-defenses",
    "Security defenses",
    [
      "brute force detection",
      "lockout",
      "locked out",
      "headers",
      "content security policy",
      "csp",
      "x-frame-options",
      "clickjacking",
      "hsts",
    ],
    helpUrls.realmSettingsUrl,
  ),
  tab(
    "/realm-settings",
    "Realm settings",
    "sessions",
    "Sessions",
    [
      "sso session idle",
      "session max",
      "session timeout",
      "offline session",
      "remember me session",
    ],
    helpUrls.realmSettingsUrl,
  ),
  tab(
    "/realm-settings",
    "Realm settings",
    "tokens",
    "Tokens",
    [
      "access token lifespan",
      "refresh token",
      "token expiry",
      "token expiration",
      "signature algorithm",
      "action tokens",
    ],
    helpUrls.realmSettingsUrl,
  ),
  tab(
    "/realm-settings",
    "Realm settings",
    "client-policies",
    "Client policies",
    ["client profiles", "fapi", "oauth 2.1", "pkce", "dpop"],
    helpUrls.realmSettingsUrl,
  ),
  tab(
    "/realm-settings",
    "Realm settings",
    "user-profile",
    "User profile",
    [
      "user attributes",
      "attribute groups",
      "required fields",
      "validators",
      "custom fields",
    ],
    helpUrls.realmSettingsUrl,
  ),
  tab(
    "/realm-settings",
    "Realm settings",
    "user-registration",
    "User registration",
    ["default roles", "default groups"],
    helpUrls.realmSettingsUrl,
  ),
  tab(
    "/realm-settings",
    "Realm settings",
    "attributes",
    "Realm attributes",
    ["custom attributes", "phase two attributes"],
    helpUrls.realmAttributesUrl,
  ),
  tab(
    "/authentication",
    "Authentication",
    "flows",
    "Flows",
    [
      "browser flow",
      "login flow",
      "direct grant",
      "first broker login",
      "registration flow",
      "reset credentials",
      "conditional otp",
      "mfa",
      "2fa",
      "magic link",
      "passkeys",
    ],
    helpUrls.authenticationUrl,
  ),
  tab(
    "/authentication",
    "Authentication",
    "required-actions",
    "Required actions",
    [
      "verify email",
      "update password",
      "configure otp",
      "terms and conditions",
      "webauthn register",
      "passkey register",
      "update profile",
    ],
    helpUrls.authenticationUrl,
  ),
  tab(
    "/authentication",
    "Authentication",
    "policies",
    "Policies",
    [
      "password policy",
      "password rules",
      "password length",
      "otp policy",
      "totp",
      "webauthn policy",
      "passkeys",
      "ciba",
    ],
    helpUrls.authenticationUrl,
  ),
  tab(
    "/clients",
    "Clients",
    "initial-access-token",
    "Initial access token",
    ["dynamic client registration", "dcr"],
    helpUrls.clientsUrl,
  ),
  tab(
    "/clients",
    "Clients",
    "client-registration",
    "Client registration",
    [
      "dynamic client registration",
      "dcr",
      "trusted hosts",
      "registration policies",
    ],
    helpUrls.clientsUrl,
  ),
  tab(
    "/events",
    "Events",
    "user-events",
    "User events",
    ["login events", "login errors", "audit"],
    helpUrls.eventsUrl,
  ),
  tab(
    "/events",
    "Events",
    "admin-events",
    "Admin events",
    ["audit", "admin audit", "changes", "who changed"],
    helpUrls.eventsUrl,
  ),
];

export type StaticIndexOptions = {
  realm: string;
  isMasterRealm: boolean;
  flags: StaticIndexFlags;
  /** Whether the nav item for this realm-relative path would be shown. */
  canSeePage: (path: string) => boolean;
};

export function buildStaticItems({
  realm,
  isMasterRealm,
  flags,
  canSeePage,
}: StaticIndexOptions): QuickFindItem[] {
  const base = `/${encodeURIComponent(realm)}`;
  return [...PAGES, ...SETTINGS]
    .filter((entry) => !entry.masterOnly || isMasterRealm)
    .filter((entry) => !entry.flag || flags[entry.flag])
    .filter((entry) => canSeePage(entry.page ?? entry.path))
    .map((entry) => ({
      id: entry.id,
      label: entry.label,
      section: entry.page ? "Settings" : "Pages",
      context: entry.context,
      keywords: entry.keywords ?? [],
      to: { pathname: `${base}${entry.path}` },
      docsUrl: entry.docsUrl,
    }));
}
