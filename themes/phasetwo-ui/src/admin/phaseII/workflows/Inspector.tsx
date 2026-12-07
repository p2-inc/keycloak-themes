import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Button,
  Checkbox,
  FormGroup,
  FormHelperText,
  FormSelect,
  FormSelectOption,
  FormSelectOptionGroup,
  HelperText,
  HelperTextItem,
  TextArea,
  TextInput,
  ToggleGroup,
  ToggleGroupItem,
  Tooltip,
} from "@patternfly/react-core";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CompressIcon,
  EyeIcon,
  ExpandIcon,
  MinusCircleIcon,
  OutlinedQuestionCircleIcon,
  PencilAltIcon,
  PlusCircleIcon,
  TimesIcon,
  TrashIcon,
} from "@patternfly/react-icons";
import {
  DURATION_PRESETS,
  DURATION_RE,
  type Catalog,
  type Lookups,
  type ParamDef,
} from "./catalog";
import { DAY_MS, formatOffset, msToDuration, type StepTiming } from "./duration";
import { STEP_GROUPS } from "./blocks";
import {
  conditionExpr,
  type AnyData,
  type ConditionData,
  type ConditionTerm,
  type EventData,
  type KV,
  type ScheduleData,
  type StepData,
  type WfNode,
  type WorkflowData,
} from "./model";

export type { Lookups } from "./catalog";

/** When a step runs, for the "day" field and for previews of `${workflow.daysUntilNextStep}`. */
export interface InspectorTiming extends StepTiming {
  /** Days until the next step, as notify-user computes it. */
  nextDays?: number;
}

interface Props {
  node: WfNode;
  catalog: Catalog;
  lookups: Lookups;
  realm?: string;
  stepIndex: number | undefined;
  stepCount: number;
  timing?: InspectorTiming;
  onChange: (data: AnyData) => void;
  onDelete: () => void;
  onMove: (dir: -1 | 1) => void;
  onClose: () => void;
  expanded: boolean;
  onToggleExpanded: () => void;
  style?: CSSProperties;
}

const fieldId = (s: string) => `wfb-field-${s.replace(/[^a-zA-Z0-9-]/g, "_")}`;

function Field(props: {
  id: string;
  label: string;
  required?: boolean;
  help?: ReactNode;
  error?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <FormGroup
      label={props.label}
      isRequired={props.required}
      fieldId={props.id}
      labelIcon={
        props.help ? (
          <Tooltip content={props.help}>
            <button
              type="button"
              aria-label={t("wfbMoreAbout", { label: props.label })}
              className="pf-v5-c-form__group-label-help wfb-field-help"
              onClick={(e) => e.preventDefault()}
            >
              <OutlinedQuestionCircleIcon />
            </button>
          </Tooltip>
        ) : undefined
      }
    >
      {props.children}
      {props.error && (
        <FormHelperText>
          <HelperText>
            <HelperTextItem variant="error">{props.error}</HelperTextItem>
          </HelperText>
        </FormHelperText>
      )}
    </FormGroup>
  );
}

