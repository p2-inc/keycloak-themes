/**
 * This file has been claimed for ownership from @keycloakify/keycloak-admin-ui version 260700.0.3.
 * To relinquish ownership and restore this file to its original content, run the following command:
 *
 * $ npx keycloakify own --path "admin/workflows/WorkflowDetailForm.tsx" --revert
 *
 * Phase Two: the YAML text area is replaced by the visual workflow builder in
 * ../phaseII/workflows, which shows the canvas and the YAML it produces side by side. Creating
 * and saving still go through the stock admin REST endpoints (POST as YAML, PUT as JSON).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActionGroup,
  AlertVariant,
  Bullseye,
  Button,
  Modal,
  ModalVariant,
  PageSection,
  Spinner,
  Tooltip,
} from "@patternfly/react-core";
import { useTranslation } from "react-i18next";
import { Link, useBlocker, useNavigate } from "react-router-dom";
import yaml from "yaml";
import { useAdminClient } from "../admin-client";
import { useAlerts, useFetch } from "../../shared/keycloak-ui-shared";
import { useRealm } from "../context/realm-context/RealmContext";
import { useAccess } from "../context/access/Access";
import { toWorkflows } from "./routes/Workflows";
import { useParams } from "../utils/useParams";
import { type WorkflowDetailParams, toWorkflowDetail } from "./routes/WorkflowDetail";
import { ViewHeader } from "../components/view-header/ViewHeader";
import {
  WorkflowBuilder,
  type WorkflowGraph,
} from "../phaseII/workflows/WorkflowBuilder";
import { useWorkflowCatalog } from "../phaseII/workflows/useWorkflowCatalog";
import { emptyWorkflow, parseWorkflow, type YamlResult } from "../phaseII/workflows/model";
import { lineDiff } from "../phaseII/workflows/diff";

export default function WorkflowDetailForm() {
  const { adminClient } = useAdminClient();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { realm } = useRealm();
  const { hasAccess } = useAccess();
  const { addAlert, addError } = useAlerts();
  const { mode, id } = useParams<WorkflowDetailParams>();
  const { catalog, lookups } = useWorkflowCatalog(realm);
  const readOnly = !hasAccess("manage-realm");

  const [workflow, setWorkflow] = useState<Record<string, unknown> | null>();
  const [initial, setInitial] = useState<{ graph: WorkflowGraph; key: number }>();
  const [current, setCurrent] = useState<YamlResult>();
  const [savedYaml, setSavedYaml] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const loads = useRef(0);
  const leaving = useRef(false);

  useFetch(
    async () => {
      if (mode === "create") return null;
      return (await adminClient.workflows.findOne({
        id: id!,
        includeId: false,
      })) as Record<string, unknown> | undefined;
    },
    (wf) => {
      if (wf === undefined) {
        addError("workflowUpdateError", new Error(t("notFound")));
        setWorkflow(null);
        return;
      }
      if (wf && mode === "copy") {
        setWorkflow({ ...wf, name: t("copyOf", { name: wf.name }) });
        return;
      }
      setWorkflow(wf);
    },
    [mode, id],
  );

  // build the canvas once both the catalog and the workflow have loaded
  if (catalog && workflow !== undefined && !initial) {
    let graph: WorkflowGraph = emptyWorkflow();
    if (workflow) {
      try {
        graph = parseWorkflow(workflow, catalog);
      } catch (error) {
        addError("workflowUpdateError", error);
      }
    }
    setInitial({ graph, key: ++loads.current });
  }

  const onChange = useCallback((result: YamlResult) => {
    setCurrent(result);
    // the first result is what was loaded: later ones are edits
    setSavedYaml((s) => (s === undefined ? result.yaml : s));
  }, []);

  const dirty = !readOnly && !!current && savedYaml !== undefined && current.yaml !== savedYaml;
  const errors = current?.issues.filter((i) => i.level === "error").length ?? 0;

  // Leaving with unsaved changes asks first: in-app navigation through the router's blocker,
  // reloads and closing the tab through the browser's own prompt.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const save = async () => {
    if (!current) return;
    setSaving(true);
    try {
      if (mode === "update") {
        const json = yaml.parse(current.yaml) as Record<string, unknown>;
        if (!json?.name) throw new Error(t("workflowNameRequired"));
        await adminClient.workflows.update({ id: id! }, json);
        setSavedYaml(current.yaml);
        addAlert(t("workflowUpdated"), AlertVariant.success);
      } else {
        await adminClient.workflows.createAsYaml({ realm, yaml: current.yaml });
        addAlert(t("workflowCreated"), AlertVariant.success);
        leaving.current = true;
        navigate(toWorkflows({ realm }));
      }
    } catch (error) {
      addError(mode === "update" ? "workflowUpdateError" : "workflowCreateError", error);
    } finally {
      setSaving(false);
      setReviewing(false);
    }
  };

  const titlekeyMap: Record<WorkflowDetailParams["mode"], string> = {
    copy: "copyWorkflow",
    create: "createWorkflow",
    update: "updateWorkflow",
  };

  const subkeyMap: Record<WorkflowDetailParams["mode"], string> = {
    copy: "copyWorkflowDetails",
    create: "createWorkflowDetails",
    update: "updateWorkflowDetails",
  };

  const blockedReason = !current
    ? undefined
    : errors > 0
      ? t("wfbFixErrorsFirst", { count: errors })
      : mode !== "copy" && !dirty
        ? t("wfbNoChanges")
        : undefined;

  const saveButton = (
    <Button
      data-testid="save"
      onClick={() => (mode === "update" ? setReviewing(true) : save())}
      isLoading={saving}
      isAriaDisabled={saving || !current || !!blockedReason}
    >
      {mode === "update" ? t("wfbReviewAndSave") : t("create")}
    </Button>
  );

  return (
    <>
      <ViewHeader titleKey={titlekeyMap[mode]} subKey={subkeyMap[mode]} />
      <PageSection variant="light" className="wfb-page">
        {initial && catalog ? (
          <WorkflowBuilder
            key={initial.key}
            catalog={catalog}
            lookups={lookups}
            initial={initial.graph}
            readOnly={readOnly}
            allowExamples={mode !== "update"}
            realm={realm}
            onChange={onChange}
          />
        ) : (
          <Bullseye className="pf-v5-u-p-2xl">
            <Spinner aria-label={t("loading")} />
          </Bullseye>
        )}
      </PageSection>
      <div className="wfb-actionbar">
        <ActionGroup>
          {!readOnly &&
            (blockedReason && !saving ? (
              <Tooltip content={blockedReason}>{saveButton}</Tooltip>
            ) : (
              saveButton
            ))}
          {mode === "update" && (
            <Button
              data-testid="copy"
              variant="link"
              component={(props) => (
                <Link {...props} to={toWorkflowDetail({ realm, mode: "copy", id: id! })} />
              )}
            >
              {t("copy")}
            </Button>
          )}
          <Button
            data-testid="cancel"
            variant="link"
            component={(props) => <Link {...props} to={toWorkflows({ realm })} />}
          >
            {t("cancel")}
          </Button>
          {dirty && (
            <span className="wfb-unsaved" data-testid="wfb-unsaved">
              {t("wfbUnsavedChanges")}
            </span>
          )}
        </ActionGroup>
      </div>

      <Modal
        variant={ModalVariant.medium}
        title={t("wfbReviewTitle")}
        isOpen={reviewing}
        onClose={() => setReviewing(false)}
        actions={[
          <Button key="save" data-testid="wfb-confirm-save" isLoading={saving} onClick={save}>
            {t("save")}
          </Button>,
          <Button key="cancel" variant="link" onClick={() => setReviewing(false)}>
            {t("cancel")}
          </Button>,
        ]}
      >
        <p className="pf-v5-u-mb-sm">{t("wfbReviewText")}</p>
        <pre className="wfb-diff" data-testid="wfb-diff">
          {lineDiff(savedYaml ?? "", current?.yaml ?? "").map((l, i) => (
            <div key={i} className={`wfb-diff-${l.kind}`}>
              <span className="wfb-diff-sign">{l.kind === "add" ? "+" : l.kind === "del" ? "-" : " "}</span>
              {l.text}
            </div>
          ))}
        </pre>
      </Modal>

      <Modal
        variant={ModalVariant.small}
        title={t("wfbLeaveTitle")}
        isOpen={blocker.state === "blocked"}
        onClose={() => blocker.reset?.()}
        actions={[
          <Button key="leave" variant="danger" data-testid="wfb-leave" onClick={() => blocker.proceed?.()}>
            {t("wfbLeave")}
          </Button>,
          <Button key="stay" variant="link" data-testid="wfb-stay" onClick={() => blocker.reset?.()}>
            {t("wfbStay")}
          </Button>,
        ]}
      >
        {t("wfbLeaveText")}
      </Modal>
    </>
  );
}
