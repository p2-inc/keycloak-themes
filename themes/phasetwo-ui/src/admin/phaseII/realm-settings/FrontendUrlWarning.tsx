import { useFormContext, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Alert, AlertVariant, FormGroup } from "@patternfly/react-core";
import { convertAttributeNameToForm } from "../../util";
import { checkFrontendUrl, currentHost } from "./frontend-url";
import { hostedAdminGuardsEnabled } from "../hosted-guards-context";

const FRONTEND_URL_FIELD = convertAttributeNameToForm(
  "attributes.frontendUrl",
) as string;

/**
 * Warning shown under the Frontend URL field. Always explains what a valid
 * value is; turns into a danger alert when the entered host differs from the
 * host this console is served from. Hosted clusters only.
 */
export const FrontendUrlWarning = () =>
  hostedAdminGuardsEnabled() ? <FrontendUrlWarningAlert /> : null;

const FrontendUrlWarningAlert = () => {
  const { t } = useTranslation();
  const { control } = useFormContext();
  const value = useWatch({ control, name: FRONTEND_URL_FIELD });
  const host = currentHost();
  const check = checkFrontendUrl(value, host);

  return (
    <FormGroup fieldId="phasetwo-frontend-url-warning">
      {check.status === "different" || check.status === "invalid" ? (
        <Alert
          isInline
          variant={AlertVariant.danger}
          title={t("phasetwoFrontendUrlMismatchTitle")}
          data-testid="phasetwo-frontend-url-mismatch"
        >
          {check.status === "invalid"
            ? t("phasetwoFrontendUrlInvalid", { current: host })
            : t("phasetwoFrontendUrlMismatch", {
                current: host,
                entered: check.host,
              })}
        </Alert>
      ) : (
        <Alert
          isInline
          isPlain
          variant={AlertVariant.warning}
          title={t("phasetwoFrontendUrlInfoTitle")}
          data-testid="phasetwo-frontend-url-info"
        >
          {t("phasetwoFrontendUrlInfo", { current: host })}
        </Alert>
      )}
    </FormGroup>
  );
};