/** A text input with suggestions from the realm, through a datalist. */
function Suggest(props: {
  id: string;
  value: string;
  placeholder?: string;
  options?: string[];
  onChange: (v: string) => void;
}) {
  const listId = `${props.id}-options`;
  return (
    <>
      <TextInput
        id={props.id}
        data-testid={props.id}
        value={props.value}
        placeholder={props.placeholder}
        onChange={(_, v) => props.onChange(v)}
        list={props.options?.length ? listId : undefined}
        autoComplete="off"
      />
      {!!props.options?.length && (
        <datalist id={listId}>
          {props.options.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
      )}
    </>
  );
}

function Duration(props: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  label: string;
  help?: string;
  allowEmpty?: boolean;
  timing?: StepTiming;
}) {
  const { t } = useTranslation();
  const { timing } = props;
  const bad = props.value.trim() !== "" && !DURATION_RE.test(props.value.trim());
  const day = timing && !timing.unknown && !bad ? timing.ms / DAY_MS : undefined;
  const [dayText, setDayText] = useState<string | null>(null);
  const prevDay = timing ? timing.prevMs / DAY_MS : 0;
  const dayError =
    dayText !== null && dayText.trim() !== "" && Number(dayText) < prevDay
      ? t("wfbDayBeforePrevious", { day: Math.round(prevDay * 10) / 10 })
      : undefined;
  return (
    <Field
      id={props.id}
      label={props.label}
      help={props.help}
      error={bad ? t("wfbDurationInvalid") : undefined}
    >
      <TextInput
        id={props.id}
        data-testid={props.id}
        value={props.value}
        validated={bad ? "error" : "default"}
        placeholder={props.allowEmpty ? t("wfbRunImmediately") : "30d"}
        onChange={(_, v) => {
          setDayText(null);
          props.onChange(v);
        }}
      />
      <div className="wfb-presets">
        {props.allowEmpty && (
          <Button
            variant={props.value === "" ? "primary" : "tertiary"}
            size="sm"
            onClick={() => props.onChange("")}
          >
            {t("wfbNow")}
          </Button>
        )}
        {DURATION_PRESETS.map((p) => (
          <Button
            key={p}
            variant={props.value === p ? "primary" : "tertiary"}
            size="sm"
            onClick={() => props.onChange(p)}
          >
            {p}
          </Button>
        ))}
      </div>
      {timing && !timing.unknown && (
        <div className="wfb-day-row">
          <label htmlFor={`${props.id}-day`}>{t("wfbRunsOnDay")}</label>
          <TextInput
            id={`${props.id}-day`}
            data-testid={`${props.id}-day`}
            type="number"
            min={Math.ceil(prevDay)}
            aria-label={t("wfbRunsOnDay")}
            value={dayText ?? (day !== undefined && Number.isInteger(day) ? String(day) : "")}
            placeholder={day !== undefined ? String(Math.round(day * 10) / 10) : ""}
            validated={dayError ? "error" : "default"}
            onChange={(_, v) => {
              setDayText(v);
              const n = Number(v);
              if (v.trim() === "" || !Number.isFinite(n) || n < prevDay) return;
              props.onChange(msToDuration(Math.round(n * DAY_MS - timing.prevMs)));
            }}
            onBlur={() => setDayText(null)}
          />
          <span className="wfb-muted">
            {dayError ??
              t("wfbAfterTheTrigger", { when: day !== undefined ? formatOffset(timing.ms, t) : "?" })}
          </span>
        </div>
      )}
    </Field>
  );
}

/** Variables notify-user resolves in its subject and message. */
const NOTIFY_VARS = [
  "user.firstName",
  "user.lastName",
  "user.email",
  "user.username",
  "realm.displayName",
  "realm.name",
  "workflow.daysUntilNextStep",
];

function sampleValues(realm: string | undefined, nextDays: number | undefined) {
  return {
    "user.firstName": "Alex",
    "user.lastName": "Morgan",
    "user.email": "alex.morgan@example.com",
    "user.username": "amorgan",
    "realm.displayName": realm ?? "Example",
    "realm.name": realm ?? "example",
    "workflow.daysUntilNextStep": String(nextDays ?? 0),
  } as Record<string, string>;
}

const fillVars = (text: string, values: Record<string, string>) =>
  text.replace(/\$\{([^}]+)\}/g, (m, k: string) => values[k] ?? (k.startsWith("user.") ? "" : m));

/** Buttons that insert `${variable}` at the cursor of the field they belong to. */
function VariableChips(props: { onInsert: (v: string) => void }) {
  const { t } = useTranslation();
  return (
    <div className="wfb-vars" aria-label={t("wfbInsertVariable")}>
      <span className="wfb-muted">{t("wfbInsertVariable")}</span>
      {NOTIFY_VARS.map((v) => (
        <button
          key={v}
          type="button"
          className="wfb-var"
          data-testid={`wfb-var-${v}`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => props.onInsert(`\${${v}}`)}
        >
          {v}
        </button>
      ))}
    </div>
  );
}

