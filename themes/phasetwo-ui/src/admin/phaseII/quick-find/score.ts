import type { QuickFindItem } from "./types";

/**
 * Ranking for quick find. Same approach as the dashboard's command palette
 * (dashboard `src/lib/nav/score.ts`), so the two search boxes behave alike:
 * split the query into tokens, require every token to land in some field, and
 * score each token by the best field it hit. Requiring all tokens is what
 * keeps "password policy" down to the policy page instead of everything that
 * mentions passwords.
 */

/** Field weights. A label hit beats a context hit beats a keyword hit. */
const WEIGHT = {
  label: 10,
  context: 7,
  section: 4,
  keyword: 4,
} as const;

const MAX_WEIGHT = WEIGHT.label;

/** Whole-field prefix beats word prefix beats substring. */
export function fieldScore(text: string, token: string): number {
  if (!text) return 0;
  const haystack = normalize(text);
  if (haystack.startsWith(token)) return 1;
  if (haystack.split(/[^a-z0-9]+/).some((word) => word.startsWith(token))) {
    return 0.8;
  }
  if (haystack.includes(token)) return 0.5;
  return 0;
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[()]/g, "");
}

export function tokenize(query: string): string[] {
  return normalize(query).split(/\s+/).filter(Boolean);
}

/** 0 hides the row; anything above is a rank in (0, 1]. */
export function scoreItem(item: QuickFindItem, tokens: string[]): number {
  if (tokens.length === 0) return 1;

  let total = 0;
  for (const token of tokens) {
    let best = Math.max(
      WEIGHT.label * fieldScore(item.label, token),
      ...(item.altLabels ?? []).map(
        (alt) => WEIGHT.label * fieldScore(alt, token),
      ),
      WEIGHT.context * fieldScore(item.context ?? "", token),
      WEIGHT.section * fieldScore(item.section, token),
    );
    for (const keyword of item.keywords) {
      best = Math.max(best, WEIGHT.keyword * fieldScore(keyword, token));
    }
    // Every token has to land somewhere. One miss drops the row.
    if (best === 0) return 0;
    total += best;
  }
  return total / (tokens.length * MAX_WEIGHT);
}

/**
 * Rows for a query, best first, cut to `limit`. Ties keep the input order,
 * which puts pages before settings before realm data.
 */
export function rankItems(
  items: QuickFindItem[],
  query: string,
  limit: number,
): QuickFindItem[] {
  const tokens = tokenize(query);
  const scored: { item: QuickFindItem; score: number; index: number }[] = [];
  items.forEach((item, index) => {
    const score = scoreItem(item, tokens);
    if (score > 0) scored.push({ item, score, index });
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.slice(0, limit).map(({ item }) => item);
}
