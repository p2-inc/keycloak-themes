// Messages are rendered with Java's MessageFormat: a literal apostrophe is
// written '' and placeholders are positional ({0}, {1}, ...). The editor shows
// single apostrophes and named placeholders ({link}, {realmName}) instead, and
// converts back when saving.

const PLACEHOLDER = /\{([^{}]*)\}/g;

export const toDisplay = (stored: string, args: string[]) =>
  stored
    .replace(/''/g, "'")
    .replace(PLACEHOLDER, (whole, inner: string) => {
      const n = Number(inner.trim());
      return Number.isInteger(n) && n >= 0 && n < args.length
        ? `{${args[n]}}`
        : whole;
    });

export const toStored = (display: string, args: string[]) =>
  display
    .replace(/'/g, "''")
    .replace(PLACEHOLDER, (whole, inner: string) => {
      const n = args.indexOf(inner.trim());
      return n >= 0 ? `{${n}}` : whole;
    });

/** Placeholders MessageFormat would reject, which would make the email fail to send. */
export const unknownPlaceholders = (display: string, args: string[]) => {
  const bad: string[] = [];
  for (const m of display.matchAll(PLACEHOLDER)) {
    const inner = m[1].trim();
    const n = Number(inner);
    const positional = inner !== "" && Number.isInteger(n) && n >= 0;
    if (!positional && !args.includes(inner)) bad.push(m[0]);
  }
  // Any brace left over once the placeholders are taken out is unbalanced.
  if (/[{}]/.test(display.replace(PLACEHOLDER, ""))) bad.push("{ or }");
  return bad;
};