function insertAt(
  el: HTMLInputElement | HTMLTextAreaElement | null,
  value: string,
  text: string,
): { next: string; caret: number } {
  const a = el?.selectionStart ?? value.length;
  const b = el?.selectionEnd ?? value.length;
  return { next: value.slice(0, a) + text + value.slice(b), caret: a + text.length };
}

function ParamField(props: {
  def: ParamDef;
  value: string;
  options?: string[];
  /** Offer notify-user's variables and a preview. */
  notify?: { realm?: string; nextDays?: number; subject?: string };
  onChange: (v: string) => void;
}) {
  const { t } = useTranslation();
  const { def, value, onChange } = props;
  const id = fieldId(`param-${def.key}`);
  const common = { id, label: def.label, required: def.required, help: def.help };
  const inputRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);
  const insert = (text: string) => {
    const { next, caret } = insertAt(inputRef.current, value, text);
    onChange(next);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(caret, caret);
    });
  };
  switch (def.type) {
    case "textarea": {
      const values = props.notify ? sampleValues(props.notify.realm, props.notify.nextDays) : {};
      return (
        <Field {...common}>
          {props.notify && (
            <div className="wfb-field-tabs">
              <Button
                variant={preview ? "plain" : "secondary"}
                size="sm"
                icon={<PencilAltIcon />}
                onClick={() => setPreview(false)}
              >
                {t("wfbWrite")}
              </Button>
              <Button
                variant={preview ? "secondary" : "plain"}
                size="sm"
                icon={<EyeIcon />}
                data-testid={`${id}-preview`}
                onClick={() => setPreview(true)}
              >
                {t("wfbPreview")}
              </Button>
            </div>
          )}
          {preview && props.notify ? (
            <div className="wfb-email-preview" data-testid={`${id}-preview-pane`}>
              {props.notify.subject && (
                <div className="wfb-email-subject">{fillVars(props.notify.subject, values)}</div>
              )}
              <iframe
                title={t("wfbPreview")}
                sandbox=""
                srcDoc={`<!doctype html><meta charset="utf-8"><body style="font:14px/1.5 system-ui,sans-serif;margin:12px;color:#1f2328">${fillVars(value, values)}</body>`}
              />
              <p className="wfb-muted">{t("wfbPreviewNote")}</p>
            </div>
          ) : (
            <TextArea
              ref={inputRef}
              id={id}
              data-testid={id}
              rows={5}
              value={value}
              placeholder={def.placeholder}
              onChange={(_, v) => onChange(v)}
              resizeOrientation="vertical"
            />
          )}
          {props.notify && !preview && <VariableChips onInsert={insert} />}
        </Field>
      );
    }
    case "select": {
      const options = def.options?.length ? def.options : (props.options ?? []);
      if (!options.length)
        return (
          <Field {...common}>
            <Suggest id={id} value={value} placeholder={def.placeholder} onChange={onChange} />
          </Field>
        );
      return (
        <Field {...common}>
          <FormSelect id={id} data-testid={id} value={value} onChange={(_, v) => onChange(v)}>
            <FormSelectOption value="" label={t("wfbChoose")} />
            {options.map((o) => (
              <FormSelectOption key={o} value={o} label={o} />
            ))}
            {value && !options.includes(value) && <FormSelectOption value={value} label={value} />}
          </FormSelect>
        </Field>
      );
    }
    case "boolean":
      return (
        <FormGroup fieldId={id}>
          <Checkbox
            id={id}
            data-testid={id}
            label={def.label}
            description={def.help}
            isChecked={value === "true"}
            onChange={(_, c) => onChange(c ? "true" : "")}
          />
        </FormGroup>
      );
    case "number":
      return (
        <Field {...common}>
          <TextInput
            id={id}
            data-testid={id}
            type="number"
            min={0}
            value={value}
            placeholder={def.placeholder}
            onChange={(_, v) => onChange(v)}
          />
        </Field>
      );
    default:
      if (props.notify)
        return (
          <Field {...common}>
            <TextInput
              ref={inputRef}
              id={id}
              data-testid={id}
              value={value}
              placeholder={def.placeholder}
              onChange={(_, v) => onChange(v)}
            />
            <VariableChips onInsert={insert} />
          </Field>
        );
      return (
        <Field {...common}>
          <Suggest
            id={id}
            value={value}
            placeholder={def.placeholder}
            options={def.options ?? props.options}
            onChange={onChange}
          />
        </Field>
      );
  }
}

