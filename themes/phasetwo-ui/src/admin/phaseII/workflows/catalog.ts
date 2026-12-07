/**
 * The building blocks of a workflow definition: events (on), conditions (if) and steps.
 *
 * They come from this extension's `GET /admin/realms/{realm}/workflow-catalog`, which lists the
 * providers the server actually has, with their resource types and the arguments and `with:`
 * keys they take. When that endpoint is not available (the keycloak-themes jar is not deployed)
 * the catalog falls back to the provider ids in serverinfo, which edits every argument and
 * `with:` block as free text.
 */

export type ParamType =
  | "text"
  | "textarea"
  | "select"
  | "list"
  | "number"
  | "boolean"
  | "kv";

export type Lookup = "role" | "group" | "idp" | "client" | "required-action";

/** Names in the realm, offered as suggestions and used to flag references that do not exist. */
export type Lookups = Partial<Record<Lookup, string[]>>;

export interface Argument {
  label: string;
  placeholder?: string;
  required: boolean;
  lookup?: Lookup;
}

export interface EventDef {
  id: string;
  label: string;
  description?: string;
  resourceType?: string;
  argument?: Argument;
  known: boolean;
}

export type ConditionDef = EventDef;

export interface ParamDef {
  key: string;
  label: string;
  type: ParamType;
  required: boolean;
  placeholder?: string;
  help?: string;
  options?: string[];
  lookup?: Lookup;
}

export type StepCategory = "user" | "client" | "flow";

export interface StepDef {
  id: string;
  label: string;
  description?: string;
  resourceTypes: string[];
  category: StepCategory;
  tone?: "danger" | "notify" | "flow";
  params: ParamDef[];
  note?: string;
  known: boolean;
}

export interface CatalogData {
  events: EventDef[];
  conditions: ConditionDef[];
  steps: StepDef[];
  requiredActions: string[];
}

export interface Catalog extends CatalogData {
  /** "server" when it came from the workflow-catalog endpoint, "serverinfo" for the fallback. */
  source: "server" | "serverinfo";
  event: (id: string) => EventDef | undefined;
  condition: (id: string) => ConditionDef | undefined;
  step: (id: string) => StepDef | undefined;
}

export function makeCatalog(
  data: CatalogData,
  source: Catalog["source"],
): Catalog {
  const events = new Map(data.events.map((e) => [e.id, e]));
  const conditions = new Map(data.conditions.map((c) => [c.id, c]));
  const steps = new Map(data.steps.map((s) => [s.id, s]));
  return {
    ...data,
    source,
    event: (id) => events.get(id),
    condition: (id) => conditions.get(id),
    step: (id) => steps.get(id),
  };
}

/** serverinfo `.providers[spi].providers` keys, plus the step help texts from componentTypes. */
export interface ServerInfoLike {
  providers?: Record<string, { providers?: Record<string, unknown> }>;
  componentTypes?: Record<string, { id: string; helpText?: string }[]>;
}

const STEP_COMPONENT_TYPE = "org.keycloak.models.workflow.WorkflowStepProvider";

export function catalogFromServerInfo(info: ServerInfoLike): Catalog {
  const ids = (spi: string) =>
    Object.keys(info.providers?.[spi]?.providers ?? {}).sort();
  const help = new Map(
    (info.componentTypes?.[STEP_COMPONENT_TYPE] ?? []).map((c) => [
      c.id,
      c.helpText,
    ]),
  );
  const free: Argument = { label: "Argument", required: false };
  return makeCatalog(
    {
      events: ids("workflow-event").map((id) => ({
        id,
        label: id,
        resourceType: id.startsWith("client-") ? "CLIENTS" : "USERS",
        argument: free,
        known: false,
      })),
      conditions: ids("workflow-condition").map((id) => ({
        id,
        label: id,
        resourceType: "USERS",
        argument: free,
        known: false,
      })),
      steps: ids("workflow-step").map((id) => ({
        id,
        label: id,
        description: help.get(id),
        resourceTypes: id.endsWith("-client") ? ["CLIENTS"] : ["USERS"],
        category:
          id === "restart" ? "flow" : id.endsWith("-client") ? "client" : "user",
        params:
          id === "restart"
            ? [
                {
                  key: "position",
                  label: "Restart at step",
                  type: "number",
                  required: true,
                  placeholder: "0",
                },
              ]
            : [],
        known: false,
      })),
      requiredActions: [],
    },
    "serverinfo",
  );
}

/** Steps whose effect grants access, used by the has-user-attribute check. */
export const PRIVILEGED_STEPS = [
  "grant-role",
  "join-group",
  "remove-required-action",
];

/** A number with an optional ms/s/m/h/d unit, or an ISO-8601 duration. */
export const DURATION_RE =
  /^(\d+(ms|s|m|h|d)?|P(?!$)(\d+Y)?(\d+M)?(\d+W)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+(\.\d+)?S)?)?)$/;

export const DURATION_PRESETS = ["5m", "1h", "1d", "7d", "30d", "90d"];

export const resourceLabel = (resourceType?: string) =>
  resourceType === "CLIENTS" ? "client" : "user";
