import type { CSSProperties, ReactNode } from "react";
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
  Tooltip,
  ToggleGroupItem,
} from "@patternfly/react-core";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CompressIcon,
  ExpandIcon,
  MinusCircleIcon,
  OutlinedQuestionCircleIcon,
  PlusCircleIcon,
  TimesIcon,
  TrashIcon,
} from "@patternfly/react-icons";
import {
  DURATION_PRESETS,
  DURATION_RE,
  type Catalog,
  type Lookup,
  type ParamDef,
  type StepCategory,
} from "./catalog";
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

export type Lookups = Partial<Record<Lookup, string[]>>;

interface Props {
  node: WfNode;
  catalog: Catalog;
  lookups: Lookups;
  stepIndex: number | undefined;
  stepCount: number;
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
              aria-label={`More about ${props.label}`}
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
}) {
  const bad = props.value.trim() !== "" && !DURATION_RE.test(props.value.trim());
  return (
    <Field
      id={props.id}
      label={props.label}
      help={props.help}
      error={
        bad
          ? "Use a number with ms, s, m, h or d, or an ISO-8601 duration such as P1DT2H."
          : undefined
      }
    >
      <TextInput
        id={props.id}
        data-testid={props.id}
        value={props.value}
        validated={bad ? "error" : "default"}
        placeholder={props.allowEmpty ? "run immediately" : "30d"}
        onChange={(_, v) => props.onChange(v)}
      />
      <div className="wfb-presets">
        {props.allowEmpty && (
          <Button
            variant={props.value === "" ? "primary" : "tertiary"}
            size="sm"
            onClick={() => props.onChange("")}
          >
            now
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
    </Field>
  );
}

function ParamField(props: {
  def: ParamDef;
  value: string;
  options?: string[];
  onChange: (v: string) => void;
}) {
  const { def, value, onChange } = props;
  const id = fieldId(`param-${def.key}`);
  const common = { id, label: def.label, required: def.required, help: def.help };
  switch (def.type) {
    case "textarea":
      return (
        <Field {...common}>
          <TextArea
            id={id}
            data-testid={id}
            rows={5}
            value={value}
            placeholder={def.placeholder}
            onChange={(_, v) => onChange(v)}
            resizeOrientation="vertical"
          />
        </Field>
      );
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
          <FormSelect
            id={id}
            data-testid={id}
            value={value}
            onChange={(_, v) => onChange(v)}
          >
            <FormSelectOption value="" label="Choose…" />
            {options.map((o) => (
              <FormSelectOption key={o} value={o} label={o} />
            ))}
            {value && !options.includes(value) && (
              <FormSelectOption value={value} label={value} />
            )}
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
  const { pairs, onChange } = props;
  return (
    <FormGroup label={props.label} isRequired={props.required} fieldId="wfb-pairs">
      {pairs.map((kv, i) => (
        <div className="wfb-pair" key={i}>
          <TextInput
            aria-label="Name"
            data-testid={`wfb-pair-key-${i}`}
            placeholder="name"
            value={kv.key}
            onChange={(_, v) => onChange(pairs.map((p, j) => (j === i ? { ...p, key: v } : p)))}
          />
          <TextInput
            aria-label="Value"
            data-testid={`wfb-pair-value-${i}`}
            placeholder="value"
            value={kv.value}
            onChange={(_, v) => onChange(pairs.map((p, j) => (j === i ? { ...p, value: v } : p)))}
          />
          <Button
            variant="plain"
            aria-label="Remove"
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
        Add a pair
      </Button>
    </FormGroup>
  );
}

function WorkflowForm({ d, set }: { d: WorkflowData; set: (p: Partial<WorkflowData>) => void }) {
  return (
    <>
      <Field id={fieldId("name")} label="Name" required help="Unique within the realm.">
        <TextInput
          id={fieldId("name")}
          data-testid={fieldId("name")}
          value={d.name}
          onChange={(_, v) => set({ name: v })}
        />
      </Field>
      <FormGroup fieldId={fieldId("enabled")}>
        <Checkbox
          id={fieldId("enabled")}
          data-testid={fieldId("enabled")}
          label="Enabled"
          isChecked={d.enabled}
          onChange={(_, c) => set({ enabled: c })}
        />
      </FormGroup>
      <Field
        id={fieldId("concurrency")}
        label="Concurrency"
        help="What happens when the trigger fires again while an execution for the same resource is active."
      >
        <FormSelect
          id={fieldId("concurrency")}
          data-testid={fieldId("concurrency")}
          value={d.concurrency}
          onChange={(_, v) => set({ concurrency: v as WorkflowData["concurrency"] })}
        >
          <FormSelectOption value="none" label="Default: ignore the new event" />
          <FormSelectOption value="restart-in-progress" label="restart-in-progress" />
          <FormSelectOption value="cancel-in-progress" label="cancel-in-progress" />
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
  const { d, set, catalog } = props;
  const def = catalog.event(d.event);
  return (
    <>
      <Field id={fieldId("event")} label="Event" help={def?.description}>
        <FormSelect
          id={fieldId("event")}
          data-testid={fieldId("event")}
          value={d.event}
          onChange={(_, v) => set({ event: v })}
        >
          {catalog.events.map((e) => (
            <FormSelectOption key={e.id} value={e.id} label={e.id} />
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
        <p className="wfb-muted">This event takes no argument.</p>
      )}
      <p className="wfb-muted">
        Connect several triggers to the workflow node to combine them with <code>or</code>.
      </p>
    </>
  );
}

function ScheduleForm({ d, set }: { d: ScheduleData; set: (p: Partial<ScheduleData>) => void }) {
  return (
    <>
      <Duration
        id={fieldId("schedule-after")}
        label="Run every (after)"
        value={d.after}
        onChange={(v) => set({ after: v })}
      />
      <Field id={fieldId("batch-size")} label="Batch size" help="The most resources started per sweep.">
        <TextInput
          id={fieldId("batch-size")}
          data-testid={fieldId("batch-size")}
          type="number"
          min={1}
          value={d.batchSize}
          onChange={(_, v) => set({ batchSize: v })}
        />
      </Field>
      <p className="wfb-muted">Sweeps still wait for the server's step runner, every 12 hours by default.</p>
    </>
  );
}

function ConditionForm(props: {
  d: ConditionData;
  set: (p: Partial<ConditionData>) => void;
  catalog: Catalog;
  lookups: Lookups;
}) {
  const { d, set, catalog } = props;
  const first = catalog.conditions[0]?.id ?? "has-role";
  if (d.raw !== null)
    return (
      <>
        <Field
          id={fieldId("condition-raw")}
          label="Expression"
          help="Functions combined with and, or, not and parentheses."
        >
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
          Switch to the builder (discards this expression)
        </Button>
      </>
    );
  const setTerm = (i: number, p: Partial<ConditionTerm>) =>
    set({ terms: d.terms.map((t, j) => (j === i ? { ...t, ...p } : t)) });
  return (
    <>
      <FormGroup label="Match" fieldId={fieldId("condition-op")}>
        <ToggleGroup aria-label="Match">
          <ToggleGroupItem
            text="all (and)"
            isSelected={d.op === "and"}
            onChange={() => set({ op: "and" })}
          />
          <ToggleGroupItem
            text="any (or)"
            isSelected={d.op === "or"}
            onChange={() => set({ op: "or" })}
          />
        </ToggleGroup>
      </FormGroup>
      {d.terms.map((t, i) => {
        const def = catalog.condition(t.fn);
        return (
          <div className="wfb-term" key={i}>
            <div className="wfb-term-row">
              <ToggleGroup isCompact aria-label="Negate">
                <ToggleGroupItem
                  text="not"
                  isSelected={t.negate}
                  onChange={() => setTerm(i, { negate: !t.negate })}
                />
              </ToggleGroup>
              <FormSelect
                aria-label="Condition"
                data-testid={fieldId(`condition-fn-${i}`)}
                value={t.fn}
                onChange={(_, v) => setTerm(i, { fn: v })}
              >
                {catalog.conditions.map((c) => (
                  <FormSelectOption key={c.id} value={c.id} label={c.id} />
                ))}
                {!def && <FormSelectOption value={t.fn} label={t.fn} />}
              </FormSelect>
              <Button
                variant="plain"
                aria-label="Remove"
                onClick={() => set({ terms: d.terms.filter((_, j) => j !== i) })}
              >
                <MinusCircleIcon />
              </Button>
            </div>
            <Suggest
              id={fieldId(`condition-arg-${i}`)}
              value={t.param}
              placeholder={def?.argument?.placeholder}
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
        Add a condition
      </Button>
      <div className="wfb-expr-preview">
        <span className="wfb-label">Expression</span>
        <code>{conditionExpr(d) || "(empty)"}</code>
      </div>
      <Button variant="link" isInline onClick={() => set({ raw: conditionExpr(d) })}>
        Edit as an expression
      </Button>
    </>
  );
}

const GROUPS: { category: StepCategory; label: string }[] = [
  { category: "user", label: "User" },
  { category: "client", label: "Client" },
  { category: "flow", label: "Flow control" },
];

function StepForm(props: {
  d: StepData;
  set: (p: Partial<StepData>) => void;
  catalog: Catalog;
  lookups: Lookups;
}) {
  const { d, set, catalog } = props;
  const def = catalog.step(d.uses);
  const hasKv = def?.params.some((p) => p.type === "kv");
  return (
    <>
      <Field id={fieldId("uses")} label="Step (uses)" help={def?.description}>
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
          {GROUPS.map((g) => {
            const steps = catalog.steps.filter((s) => s.category === g.category);
            return steps.length ? (
              <FormSelectOptionGroup key={g.category} label={g.label}>
                {steps.map((s) => (
                  <FormSelectOption key={s.id} value={s.id} label={s.id} />
                ))}
              </FormSelectOptionGroup>
            ) : null;
          })}
          {!def && <FormSelectOption value={d.uses} label={d.uses} />}
        </FormSelect>
      </Field>
      <Duration
        id={fieldId("after")}
        label="Wait before running (after)"
        allowEmpty
        value={d.after}
        onChange={(v) => set({ after: v })}
        help="Counted from when the previous step ran. The step runs at the first step-runner tick after this delay."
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
            value={d.params[p.key] ?? ""}
            onChange={(v) => set({ params: { ...d.params, [p.key]: v } })}
          />
        ),
      )}
      {(!def || !def.known || (!hasKv && d.pairs.length > 0)) && (
        <Pairs label="Other parameters (with)" pairs={d.pairs} onChange={(pairs) => set({ pairs })} />
      )}
      {def?.note && <p className="wfb-note">{def.note}</p>}
      {def?.known && def.params.length === 0 && (
        <p className="wfb-muted">This step takes no parameters.</p>
      )}
    </>
  );
}

const TITLES: Record<AnyData["kind"], string> = {
  workflow: "Workflow settings",
  event: "Event trigger (on)",
  schedule: "Schedule trigger",
  condition: "Condition (if)",
  step: "Step",
};

export function Inspector(props: Props) {
  const { node, onChange, catalog, lookups } = props;
  const d = node.data;
  const set = (p: Partial<AnyData>) => onChange({ ...d, ...p } as AnyData);
  return (
    <div
      className={`wfb-inspector ${props.expanded ? "is-expanded" : ""}`}
      data-testid="wfb-inspector"
      style={props.style}
    >
      <div className="wfb-inspector-head">
        <strong>
          {TITLES[d.kind]}
          {props.stepIndex !== undefined && <span className="wfb-muted"> · step {props.stepIndex}</span>}
        </strong>
        <span className="wfb-inspector-head-actions">
          <Button
            variant="plain"
            aria-label={props.expanded ? "Shrink" : "Expand"}
            title={props.expanded ? "Shrink" : "Expand"}
            data-testid="wfb-inspector-expand"
            onClick={props.onToggleExpanded}
          >
            {props.expanded ? <CompressIcon /> : <ExpandIcon />}
          </Button>
          <Button variant="plain" aria-label="Close" onClick={props.onClose}>
            <TimesIcon />
          </Button>
        </span>
      </div>
      <div className="wfb-inspector-body pf-v5-c-form">
        {d.kind === "workflow" && <WorkflowForm d={d} set={set} />}
        {d.kind === "event" && <EventForm d={d} set={set} catalog={catalog} lookups={lookups} />}
        {d.kind === "schedule" && <ScheduleForm d={d} set={set} />}
        {d.kind === "condition" && (
          <ConditionForm d={d} set={set} catalog={catalog} lookups={lookups} />
        )}
        {d.kind === "step" && <StepForm d={d} set={set} catalog={catalog} lookups={lookups} />}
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
                Up
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon={<ArrowDownIcon />}
                isDisabled={props.stepIndex >= props.stepCount - 1}
                onClick={() => props.onMove(1)}
              >
                Down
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
            Delete
          </Button>
        </div>
      )}
    </div>
  );
}
