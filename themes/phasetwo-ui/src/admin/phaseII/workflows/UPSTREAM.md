# Workflow builder: upstream and follow-up tracker

What it would take to offer the visual workflow builder to Keycloak upstream, and the runtime features we looked at but did not build. Keep this current as items move.

## Before an upstream PR

### 1. The catalog endpoint belongs in Keycloak core

The builder reads block descriptions (label, description, resource type, parameters, lookups, notes) from this extension's `GET /admin/realms/{realm}/workflow-catalog` (`src/main/java/io/phasetwo/keycloak/themes/resource/workflow/`). Upstream would expect this in core: either the workflow provider factories describe their parameters (the way `ConfiguredProvider.getConfigProperties()` does for authenticators) and `serverinfo` exposes it, or a `GET /workflows/catalog` on the existing `WorkflowsResource`.

- The UI already falls back to `serverinfo` (provider ids only, free-text parameters) when the endpoint is missing, so the frontend PR can land before or after the server one.
- It implements the internal `admin-realm-restapi-extension` SPI, so Keycloak logs KC-SERVICES0047 at startup. That is fine for us and moot upstream.
- Effort: medium to large (a Java change across the step, condition and event provider factories, plus tests in `tests/base/.../workflow`).

### 2. Dependencies and PatternFly

The admin console bundle gains `reactflow` (with `@reactflow/*`). Upstream maintainers watch bundle size, so measure the delta and consider lazy-loading the builder route.

- The builder does its own layout (`layout()` in `model.ts`), so it needs no graph-layout library. The theme's `@dagrejs/dagre` dependency predates the builder and is not used by it.
- A few controls are custom rather than PatternFly: the palette search box, the YAML editor overlay, the insert menu and the timeline. Upstream will likely ask for PatternFly equivalents (`SearchInput`, `CodeEditor`, `Menu`, `ProgressStepper` or `DataList`).
- Effort: small to assess, medium to replace the custom controls.

### 3. Accessibility

- Done: every action has a keyboard path outside the canvas (palette buttons, the insert menu with arrow keys and Enter, Up/Down in the inspector, Esc to close, undo/redo shortcuts). The checks panel is a polite live region, and the inspector is a labelled dialog.
- Missing: canvas cards are reachable with Tab (React Flow makes nodes focusable) but announce no role or summary; drag-to-reorder has no keyboard equivalent on the canvas itself (Up/Down covers it); the "+" buttons on arrows are icon-only with a label, but small (22px) targets; the email preview iframe is sandboxed with no title text beyond "Preview".
- Upstream review will ask for an axe run with no violations and screen-reader verification of the add, reorder and delete flows.
- Effort: medium.

### 4. Translations

Done in this theme: every builder string and every catalog label, description and parameter help text is a message key (`wfb*`) in `src/admin/i18n/messages_en_override.properties`, translated into every locale that has an override file. Locales without one (hy, id, sv, uk, vi) fall back to English. Upstream, these keys would move to `js/apps/admin-ui/maven-resources/theme/keycloak.v2/admin/messages/messages_en.properties`, and catalog text would come from the providers' own message keys.

## Runtime features we looked at

Research against the Keycloak source (Aug 2026) and a 26.8.2 server.

**Status (2026-12-07): maybe, not planned.** The dry run and the in-flight list below were reviewed after #141 and parked. Revisit when a customer asks to test a workflow before enabling it, or to see who is mid-workflow.

### Dry run against a user (maybe): feasible as an extension (about 1–2 days)

No API evaluates a workflow without running it. `POST /workflows/{id}/activate/{type}/{resourceId}` checks `if:` and then really runs or schedules it.

The pieces are public, so an `AdminRealmResourceProvider` in this JAR can do it:

- `EvaluatorUtils.createEvaluatorContext` with `ConditionEvaluator` evaluate `if:` for a given user. Our own `WorkflowExecutionContext` implementation supplies the resource. Keycloak's `EventBasedWorkflow` does the same, but it is package-private.
- `EventEvaluator` with `AdhocWorkflowEvent` can test `on:`.
- The projected schedule ("which step runs when") is the same arithmetic as `DefaultWorkflowProvider.getScheduledWorkflowsByResource`.
- The four built-in conditions are read-only. The one side effect is that `getUserById` can import a user from LDAP federation.

### Who is in a workflow right now (maybe): partly exposed; feasible as an extension

Keycloak stores one row per resource per workflow in `WORKFLOW_STATE` (`EXECUTION_ID`, `RESOURCE_ID`, `WORKFLOW_ID`, `SCHEDULED_STEP_ID`, `SCHEDULED_STEP_TIMESTAMP`), deleted when the run completes. The admin API only answers per resource: `GET /workflows/scheduled/{resourceId}` returns each step as COMPLETED or PENDING with a projected `scheduled-at`.

- A list of everyone in a workflow, with their current step and next run, can be built on the public `WorkflowStateProvider` SPI (`getScheduledStepsByWorkflow`). That SPI does not paginate, so large realms need a JPA query against `WorkflowStateEntity`.
- History (who completed or was cancelled) needs an event listener on the `WorkflowProviderEvent` subtypes, because the state rows are deleted.

### Editing a running workflow: documented, not something to build

Behavior of 26.8:

- **No resources in flight:** a PUT replaces the definition entirely.
- **While resources are in flight:** Keycloak rejects (400) changes to `on`, or to the number, order or kind of steps. Name, `if`, `enabled`, concurrency, and each step's `with` and `after` can still change.
  - A changed `after` applies only to steps scheduled afterwards. Rows already waiting keep their time.
  - A changed `if` is re-checked at each runner tick, and resources that no longer match are cancelled.
  - To restructure the steps, create a new workflow, move the in-flight resources with `POST /workflows/migrate?from={stepId}&to={stepId}`, then delete the old one.
- **Disabling** pauses: the state is kept, and overdue steps run at the next tick after re-enabling.
- **Deleting** removes all state without per-resource events.
- **Runner timing:** delayed steps run at the step runner's tick, every 12 hours by default. Change it with `--spi-events-listener--workflow-event-listener--step-runner-task-interval`, and anchor it to a time of day with `...-step-runner-task-start-time=HH:mm`.

The review dialog and the page description already tell the admin about the restructure rule. A guided "restructure with migration" flow would be the next step if customers hit it.
