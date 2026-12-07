/**
 * Phase Two extensions and documentation, so "magic link", "webhooks" or
 * "scim" is one query away even when there is no console page for it.
 *
 * Extension rows go to the console page that configures the extension when
 * there is one, and otherwise open the extension itself (the admin portal,
 * the IdP wizard) or its docs. Docs rows open phasetwo.io in a new tab.
 * Paths are docs paths on phasetwo.io (`docs/<path>/`); keep them in step
 * with the phasetwo-docs repo.
 */

export const docsUrl = (path: string) => `https://phasetwo.io/docs/${path}/`;

export type ExtensionEntry = {
  id: string;
  /** Message key for the label, if one exists; `label` is the fallback. */
  key?: string;
  label: string;
  keywords: string[];
  docsUrl: string;
  /** Realm-relative console path. */
  path?: string;
  /** Nav path whose access gates the row (with `path`). */
  page?: string;
  /** Opened in a new tab: realm-relative path under /realms/<realm>/. */
  realmApp?: string;
  /** Only shown when the realm has a client with this clientId. */
  requiresClientId?: string;
};

export const EXTENSIONS: ExtensionEntry[] = [
  {
    id: "ext.orgs",
    key: "orgList",
    label: "Organizations",
    keywords: [
      "phase two organizations",
      "orgs",
      "multi-tenancy",
      "b2b",
      "domains",
      "invitations",
      "org roles",
      "members",
    ],
    docsUrl: docsUrl("organizations"),
    path: "/ext-organizations",
    page: "/ext-organizations",
  },
  {
    id: "ext.admin-portal",
    key: "orgAdminPortal",
    label: "Admin portal",
    keywords: ["org admin portal", "self-service", "portal", "delegated admin"],
    docsUrl: docsUrl("admin-portal"),
    realmApp: "portal/",
    requiresClientId: "admin-portal",
  },
  {
    id: "ext.idp-wizard",
    key: "idpWizard",
    label: "IdP wizard",
    keywords: [
      "sso wizard",
      "self-service sso",
      "okta",
      "entra",
      "azure ad",
      "adfs",
      "saml setup",
    ],
    docsUrl: docsUrl("sso/wizards"),
    realmApp: "wizard/",
    requiresClientId: "idp-wizard",
  },
  {
    id: "ext.styles",
    key: "styles",
    label: "Styles",
    keywords: [
      "branding",
      "logo",
      "colors",
      "login styles",
      "email styles",
      "portal styles",
      "theme",
    ],
    docsUrl: docsUrl("getting-started/customizing-ui"),
    path: "/ext-styles",
    page: "/ext-styles",
  },
  {
    id: "ext.magic-link",
    label: "Magic links",
    keywords: ["magic link", "passwordless email", "email login", "email code"],
    docsUrl: docsUrl("authentication/magic-links"),
    path: "/authentication/flows",
    page: "/authentication",
  },
  {
    id: "ext.webhooks",
    label: "Webhooks",
    keywords: ["event webhooks", "http events", "event listener", "audit"],
    docsUrl: docsUrl("audit-logs/webhooks"),
    path: "/realm-settings/events",
    page: "/realm-settings",
  },
  {
    id: "ext.realm-attributes",
    label: "Realm attributes",
    keywords: ["custom realm attributes", "attributes api"],
    docsUrl: docsUrl("api/realm-attributes"),
    path: "/realm-settings/attributes",
    page: "/realm-settings",
  },
  {
    id: "ext.scim",
    label: "Organization SCIM",
    keywords: [
      "scim",
      "provisioning",
      "directory sync",
      "okta scim",
      "entra scim",
    ],
    docsUrl: docsUrl("organizations/scim"),
    path: "/ext-organizations",
    page: "/ext-organizations",
  },
  {
    id: "ext.user-migration",
    label: "User migration",
    keywords: [
      "migrate users",
      "import users",
      "legacy users",
      "auth0 migration",
    ],
    docsUrl: docsUrl("user-migration"),
  },
];

export type DocEntry = {
  id: string;
  label: string;
  path: string;
  keywords: string[];
};

