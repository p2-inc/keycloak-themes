import { useTranslation } from "react-i18next";
import type { Catalog } from "./catalog";
import { formatOffset, stepTimings } from "./duration";
import {
  conditionExpr,
  eventExpr,
  type ChainResult,
  type ConditionData,
  type EventData,
  type ScheduleData,
  type StepData,
} from "./model";

interface Props {
  chain: ChainResult;
  catalog: Catalog;
  highlight: string | null;
  onHoverNode: (id: string | null) => void;
  onSelectNode: (id: string) => void;
}

/**
 * The steps on a time axis. Keycloak counts each step's `after` from the previous step; this shows
 * when each one runs counted from the trigger, which is how people plan a sequence.
 */
export function Timeline(props: Props) {
  const { t } = useTranslation();
  const { chain, catalog } = props;
  const steps = chain.steps.map((n) => n.data as StepData);
  const timings = stepTimings(steps.map((s) => s.after));
  const row = (id: string, children: React.ReactNode, cls = "") => (
    <li
      key={id}
      className={`wfb-tl-row ${cls} ${props.highlight === id ? "is-hl" : ""}`}
      onMouseEnter={() => props.onHoverNode(id)}
      onMouseLeave={() => props.onHoverNode(null)}
      onClick={() => props.onSelectNode(id)}
    >
      {children}
    </li>
  );

  const triggers = chain.events.map((n) => eventExpr(n.data as EventData));
  const schedule = chain.schedule?.data as ScheduleData | undefined;
  const condition = chain.condition ? conditionExpr(chain.condition.data as ConditionData) : "";

  return (
    <div className="wfb-timeline" data-testid="wfb-timeline">
      <p className="wfb-hint">{t("wfbTimelineHelp")}</p>
      <ol>
        {chain.events.length > 0 &&
          row(
            chain.events[0].id,
            <>
              <span className="wfb-tl-when">{t("wfbAtTrigger")}</span>
              <span className="wfb-tl-what">
                {t("wfbTimelineOn")} <code>{triggers.join(" or ")}</code>
              </span>
            </>,
            "is-trigger",
          )}
        {schedule &&
          row(
            chain.schedule!.id,
            <>
              <span className="wfb-tl-when">{t("wfbTimelineEvery", { after: schedule.after || "?" })}</span>
              <span className="wfb-tl-what">{t("wfbTimelineSweep")}</span>
            </>,
            "is-trigger",
          )}
        {condition &&
          row(
            chain.condition!.id,
            <>
              <span className="wfb-tl-when" />
              <span className="wfb-tl-what">
                {t("wfbTimelineIf")} <code>{condition}</code>
              </span>
            </>,
          )}
        {chain.steps.map((n, i) => {
          const d = steps[i];
          const tm = timings[i];
          const label = catalog.step(d.uses)?.label ?? d.uses;
          let loop: React.ReactNode = null;
          if (d.uses === "restart") {
            const pos = Number(d.params.position || "0");
            const target = timings[pos];
            if (target && pos <= i && !tm.unknown) {
              const cycle = tm.ms - target.prevMs;
              loop = (
                <span className="wfb-tl-loop">
                  {t("wfbTimelineRestart", {
                    step: pos,
                    cycle: cycle > 0 ? formatOffset(cycle, t) : t("wfbAtTrigger"),
                  })}
                </span>
              );
            }
          }
          return row(
            n.id,
            <>
              <span className="wfb-tl-when">{tm.unknown ? "?" : formatOffset(tm.ms, t)}</span>
              <span className="wfb-tl-what">
                <span className="wfb-muted">{t("wfbStepN", { index: i })}</span> {label}
                {d.after && (
                  <span className="wfb-tl-rel">{t("wfbTimelineAfterPrevious", { after: d.after })}</span>
                )}
                {loop}
              </span>
            </>,
          );
        })}
      </ol>
      {!chain.steps.length && <p className="wfb-hint">{t("wfbTimelineEmpty")}</p>}
      <p className="wfb-hint">{t("wfbTimelineTick")}</p>
    </div>
  );
}
