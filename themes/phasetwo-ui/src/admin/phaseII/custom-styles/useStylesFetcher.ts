import { useRealm } from "../../context/realm-context/RealmContext";
import { environment } from "../../environment";
import { useAuthFetch } from "../api/client";

export interface EmailTemplateMap {
  [key: string]: string;
}

/** One message an email template renders, as GET .../templates/{name}/messages lists it. */
export interface EmailTemplateMessage {
  key: string;
  usage: "subject" | "html" | "text";
  /** Names of the values that fill {0}, {1}, ... in order. */
  args: string[];
  /** The email theme's text for the locale, if it has one. */
  defaultValue?: string | null;
  /** The realm's localization override for the locale, if set. */
  value?: string | null;
}

export interface EmailTemplateMessages {
  templateName: string;
  locale: string;
  messages: EmailTemplateMessage[];
}

export default function useStylesFetcher() {
  const { realm: realmName } = useRealm();
  const { authFetch } = useAuthFetch();

  const baseUrl = `${environment.serverBaseUrl}/realms/${realmName}`;

  async function getEmailTemplates(): Promise<EmailTemplateMap> {
    return authFetch(`${baseUrl}/emails/templates`)
      .then((r) => r.json())
      .catch(() => ({ error: "Error pulling email templates." }));
  }

  async function getEmailTemplateValue({
    templateType,
    templateName,
  }: {
    templateType: "html" | "text";
    templateName: string;
  }): Promise<{ error: boolean; message: string }> {
    return authFetch(
      `${baseUrl}/emails/templates/${templateType}/${templateName}`,
      { headers: { Accept: "text/plain" } },
    )
      .then(async (r) => {
        if (r.ok) return { error: false, message: await r.text() };
        throw new Error();
      })
      .catch(() => ({
        error: true,
        message: `Error pulling email template value for ${templateName} (${templateType})`,
      }));
  }

  async function updateEmailTemplateValue({
    templateType,
    templateName,
    templateBody,
  }: {
    templateType: "html" | "text";
    templateName: string;
    templateBody: string;
  }): Promise<{ error: boolean; message: string }> {
    const formData = new FormData();
    formData.append("template", templateBody);

    return authFetch(
      `${baseUrl}/emails/templates/${templateType}/${templateName}`,
      { method: "PUT", body: formData },
    )
      .then((r) => {
        if (r.ok) return { error: false, message: "Email template updated." };
        throw new Error();
      })
      .catch(() => ({
        error: true,
        message: `Error updating email template for ${templateName}.`,
      }));
  }

  async function getEmailTemplateMessages(
    templateName: string,
    locale: string,
  ): Promise<EmailTemplateMessages | { error: true; message: string }> {
    return authFetch(
      `${baseUrl}/emails/templates/${encodeURIComponent(templateName)}/messages?locale=${encodeURIComponent(locale)}`,
    )
      .then(async (r) => {
        if (r.ok) return (await r.json()) as EmailTemplateMessages;
        throw new Error();
      })
      .catch(() => ({
        error: true as const,
        message: `Error loading the text of ${templateName} (${locale}).`,
      }));
  }

  return {
    getEmailTemplates,
    getEmailTemplateValue,
    updateEmailTemplateValue,
    getEmailTemplateMessages,
  };
}
