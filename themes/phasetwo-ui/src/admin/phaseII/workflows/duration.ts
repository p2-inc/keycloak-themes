import type { TFunction } from "i18next";
import { DURATION_RE } from "./catalog";

const MS = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 } as const;
export const DAY_MS = MS.d;

/**
 * A workflow duration in milliseconds, read the way Keycloak's DurationConverter reads it: a bare
 * number is seconds, a number with ms/s/m/h/d is that unit, and anything else is ISO-8601.
 * Returns undefined for an empty or invalid value.
 */
export function durationMs(value: string): number | undefined {
  const v = value.trim();
  if (!v || !DURATION_RE.test(v)) return undefined;
  const simple = /^(\d+)(ms|s|m|h|d)?$/.exec(v);
  if (simple) return Number(simple[1]) * MS[(simple[2] ?? "s") as keyof typeof MS];
  const iso =
    /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(v);
  if (!iso) return undefined;
  const [, y, mo, w, d, h, mi, s] = iso.map((x) => Number(x ?? 0));
  return (
    (y * 365 + mo * 30 + w * 7 + d) * MS.d + h * MS.h + mi * MS.m + s * MS.s
  );
}

/** The shortest workflow duration string for a number of milliseconds. */
export function msToDuration(ms: number): string {
  if (ms <= 0) return "";
  for (const unit of ["d", "h", "m", "s"] as const)
    if (ms % MS[unit] === 0) return `${ms / MS[unit]}${unit}`;
  return `${ms}ms`;
}

/** "Immediately", "5 min", "3 h" or "Day 90", as an offset from the trigger. */
export function formatOffset(ms: number, t: TFunction): string {
  if (ms <= 0) return t("wfbAtTrigger");
  if (ms < MS.h) return t("wfbOffsetMinutes", { count: Math.round(ms / MS.m) || 1 });
  if (ms < MS.d) return t("wfbOffsetHours", { count: Math.round((ms / MS.h) * 10) / 10 });
  const days = Math.round((ms / MS.d) * 10) / 10;
  return t("wfbOffsetDay", { day: days });
}

export interface StepTiming {
  /** Offset of the previous step (or the trigger) from the trigger. */
  prevMs: number;
  /** Offset of this step from the trigger. */
  ms: number;
  /** True when a delay could not be read, so this and later offsets are unknown. */
  unknown: boolean;
}

/** Offsets from the trigger for a linear list of step delays. */
export function stepTimings(afters: string[]): StepTiming[] {
  let total = 0;
  let unknown = false;
  return afters.map((after) => {
    const prevMs = total;
    if (after.trim()) {
      const ms = durationMs(after);
      if (ms === undefined) unknown = true;
      else total += ms;
    }
    return { prevMs, ms: total, unknown };
  });
}
