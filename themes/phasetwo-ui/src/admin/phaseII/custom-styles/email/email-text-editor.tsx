import RealmRepresentation from "@keycloak/keycloak-admin-client/lib/defs/realmRepresentation";
import {
  ActionGroup,
  Alert,
  Button,
  Form,
  FormGroup,
  FormHelperText,
  FormSelect,
  FormSelectOption,
  HelperText,
  HelperTextItem,
  Label,
  Spinner,
  TextArea,
  TextInput,
} from "@patternfly/react-core";
import { useEffect, useMemo, useState } from "react";
import { useAlerts } from "@/shared/keycloak-ui-shared";
import { useAdminClient } from "../../../admin-client";
import { useRealm } from "../../../context/realm-context/RealmContext";
import useStylesFetcher, { type EmailTemplateMessage } from "../useStylesFetcher";
import { toDisplay, toStored, unknownPlaceholders } from "./message-format";

// What each argument a template passes to its messages stands for. Names come
// from the template's msg() call (or, for subjects, from the code that sends
// the email); anything not listed here is shown by name alone.
const ARG_LABELS: Record<string, string> = {
  link: "Action link (URL)",
  linkExpiration: "Link lifetime in minutes",
  linkExpirationFormatter: "Link lifetime, formatted (e.g. “2 hours”)",
  realmName: "Realm display name",
  code: "One-time code",
  newEmail: "New email address",
  email: "Invitee email address",
  orgName: "Organization name",
  inviterName: "Name of the person who sent the invitation",
  clientName: "Application name",
  identityProviderDisplayName: "Identity provider name",
  identityProviderContext: "Identity provider account",
  requiredActionsText: "Requested actions, as a list",
  "event.date": "Date of the event",
  "event.ipAddress": "IP address of the event",
};

const USAGE_LABELS: Record<EmailTemplateMessage["usage"], string> = {
  subject: "Subject",
  html: "HTML body",
  text: "Plain-text body",
};

type EmailTextEditorProps = {
  realm: RealmRepresentation;
  templateName: string;
  canManage: boolean;
};

/**
 * Edits the text of one email as plain fields, one per message the template
 * renders (subject, HTML body, text body). Saved values are realm localization
 * overrides, the same entries Realm settings › Localization › Realm overrides
 * shows, so they apply per language and win over the email theme's text.
 */