/** Docs people most often look for from the console. English, like the docs. */
export const DOCS: DocEntry[] = [
  {
    id: "docs.getting-started",
    label: "Getting started",
    path: "getting-started",
    keywords: ["setup", "first steps", "quickstart"],
  },
  {
    id: "docs.launch-checklist",
    label: "Launch checklist",
    path: "getting-started/launch-checklist",
    keywords: ["go live", "production", "launch"],
  },
  {
    id: "docs.email",
    label: "Email setup",
    path: "getting-started/email",
    keywords: ["smtp", "email delivery", "sendgrid", "ses"],
  },
  {
    id: "docs.customizing-ui",
    label: "Customizing the UI and themes",
    path: "getting-started/customizing-ui",
    keywords: ["themes", "branding", "login page", "keycloakify"],
  },
  {
    id: "docs.sso",
    label: "Single sign-on (SSO)",
    path: "authentication/sso",
    keywords: ["saml", "oidc", "enterprise sso", "federation"],
  },
  {
    id: "docs.sso-setup",
    label: "SSO setup",
    path: "sso/setup",
    keywords: ["identity provider setup", "okta", "entra", "adfs"],
  },
  {
    id: "docs.social-login",
    label: "Social login",
    path: "authentication/social-login",
    keywords: ["google", "github", "microsoft", "apple", "facebook"],
  },
  {
    id: "docs.passkeys",
    label: "Passkeys",
    path: "authentication/passkeys",
    keywords: ["webauthn", "passwordless", "face id", "touch id"],
  },
  {
    id: "docs.otps",
    label: "One-time passwords (OTP)",
    path: "authentication/otps",
    keywords: ["mfa", "2fa", "totp", "email otp"],
  },
  {
    id: "docs.flows",
    label: "Understanding authentication flows",
    path: "authentication/understanding-flows",
    keywords: ["browser flow", "conditional", "step-up", "mfa"],
  },
  {
    id: "docs.complex-flows",
    label: "Complex authentication flows",
    path: "authentication/complex-flows",
    keywords: ["conditional otp", "step-up", "custom flow"],
  },
  {
    id: "docs.organizations",
    label: "Organizations",
    path: "organizations",
    keywords: ["multi-tenancy", "b2b", "tenants"],
  },
  {
    id: "docs.org-idps",
    label: "Organization identity providers",
    path: "organizations/identity-providers",
    keywords: ["domain routing", "verified domains", "home idp discovery"],
  },
  {
    id: "docs.org-invitations",
    label: "Organization invitations",
    path: "organizations/invitations",
    keywords: ["invite users", "invitation email"],
  },
  {
    id: "docs.org-roles",
    label: "Organization roles",
    path: "organizations/roles",
    keywords: ["org permissions", "manage-members"],
  },
  {
    id: "docs.org-token-mappers",
    label: "Organization token mappers",
    path: "organizations/token-mappers",
    keywords: ["org claims", "organization claim"],
  },
  {
    id: "docs.active-org",
    label: "Active organization",
    path: "organizations/active-organization",
    keywords: ["switch organization", "org selection"],
  },
  {
    id: "docs.audit-logs",
    label: "Audit logs",
    path: "audit-logs",
    keywords: ["events", "login events", "siem", "export events"],
  },
  {
    id: "docs.siem",
    label: "Sending events to a SIEM",
    path: "audit-logs/siem",
    keywords: ["datadog", "sentinel", "secops", "splunk"],
  },
  {
    id: "docs.security",
    label: "Security hardening",
    path: "security",
    keywords: ["attacks", "hardening", "best practices"],
  },
  {
    id: "docs.password-policy",
    label: "Password policy",
    path: "security/password-policy",
    keywords: ["password rules", "password strength"],
  },
  {
    id: "docs.turnstile",
    label: "Cloudflare Turnstile",
    path: "security/turnstile",
    keywords: ["captcha", "bot protection"],
  },
  {
    id: "docs.recaptcha",
    label: "reCAPTCHA",
    path: "security/recaptcha",
    keywords: ["captcha", "bot protection"],
  },
  {
    id: "docs.tokens-sessions",
    label: "Tokens and sessions",
    path: "security/tokens-and-sessions",
    keywords: ["token lifespan", "session timeout", "refresh token"],
  },
  {
    id: "docs.securing-apps",
    label: "Securing applications",
    path: "securing-applications",
    keywords: ["integrate", "sdk", "react", "next.js", "angular", "vue"],
  },
  {
    id: "docs.native-apps",
    label: "Native apps",
    path: "securing-applications/native-apps",
    keywords: ["ios", "android", "react native", "flutter", "mobile"],
  },
  {
    id: "docs.service-accounts",
    label: "Service accounts and API authentication",
    path: "api/authentication",
    keywords: ["client credentials", "machine to machine", "m2m", "api token"],
  },
  {
    id: "docs.api",
    label: "Phase Two API",
    path: "api",
    keywords: ["rest api", "admin api", "openapi"],
  },
  {
    id: "docs.ai-agents",
    label: "AI agents and the Phase Two MCP server",
    path: "management-api/ai-agents",
    keywords: ["mcp", "claude", "cursor", "codex", "keycloak skills", "agent"],
  },
  {
    id: "docs.terraform",
    label: "Terraform",
    path: "management-api/terraform",
    keywords: ["infrastructure as code", "iac"],
  },
  {
    id: "docs.custom-domains",
    label: "Custom domains",
    path: "self-service/custom-domains",
    keywords: ["hostname", "cname", "dns"],
  },
  {
    id: "docs.env-vars",
    label: "Environment variables",
    path: "self-service/environment-variables",
    keywords: ["cluster config", "settings"],
  },
  {
    id: "docs.logs",
    label: "Logs and observability",
    path: "self-service/observability",
    keywords: ["logs", "metrics", "monitoring"],
  },
  {
    id: "docs.upgrades",
    label: "Keycloak upgrades",
    path: "self-service/upgrades",
    keywords: ["version", "upgrade keycloak"],
  },
];
