import type { Path } from "react-router-dom";

/** What kind of thing a row is. With a query, rows rank across sections. */
export const SECTIONS = [
  "Pages",
  "Settings",
  "Fields",
  "Required actions",
  "Extensions",
  "Clients",
  "Client scopes",
  "Realm roles",
  "Groups",
  "Identity providers",
  "Authentication flows",
  "User federation",
  "Organizations",
  "Docs",
] as const;

export type Section = (typeof SECTIONS)[number];

/**
 * Message key for the badge on a result row: what kind of thing it is, in
 * the singular. Most are Keycloak's own keys, so they are already translated.
 */
export const SECTION_BADGE_KEY: Record<Section, string> = {
  Pages: "quickFindPage",
  Settings: "quickFindSetting",
  Fields: "quickFindField",
  "Required actions": "quickFindRequiredAction",
  Extensions: "quickFindExtension",
  Clients: "client",
  "Client scopes": "clientScope",
  "Realm roles": "quickFindRealmRole",
  Groups: "group",
  "Identity providers": "identityProvider",
  "Authentication flows": "quickFindFlow",
  "User federation": "userFederation",
  Organizations: "organization",
  Docs: "quickFindDocs",
};

export type QuickFindItem = {
  /** Stable across loads, so recents and React keys survive a refresh. */
  id: string;
  label: string;
  section: Section;
  /** Secondary text: the page a setting lives on, a client's name, etc. */
  context?: string;
  /**
   * Other names for the row, scored like the label: the English label when
   * the console runs in another language, so "realm settings" still finds
   * Realm-Einstellungen first.
   */
  altLabels?: string[];
  /** Extra words that should find this row ("smtp" finds the Email tab). */
  keywords: string[];
  /** In-app destination. Rows without one open `href` in a new tab. */
  to?: Partial<Path>;
  /** External destination (docs, the admin portal, the IdP wizard). */
  href?: string;
  /**
   * Text of a field, sub-tab or table row to bring into view after
   * navigating: a sub-tab is clicked, anything else is scrolled to and
   * highlighted.
   */
  focus?: string;
  /** Documentation for this page, offered as a secondary action. */
  docsUrl?: string;
};
