/**
 * Settings that live inside a page: the fields of each realm settings tab,
 * the Authentication > Policies sub-tabs, and the Phase Two Styles tabs.
 * Picking one opens the tab and then scrolls to the field and highlights it
 * (see focusOnPage in QuickFind.tsx), or clicks the sub-tab.
 *
 * `key` is the message key the console renders the field's label with, so the
 * row and the on-page match follow the console's language. `label` is the
 * English text, kept as a fallback and as a search term. The lists were taken
 * from the rendered pages; when Keycloak adds a field, add it here.
 */

export type FieldEntry = {
  /** Realm-relative path of the tab the field is on. */
  path: string;
  /** Nav path whose access gates the row. */
  page: string;
  key: string;
  label: string;
  keywords?: string[];
  /** Phase Two docs for this setting, when there is a page for it. */
  docsUrl?: string;
};

const docs = (path: string) => `https://phasetwo.io/docs/${path}/`;

type TabFields = {
  path: string;
  page: string;
  fields: [key: string, label: string, keywords?: string[], docsUrl?: string][];
};

const TABS: TabFields[] = [
  {
    path: "/realm-settings/general",
    page: "/realm-settings",
    fields: [
      ["realmName", "Realm name", ["realm id"]],
      ["displayHeader", "Display name"],
      ["htmlDisplayName", "HTML Display name"],
      ["frontendUrl", "Frontend URL", ["hostname", "custom domain", "issuer"]],
      ["requireSsl", "Require SSL", ["https", "tls"]],
      [
        "acrToLoAMapping",
        "ACR to LoA Mapping",
        ["step-up", "level of authentication"],
      ],
      ["userManagedAccess", "User-managed access", ["uma"]],
      ["organizationsEnabled", "Organizations", ["enable organizations"]],
      [
        "adminPermissionsEnabled",
        "Admin Permissions",
        ["fine-grained admin permissions", "fgap"],
      ],
      ["scimApiEnabled", "SCIM API", ["scim", "provisioning"]],
      ["unmanagedAttributes", "Unmanaged Attributes", ["custom attributes"]],
      [
        "signatureAlgorithmIdentityProviderMetadata",
        "Signature algorithm SAML IdP metadata",
        ["saml"],
      ],
      [
        "endpoints",
        "Endpoints",
        ["openid configuration", "well-known", "saml metadata", "discovery"],
      ],
    ],
  },
  {
    path: "/realm-settings/login",
    page: "/realm-settings",
    fields: [
      [
        "registrationAllowed",
        "User registration",
        ["sign up", "self registration", "register"],
      ],
      ["resetPasswordAllowed", "Forgot password", ["reset password"]],
      ["rememberMe", "Remember me"],
      [
        "webAuthnPolicyPasskeysEnabled",
        "Enable Passkeys",
        ["passkeys", "webauthn", "passwordless"],
        docs("authentication/passkeys"),
      ],
      ["registrationEmailAsUsername", "Email as username"],
      ["loginWithEmailAllowed", "Login with email", ["sign in with email"]],
      ["duplicateEmailsAllowed", "Duplicate emails"],
      ["verifyEmail", "Verify email", ["email verification", "confirm email"]],
      ["editUsernameAllowed", "Edit username", ["change username"]],
    ],
  },
  {
    path: "/realm-settings/email",
    page: "/realm-settings",
    fields: [
      [
        "from",
        "From",
        ["sender", "from address"],
        docs("getting-started/email"),
      ],
      ["fromDisplayName", "From display name", ["sender name"]],
      ["replyTo", "Reply to"],
      ["replyToDisplayName", "Reply to display name"],
      ["envelopeFrom", "Envelope from", ["bounce", "return path"]],
      [
        "host",
        "Host",
        ["smtp host", "smtp server", "mail server"],
        docs("getting-started/email"),
      ],
      ["port", "Port", ["smtp port"]],
      ["encryption", "Encryption", ["ssl", "starttls", "tls"]],
      ["allowutf8", "Allow UTF-8"],
      ["smtpConnectionTimeout", "Connection timeout", ["smtp timeout"]],
      ["smtpSocketReadTimeout", "Socket read timeout"],
      ["smtpSocketWriteTimeout", "Socket write timeout"],
      [
        "connectionAndAuthentication",
        "Connection & Authentication",
        ["smtp password", "smtp username", "test connection"],
      ],
    ],
  },
  {
    path: "/realm-settings/themes",
    page: "/realm-settings",
    fields: [
      [
        "loginTheme",
        "Login theme",
        ["branding"],
        docs("getting-started/customizing-ui"),
      ],
      ["accountTheme", "Account theme"],
      ["adminTheme", "Admin theme", ["admin console theme"]],
      ["emailTheme", "Email theme"],
      ["darkModeEnabled", "Dark mode"],
    ],
  },
  {
    path: "/realm-settings/keys",
    page: "/realm-settings",
    fields: [
      ["keysList", "Keys list", ["public key", "certificate", "kid", "jwks"]],
      [
        "providers",
        "Providers",
        ["key providers", "rotate keys", "rsa-generated", "hmac", "aes"],
      ],
    ],
  },
  {
    path: "/realm-settings/events",
    page: "/realm-settings",
    fields: [
      [
        "eventListeners",
        "Event listeners",
        ["webhooks", "audit", "ext-event-webhook"],
        docs("audit-logs/webhooks"),
      ],
      [
        "userEventsSettings",
        "User events settings",
        ["save login events", "event types", "expiration"],
        docs("audit-logs"),
      ],
      [
        "adminEventsSettings",
        "Admin events settings",
        ["save admin events"],
        docs("audit-logs/admin"),
      ],
      ["includeRepresentation", "Include representation"],
      ["clearUserEvents", "Clear user events"],
      ["clearAdminEvents", "Clear admin events"],
    ],
  },
  {
    path: "/realm-settings/localization",
    page: "/realm-settings",
    fields: [
      ["internationalization", "Internationalization", ["i18n", "languages"]],
      ["locales", "Locales", ["supported locales", "default locale"]],
      [
        "realmOverrides",
        "Realm overrides",
        ["translations", "custom messages", "message overrides"],
      ],
      ["effectiveMessageBundles", "Effective message bundles"],
    ],
  },
  {
    path: "/realm-settings/security-defenses",
    page: "/realm-settings",
    fields: [
      ["headers", "Headers", ["security headers"]],
      ["xFrameOptions", "X-Frame-Options", ["clickjacking", "iframe"]],
      [
        "contentSecurityPolicy",
        "Content-Security-Policy",
        ["csp", "frame-ancestors"],
      ],
      [
        "contentSecurityPolicyReportOnly",
        "Content-Security-Policy-Report-Only",
        ["csp report"],
      ],
      ["xContentTypeOptions", "X-Content-Type-Options"],
      ["xRobotsTag", "X-Robots-Tag"],
      [
        "strictTransportSecurity",
        "HTTP Strict Transport Security (HSTS)",
        ["hsts"],
      ],
      ["referrerPolicy", "Referrer Policy"],
      [
        "bruteForceDetection",
        "Brute force detection",
        ["lockout", "locked out", "max login failures"],
        docs("security/brute-force-detection"),
      ],
      [
        "bruteForceMode",
        "Brute Force Mode",
        ["permanent lockout", "temporary lockout"],
        docs("security/brute-force-detection"),
      ],
    ],
  },
  {
    path: "/realm-settings/sessions",
    page: "/realm-settings",
    fields: [
      [
        "SSOSessionIdle",
        "SSO Session Idle",
        ["session timeout", "idle timeout"],
        docs("security/tokens-and-sessions"),
      ],
      [
        "SSOSessionMax",
        "SSO Session Max",
        ["session lifespan", "max session"],
        docs("security/tokens-and-sessions"),
      ],
      ["SSOSessionIdleRememberMe", "SSO Session Idle Remember Me"],
      ["SSOSessionMaxRememberMe", "SSO Session Max Remember Me"],
      ["clientSessionIdle", "Client Session Idle"],
      ["clientSessionMax", "Client Session Max"],
      ["offlineSessionIdle", "Offline Session Idle", ["offline access"]],
      ["clientOfflineSessionIdle", "Client Offline Session Idle"],
      ["offlineSessionMaxLimited", "Offline Session Max Limited"],
      ["loginTimeout", "Login timeout"],
      ["loginActionTimeout", "Login action timeout"],
    ],
  },
  {
    path: "/realm-settings/tokens",
    page: "/realm-settings",
    fields: [
      [
        "defaultSigAlg",
        "Default Signature Algorithm",
        ["rs256", "es256", "signing algorithm"],
      ],
      [
        "accessTokenLifespan",
        "Access Token Lifespan",
        ["token expiry", "token expiration", "jwt lifetime"],
        docs("security/tokens-and-sessions"),
      ],
      [
        "accessTokenLifespanImplicitFlow",
        "Access Token Lifespan For Implicit Flow",
      ],
      [
        "revokeRefreshToken",
        "Revoke Refresh Token",
        ["refresh token rotation", "reuse"],
      ],
      ["clientLoginTimeout", "Client Login Timeout"],
      [
        "oAuthDeviceCodeLifespan",
        "OAuth 2.0 Device Code Lifespan",
        ["device flow"],
      ],
      [
        "oAuthDevicePollingInterval",
        "OAuth 2.0 Device Polling Interval",
        ["device flow"],
      ],
      [
        "shortVerificationUri",
        "Short verification_uri in Device Authorization flow",
      ],
      [
        "parRequestUriLifespan",
        "Lifetime of the Request URI for Pushed Authorization Request",
        ["par"],
      ],
      [
        "userInitiatedActionLifespan",
        "User-Initiated Action Lifespan",
        ["action token"],
      ],
      [
        "defaultAdminInitiated",
        "Default Admin-Initiated Action Lifespan",
        ["action token"],
      ],
      ["emailVerification", "Email Verification", ["verification link expiry"]],
      ["idpAccountEmailVerification", "IdP account email verification"],
      ["forgotPassword", "Forgot password", ["reset password link expiry"]],
      ["executeActions", "Execute actions", ["execute actions email"]],
    ],
  },
  {
    path: "/realm-settings/client-policies",
    page: "/realm-settings",
    fields: [
      [
        "profiles",
        "Profiles",
        ["client profiles", "fapi"],
        docs("security/client-policies"),
      ],
      [
        "policies",
        "Policies",
        ["client policies"],
        docs("security/client-policies"),
      ],
    ],
  },
  {
    path: "/realm-settings/user-profile",
    page: "/realm-settings",
    fields: [
      ["attributesGroup", "Attributes Group", ["attribute groups"]],
      ["jsonEditor", "JSON editor", ["user profile json"]],
    ],
  },
  {
    path: "/realm-settings/user-registration",
    page: "/realm-settings",
    fields: [
      ["defaultRoles", "Default roles", ["default-roles"]],
      ["defaultGroups", "Default groups"],
    ],
  },
  {
    path: "/authentication/policies",
    page: "/authentication",
    fields: [
      [
        "passwordPolicy",
        "Password policy",
        [
          "password rules",
          "password length",
          "password complexity",
          "password history",
        ],
        docs("security/password-policy"),
      ],
      [
        "otpPolicy",
        "OTP Policy",
        ["totp", "hotp", "authenticator app", "google authenticator"],
        docs("authentication/otps"),
      ],
      [
        "webauthnPolicy",
        "WebAuthn Policy",
        ["security key", "yubikey"],
        docs("authentication/webauthn"),
      ],
      [
        "webauthnPasswordlessPolicy",
        "WebAuthn Passwordless Policy",
        ["passkeys", "passwordless"],
        docs("authentication/passkeys"),
      ],
      ["cibaPolicy", "CIBA Policy", ["backchannel", "ciba"]],
    ],
  },
  {
    path: "/ext-styles/general",
    page: "/ext-styles",
    fields: [
      [
        "general",
        "General",
        ["styles", "logo", "favicon", "colors"],
        docs("getting-started/customizing-ui"),
      ],
    ],
  },
  {
    path: "/ext-styles/login",
    page: "/ext-styles",
    fields: [
      [
        "login",
        "Login",
        ["login styles", "login page", "brand tokens"],
        docs("getting-started/customizing-ui"),
      ],
    ],
  },
  {
    path: "/ext-styles/email",
    page: "/ext-styles",
    fields: [
      [
        "emails",
        "Emails",
        ["email styles", "email template", "email branding"],
        docs("getting-started/email"),
      ],
    ],
  },
  {
    path: "/ext-styles/portal",
    page: "/ext-styles",
    fields: [
      [
        "portal",
        "Portal",
        ["portal styles", "admin portal branding"],
        docs("admin-portal"),
      ],
    ],
  },
];