function Pairs(props: { pairs: KV[]; onChange: (p: KV[]) => void; label: string; required?: boolean }) {
  const { t } = useTranslation();
  const { pairs, onChange } = props;
  return (
    <FormGroup label={props.label} isRequired={props.required} fieldId="wfb-pairs">
      {pairs.map((kv, i) => (
        <div className="wfb-pair" key={i}>
          <TextInput
            aria-label={t("wfbPairName")}
            data-testid={`wfb-pair-key-${i}`}
            placeholder={t("wfbPairNamePlaceholder")}
            value={kv.key}
            onChange={(_, v) => onChange(pairs.map((p, j) => (j === i ? { ...p, key: v } : p)))}
          />
          <TextInput
            aria-label={t("wfbPairValue")}
            data-testid={`wfb-pair-value-${i}`}
            placeholder={t("wfbPairValuePlaceholder")}
            value={kv.value}
            onChange={(_, v) => onChange(pairs.map((p, j) => (j === i ? { ...p, value: v } : p)))}
          />
          <Button
            variant="plain"
            aria-label={t("wfbRemove")}
            onClick={() => onChange(pairs.filter((_, j) => j !== i))}
          >
            <MinusCircleIcon />
          </Button>
        </div>
      ))}
      <Button
        variant="link"
        isInline
        icon={<PlusCircleIcon />}
        data-testid="wfb-pair-add"
        onClick={() => onChange([...pairs, { key: "", value: "" }])}
      >
        {t("wfbAddPair")}
      </Button>
    </FormGroup>
  );
}

function WorkflowForm({ d, set }: { d: WorkflowData; set: (p: Partial<WorkflowData>) => void }) {
  const { t } = useTranslation();
  return (
    <>
      <p className="wfb-muted">{t("wfbWorkflowSettingsHint")}</p>
      <Field id={fieldId("concurrency")} label={t("wfbConcurrency")} help={t("wfbConcurrencyHelp")}>
        <FormSelect
          id={fieldId("concurrency")}
          data-testid={fieldId("concurrency")}
          value={d.concurrency}
          onChange={(_, v) => set({ concurrency: v as WorkflowData["concurrency"] })}
        >
          <FormSelectOption value="none" label={t("wfbConcurrencyNone")} />
          <FormSelectOption value="restart-in-progress" label={t("wfbConcurrencyRestart")} />
          <FormSelectOption value="cancel-in-progress" label={t("wfbConcurrencyCancel")} />
        </FormSelect>
      </Field>
    </>
  );
}