export const EmailTextEditor = ({
  realm,
  templateName,
  canManage,
}: EmailTextEditorProps) => {
  const { realm: realmName } = useRealm();
  const { adminClient } = useAdminClient();
  const { addAlert, addError } = useAlerts();
  const { getEmailTemplateMessages } = useStylesFetcher();

  const defaultLocale = realm.defaultLocale || "en";
  const locales = useMemo(() => {
    const supported = realm.internationalizationEnabled
      ? (realm.supportedLocales ?? [])
      : [];
    return Array.from(new Set([defaultLocale, ...supported]));
  }, [realm, defaultLocale]);

  const [locale, setLocale] = useState(defaultLocale);
  const [messages, setMessages] = useState<EmailTemplateMessage[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    getEmailTemplateMessages(templateName, locale).then((res) => {
      if (cancelled) return;
      setIsLoading(false);
      if ("error" in res) {
        addError(res.message, new Error(res.message));
        setMessages([]);
        setDrafts({});
        return;
      }
      setMessages(res.messages);
      setDrafts(
        Object.fromEntries(
          res.messages.map((m) => [
            m.key,
            toDisplay(m.value ?? m.defaultValue ?? "", m.args),
          ]),
        ),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [templateName, locale, reloadKey]);

  const current = (m: EmailTemplateMessage) =>
    toDisplay(m.value ?? m.defaultValue ?? "", m.args);
  const changed = messages.filter((m) => drafts[m.key] !== current(m));
  const invalid = Object.fromEntries(
    messages.map((m) => [m.key, unknownPlaceholders(drafts[m.key] ?? "", m.args)]),
  );
  const hasInvalid = changed.some((m) => invalid[m.key].length > 0);

  const save = async () => {
    setIsSaving(true);
    try {
      for (const m of changed) {
        const stored = toStored(drafts[m.key], m.args);
        const query = { realm: realmName, selectedLocale: locale, key: m.key };
        if (m.defaultValue != null && stored === m.defaultValue) {
          // Back to the theme's text: drop the override rather than pin a copy.
          if (m.value != null)
            await adminClient.realms.deleteRealmLocalizationTexts(query);
        } else {
          await adminClient.realms.addLocalization(query, stored);
        }
      }
      addAlert("Email text saved.");
      setReloadKey((k) => k + 1);
    } catch (e) {
      addError("Failed to save email text.", e);
    } finally {
      setIsSaving(false);
    }
  };

  const resetToDefault = async (m: EmailTemplateMessage) => {
    if (m.value == null) {
      setDrafts((d) => ({ ...d, [m.key]: toDisplay(m.defaultValue ?? "", m.args) }));
      return;
    }
    setIsSaving(true);
    try {
      // Always pass the key: without it this endpoint deletes every override
      // for the locale.
      await adminClient.realms.deleteRealmLocalizationTexts({
        realm: realmName,
        selectedLocale: locale,
        key: m.key,
      });
      addAlert(`Restored the default text for ${USAGE_LABELS[m.usage].toLowerCase()}.`);
      setReloadKey((k) => k + 1);
    } catch (e) {
      addError("Failed to restore the default text.", e);
    } finally {
      setIsSaving(false);
    }
  };

  const bodyMessages = messages.filter((m) => m.usage !== "subject");

  return (
    <Form className="pf-v5-u-mb-lg">
      {locales.length > 1 && (
        <FormGroup label="Language" fieldId="email-text-locale">
          <FormSelect
            id="email-text-locale"
            value={locale}
            onChange={(_e, v) => setLocale(v)}
            isDisabled={isLoading || isSaving}
            style={{ maxWidth: 240 }}
          >
            {locales.map((l) => (
              <FormSelectOption key={l} value={l} label={l} />
            ))}
          </FormSelect>
        </FormGroup>
      )}

      {isLoading && <Spinner size="md" aria-label="Loading email text" />}

      {!isLoading && messages.length > 0 && bodyMessages.length === 0 && (
        <Alert
          variant="info"
          isInline
          isPlain
          title="The body of this email is written directly in its template, so only the subject can be edited here. Switch the email theme to phasetwo-ui to edit the body as text, or edit the template markup below."
        />
      )}

      {!isLoading &&
        messages.map((m) => {
          const id = `email-text-${m.key}`;
          const bad = invalid[m.key];
          const isChanged = drafts[m.key] !== current(m);
          return (
            <FormGroup
              key={m.key}
              fieldId={id}
              label={
                <span>
                  {USAGE_LABELS[m.usage]}{" "}
                  {m.value != null && (
                    <Label isCompact color="blue">
                      Customized
                    </Label>
                  )}{" "}
                  {isChanged && (
                    <Label isCompact color="orange">
                      Unsaved
                    </Label>
                  )}
                </span>
              }
              labelInfo={<code>{m.key}</code>}
            >
              {m.usage === "subject" ? (
                <TextInput
                  id={id}
                  value={drafts[m.key] ?? ""}
                  onChange={(_e, v) => setDrafts((d) => ({ ...d, [m.key]: v }))}
                  isDisabled={!canManage || isSaving}
                  validated={bad.length ? "error" : "default"}
                />
              ) : (
                <TextArea
                  id={id}
                  value={drafts[m.key] ?? ""}
                  onChange={(_e, v) => setDrafts((d) => ({ ...d, [m.key]: v }))}
                  isDisabled={!canManage || isSaving}
                  validated={bad.length ? "error" : "default"}
                  autoResize
                  rows={m.usage === "html" ? 6 : 5}
                  resizeOrientation="vertical"
                />
              )}
              <FormHelperText>
                <HelperText>
                  {bad.length > 0 && (
                    <HelperTextItem variant="error">
                      Unknown placeholder {bad.join(", ")}.{" "}
                      {m.args.length > 0
                        ? "Use one of the placeholders listed below."
                        : "This text has no placeholders, so remove it."}
                    </HelperTextItem>
                  )}
                  {m.args.length > 0 && (
                    <HelperTextItem>
                      Placeholders:{" "}
                      {m.args.map((a, i) => (
                        <span key={a}>
                          {i > 0 && " · "}
                          <code>{`{${a}}`}</code>
                          {ARG_LABELS[a] ? ` ${ARG_LABELS[a]}` : ""}
                        </span>
                      ))}
                    </HelperTextItem>
                  )}
                </HelperText>
              </FormHelperText>
              {canManage && (m.value != null || isChanged) && (
                <Button
                  variant="link"
                  isInline
                  size="sm"
                  onClick={() => resetToDefault(m)}
                  isDisabled={isSaving}
                >
                  {m.value != null ? "Restore default text" : "Discard changes"}
                </Button>
              )}
            </FormGroup>
          );
        })}

      {!isLoading && messages.length > 0 && (
        <ActionGroup>
          <Button
            variant="primary"
            onClick={save}
            isDisabled={!canManage || isSaving || changed.length === 0 || hasInvalid}
            isLoading={isSaving}
          >
            Save
          </Button>
          <Button
            variant="link"
            onClick={() => setReloadKey((k) => k + 1)}
            isDisabled={isSaving || changed.length === 0}
          >
            Revert
          </Button>
        </ActionGroup>
      )}
    </Form>
  );
};