export const FIELDS: FieldEntry[] = TABS.flatMap(({ path, page, fields }) =>
  fields.map(([key, label, keywords, docsUrl]) => ({
    path,
    page,
    key,
    label,
    keywords,
    docsUrl,
  })),
);

/**
 * The page each field's tab belongs to, as message keys for the row context
 * ("Realm settings › Login").
 */
export const TAB_CONTEXT_KEYS: Record<string, [page: string, tab: string]> = {
  "/realm-settings/general": ["realmSettings", "general"],
  "/realm-settings/login": ["realmSettings", "login"],
  "/realm-settings/email": ["realmSettings", "email"],
  "/realm-settings/themes": ["realmSettings", "themes"],
  "/realm-settings/keys": ["realmSettings", "keys"],
  "/realm-settings/events": ["realmSettings", "events"],
  "/realm-settings/localization": ["realmSettings", "localization"],
  "/realm-settings/security-defenses": ["realmSettings", "securityDefences"],
  "/realm-settings/sessions": ["realmSettings", "sessions"],
  "/realm-settings/tokens": ["realmSettings", "tokens"],
  "/realm-settings/client-policies": ["realmSettings", "clientPolicies"],
  "/realm-settings/user-profile": ["realmSettings", "userProfile"],
  "/realm-settings/user-registration": ["realmSettings", "userRegistration"],
  "/authentication/policies": ["authentication", "policies"],
  "/ext-styles/general": ["styles", ""],
  "/ext-styles/login": ["styles", ""],
  "/ext-styles/email": ["styles", ""],
  "/ext-styles/portal": ["styles", ""],
};