function EventForm(props: {
  d: EventData;
  set: (p: Partial<EventData>) => void;
  catalog: Catalog;
  lookups: Lookups;
}) {
  const { t } = useTranslation();
  const { d, set, catalog } = props;
  const def = catalog.event(d.event);
  return (
    <>
      <Field id={fieldId("event")} label={t("wfbEvent")} help={def?.description}>
        <FormSelect
          id={fieldId("event")}
          data-testid={fieldId("event")}
          value={d.event}
          onChange={(_, v) => set({ event: v })}
        >
          {catalog.events.map((e) => (
            <FormSelectOption key={e.id} value={e.id} label={e.label} />
          ))}
          {!def && <FormSelectOption value={d.event} label={d.event} />}
        </FormSelect>
      </Field>
      {def?.argument ? (
        <Field id={fieldId("event-arg")} label={def.argument.label} required={def.argument.required}>
          <Suggest
            id={fieldId("event-arg")}
            value={d.param}
            placeholder={def.argument.placeholder}
            options={def.argument.lookup ? props.lookups[def.argument.lookup] : undefined}
            onChange={(v) => set({ param: v })}
          />
        </Field>
      ) : (
        <p className="wfb-muted">{t("wfbEventNoArgument")}</p>
      )}
      <p className="wfb-muted">{t("wfbEventOrHint")}</p>
    </>
  );
}

function ScheduleForm({ d, set }: { d: ScheduleData; set: (p: Partial<ScheduleData>) => void }) {
  const { t } = useTranslation();
  return (
    <>
      <Duration
        id={fieldId("schedule-after")}
        label={t("wfbRunEvery")}
        value={d.after}
        onChange={(v) => set({ after: v })}
      />
      <Field id={fieldId("batch-size")} label={t("wfbBatchSize")} help={t("wfbBatchSizeHelp")}>
        <TextInput
          id={fieldId("batch-size")}
          data-testid={fieldId("batch-size")}
          type="number"
          min={1}
          value={d.batchSize}
          onChange={(_, v) => set({ batchSize: v })}
        />
      </Field>
      <p className="wfb-muted">{t("wfbScheduleTickNote")}</p>
    </>
  );
}

