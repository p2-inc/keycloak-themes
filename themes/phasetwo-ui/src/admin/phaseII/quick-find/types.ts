import type { Path } from "react-router-dom";

/** What kind of thing a row is. With a query, rows rank across sections. */
export const SECTIONS = [
  "Pages",
  "Settings",
  "Clients",
  "Client scopes",
  "Realm roles",
  "Groups",
  "Users",
  "Identity providers",
  "Authentication flows",
  "User federation",
  "Organizations",
] as const;

export type Section = (typeof SECTIONS)[number];

/** The badge on a result row: what kind of thing it is, in the singular. */
export const SECTION_BADGE: Record<Section, string> = {
  Pages: "Page",
  Settings: "Setting",
  Clients: "Client",
  "Client scopes": "Client scope",
  "Realm roles": "Realm role",
  Groups: "Group",
  Users: "User",
  "Identity providers": "Identity provider",
  "Authentication flows": "Flow",
  "User federation": "User federation",
  Organizations: "Organization",
};

export type QuickFindItem = {
  /** Stable across loads, so recents and React keys survive a refresh. */
  id: string;
  label: string;
  section: Section;
  /** Secondary text: the page a setting lives on, a client's name, etc. */
  context?: string;
  /** Extra words that should find this row ("smtp" finds the Email tab). */
  keywords: string[];
  /** In-app destination. */
  to: Partial<Path>;
  /** Documentation for this page, offered as a secondary action. */
  docsUrl?: string;
};
