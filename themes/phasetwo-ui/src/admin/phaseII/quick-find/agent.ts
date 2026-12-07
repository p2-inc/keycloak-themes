/**
 * "Ask your agent": the Keycloak Skills setup prompt, so an admin who would
 * rather describe a change than click through it can hand it to Claude Code,
 * Cursor or Codex with the Phase Two MCP server connected.
 *
 * The base prompt is the same text as the dashboard's "Connect your agent"
 * (dashboard `src/lib/agent-prompt.ts`) and the "Let your agent set it up"
 * section of the docs (phasetwo-docs `docs/management-api/ai-agents.md`).
 * Change one, change the others.
 */

export const AGENT_SETUP_GUIDE_URL =
  "https://phasetwo.io/docs/management-api/ai-agents/?utm_source=admin_console&utm_medium=quick_find#connect-your-agent";

export const MCP_SERVER_URL = "https://mcp.phasetwo.io/mcp";

const BASE_PROMPT = [
  "Install the Phase Two Keycloak plugin so you can set up and manage Keycloak on Phase Two for me.",
  `The plugin is in the p2-inc/keycloak-skills marketplace on GitHub. It bundles the Keycloak skills and connects the Phase Two MCP server at ${MCP_SERVER_URL}.`,
  "Install it for the coding agent I am using, then sign me in to the MCP server.",
  "Setup guide: https://phasetwo.io/docs/management-api/ai-agents/",
];

export type AgentPromptContext = {
  realm: string;
  /** The Keycloak server the console is talking to. */
  serverUrl: string;
  /** What the admin typed into quick find, if anything. */
  task?: string;
};

export function buildAgentPrompt({
  realm,
  serverUrl,
  task,
}: AgentPromptContext): string {
  const lines = [
    ...BASE_PROMPT,
    `When you're connected, I'm working on the "${realm}" realm on the Keycloak server at ${serverUrl}.`,
  ];
  if (task?.trim()) {
    lines.push(`Then do this for me: ${task.trim()}`);
  }
  return lines.join("\n");
}

/** Words that surface the agent row on their own, without other matches. */
const AGENT_KEYWORDS = [
  "agent",
  "ai",
  "mcp",
  "claude",
  "cursor",
  "codex",
  "skills",
  "plugin",
  "prompt",
  "automate",
];

/** Empty query, the start of a keyword ("mc"), or a keyword as a whole word. */
export function matchesAgentKeywords(query: string): boolean {
  const q = query.trim().toLowerCase();
  if (q === "") return true;
  const words = new Set(q.split(/\s+/));
  return AGENT_KEYWORDS.some((k) => k.startsWith(q) || words.has(k));
}

export const docsSearchUrl = (query: string) =>
  `https://phasetwo.io/docs/search/?q=${encodeURIComponent(query.trim())}`;