function ConditionForm(props: {
  d: ConditionData;
  set: (p: Partial<ConditionData>) => void;
  catalog: Catalog;
  lookups: Lookups;
}) {
  const { t } = useTranslation();
  const { d, set, catalog } = props;
  const first = catalog.conditions[0]?.id ?? "has-role";
  if (d.raw !== null)
    return (
      <>
        <Field id={fieldId("condition-raw")} label={t("wfbExpression")} help={t("wfbExpressionHelp")}>
          <TextArea
            id={fieldId("condition-raw")}
            data-testid={fieldId("condition-raw")}
            rows={3}
            value={d.raw}
            onChange={(_, v) => set({ raw: v })}
          />
        </Field>
        <Button
          variant="link"
          isInline
          onClick={() =>
            set({
              raw: null,
              terms: d.terms.length ? d.terms : [{ fn: first, param: "", negate: false }],
            })
          }
        >
          {t("wfbSwitchToBuilder")}
        </Button>
      </>
    );
  const setTerm = (i: number, p: Partial<ConditionTerm>) =>
    set({ terms: d.terms.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  return (
    <>
      <FormGroup label={t("wfbMatch")} fieldId={fieldId("condition-op")}>
        <ToggleGroup aria-label={t("wfbMatch")}>
          <ToggleGroupItem
            text={t("wfbMatchAll")}
            isSelected={d.op === "and"}
            onChange={() => set({ op: "and" })}
          />
          <ToggleGroupItem
            text={t("wfbMatchAny")}
            isSelected={d.op === "or"}
            onChange={() => set({ op: "or" })}
          />
        </ToggleGroup>
      </FormGroup>
      {d.terms.map((term, i) => {
        const def = catalog.condition(term.fn);
        return (
          <div className="wfb-term" key={i}>
            <div className="wfb-term-row">
              <ToggleGroup isCompact aria-label={t("wfbNegate")}>
                {/* `not` is the expression keyword, so it is not translated */}
                <ToggleGroupItem
                  text="not"
                  isSelected={term.negate}
                  onChange={() => setTerm(i, { negate: !term.negate })}
                />
              </ToggleGroup>
              <FormSelect
                aria-label={t("wfbCondition")}
                data-testid={fieldId(`condition-fn-${i}`)}
                value={term.fn}
                onChange={(_, v) => setTerm(i, { fn: v })}
              >
                {catalog.conditions.map((c) => (
                  <FormSelectOption key={c.id} value={c.id} label={c.label} />
                ))}
                {!def && <FormSelectOption value={term.fn} label={term.fn} />}
              </FormSelect>
              <Button
                variant="plain"
                aria-label={t("wfbRemove")}
                onClick={() => set({ terms: d.terms.filter((_, j) => j !== i) })}
              >
                <MinusCircleIcon />
              </Button>
            </div>
            <Suggest
              id={fieldId(`condition-arg-${i}`)}
              value={term.param}
              placeholder={def?.argument?.placeholder ?? def?.argument?.label}
              options={def?.argument?.lookup ? props.lookups[def.argument.lookup] : undefined}
              onChange={(v) => setTerm(i, { param: v })}
            />
          </div>
        );
      })}
      <Button
        variant="link"
        isInline
        icon={<PlusCircleIcon />}
        onClick={() => set({ terms: [...d.terms, { fn: first, param: "", negate: false }] })}
      >
        {t("wfbAddCondition")}
      </Button>
      <div className="wfb-expr-preview">
        <span className="wfb-label">{t("wfbExpression")}</span>
        <code>{conditionExpr(d) || t("wfbEmpty")}</code>
      </div>
      <Button variant="link" isInline onClick={() => set({ raw: conditionExpr(d) })}>
        {t("wfbEditAsExpression")}
      </Button>
    </>
  );
}

function StepForm(props: {
  d: StepData;
  set: (p: Partial<StepData>) => void;
  catalog: Catalog;
  lookups: Lookups;
  realm?: string;
  timing?: InspectorTiming;
}) {
  const { t } = useTranslation();
  const { d, set, catalog } = props;
  const def = catalog.step(d.uses);
  const hasKv = def?.params.some((p) => p.type === "kv");
  const isNotify = d.uses === "notify-user";
  return (
    <>
      <Field id={fieldId("uses")} label={t("wfbStepUses")} help={def?.description}>
        <FormSelect
          id={fieldId("uses")}
          data-testid={fieldId("uses")}
          value={d.uses}
          onChange={(_, v) => {
            const nd = catalog.step(v);
            const params: Record<string, string> = {};
            nd?.params.forEach((p) => {
              if (p.type !== "kv") params[p.key] = d.params[p.key] ?? (p.key === "position" ? "0" : "");
            });
            set({
              uses: v,
              params,
              pairs: nd?.params.some((p) => p.type === "kv")
                ? d.pairs.length
                  ? d.pairs
                  : [{ key: "", value: "" }]
                : nd?.known
                  ? []
                  : d.pairs,
            });
          }}
        >
          {STEP_GROUPS.map(([category, key]) => {
            const steps = catalog.steps.filter((s) => s.category === category);
            return steps.length ? (
              <FormSelectOptionGroup key={category} label={t(key)}>
                {steps.map((s) => (
                  <FormSelectOption key={s.id} value={s.id} label={s.label} />
                ))}
              </FormSelectOptionGroup>
            ) : null;
          })}
          {!def && <FormSelectOption value={d.uses} label={d.uses} />}
        </FormSelect>
      </Field>
      <Duration
        id={fieldId("after")}
        label={t("wfbWaitBefore")}
        allowEmpty
        value={d.after}
        timing={props.timing}
        onChange={(v) => set({ after: v })}
        help={t("wfbWaitBeforeHelp")}
      />
      {def?.params.map((p) =>
        p.type === "kv" ? (
          <Pairs
            key={p.key}
            label={p.label}
            required={p.required}
            pairs={d.pairs}
            onChange={(pairs) => set({ pairs })}
          />
        ) : (
          <ParamField
            key={p.key}
            def={p}
            options={p.lookup ? props.lookups[p.lookup] : undefined}
            notify={
              isNotify && (p.key === "message" || p.key === "subject")
                ? { realm: props.realm, nextDays: props.timing?.nextDays, subject: d.params.subject }
                : undefined
            }
            value={d.params[p.key] ?? ""}
            onChange={(v) => set({ params: { ...d.params, [p.key]: v } })}
          />
        ),
      )}
      {(!def || !def.known || (!hasKv && d.pairs.length > 0)) && (
        <Pairs label={t("wfbOtherParams")} pairs={d.pairs} onChange={(pairs) => set({ pairs })} />
      )}
      {def?.note && <p className="wfb-note">{def.note}</p>}
      {def?.known && def.params.length === 0 && <p className="wfb-muted">{t("wfbNoParams")}</p>}
    </>
  );
}

const TITLES: Record<AnyData["kind"], string> = {
  workflow: "wfbTitleWorkflow",
  event: "wfbTitleEvent",
  schedule: "wfbTitleSchedule",
  condition: "wfbTitleCondition",
  step: "wfbTitleStep",
};

export function Inspector(props: Props) {
  const { t } = useTranslation();
  const { node, onChange, catalog, lookups } = props;
  const d = node.data;
  const set = (p: Partial<AnyData>) => onChange({ ...d, ...p } as AnyData);
  return (
    <div
      className={`wfb-inspector ${props.expanded ? "is-expanded" : ""}`}
      data-testid="wfb-inspector"
      role="dialog"
      aria-label={t(TITLES[d.kind])}
      style={props.style}
    >
      <div className="wfb-inspector-head">
        <strong>
          {t(TITLES[d.kind])}
          {props.stepIndex !== undefined && (
            <span className="wfb-muted"> · {t("wfbStepN", { index: props.stepIndex })}</span>
          )}
        </strong>
        <span className="wfb-inspector-head-actions">
          <Button
            variant="plain"
            aria-label={props.expanded ? t("wfbShrink") : t("wfbExpand")}
            title={props.expanded ? t("wfbShrink") : t("wfbExpand")}
            data-testid="wfb-inspector-expand"
            onClick={props.onToggleExpanded}
          >
            {props.expanded ? <CompressIcon /> : <ExpandIcon />}
          </Button>
          <Button
            variant="plain"
            aria-label={t("wfbCloseEsc")}
            title={t("wfbCloseEsc")}
            data-testid="wfb-inspector-close"
            onClick={props.onClose}
          >
            <TimesIcon />
          </Button>
        </span>
      </div>
      <div className="wfb-inspector-body pf-v5-c-form">
        {d.kind === "workflow" && <WorkflowForm d={d} set={set} />}
        {d.kind === "event" && <EventForm d={d} set={set} catalog={catalog} lookups={lookups} />}
        {d.kind === "schedule" && <ScheduleForm d={d} set={set} />}
        {d.kind === "condition" && <ConditionForm d={d} set={set} catalog={catalog} lookups={lookups} />}
        {d.kind === "step" && (
          <StepForm
            d={d}
            set={set}
            catalog={catalog}
            lookups={lookups}
            realm={props.realm}
            timing={props.timing}
          />
        )}
      </div>
      {d.kind !== "workflow" && (
        <div className="wfb-inspector-foot">
          {props.stepIndex !== undefined && (
            <>
              <Button
                variant="secondary"
                size="sm"
                icon={<ArrowUpIcon />}
                isDisabled={props.stepIndex === 0}
                onClick={() => props.onMove(-1)}
              >
                {t("wfbUp")}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon={<ArrowDownIcon />}
                isDisabled={props.stepIndex >= props.stepCount - 1}
                onClick={() => props.onMove(1)}
              >
                {t("wfbDown")}
              </Button>
            </>
          )}
          <Button
            variant="secondary"
            isDanger
            size="sm"
            icon={<TrashIcon />}
            data-testid="wfb-delete-node"
            onClick={props.onDelete}
          >
            {t("wfbDelete")}
          </Button>
        </div>
      )}
    </div>
  );
}
