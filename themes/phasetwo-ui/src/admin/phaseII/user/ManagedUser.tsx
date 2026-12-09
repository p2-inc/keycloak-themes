import type { PropsWithChildren } from "react";
import { useTranslation } from "react-i18next";
import { Alert, AlertVariant, Label, Tooltip } from "@patternfly/react-core";
import { LockIcon } from "@patternfly/react-icons";

/** "Managed by Phase Two" label for the users list and the user header. */
export const ManagedUserBadge = () => {
  const { t } = useTranslation();
  return (
    <Tooltip content={t("phasetwoManagedUserTooltip")}>
      <Label
        color="blue"
        icon={<LockIcon />}
        className="pf-v5-u-ml-sm"
        data-testid="phasetwo-managed-user-label"
      >
        {t("phasetwoManagedUser")}
      </Label>
    </Tooltip>
  );
};

/** Banner at the top of the managed user's details page. */
export const ManagedUserBanner = () => {
  const { t } = useTranslation();
  return (
    <Alert
      isInline
      variant={AlertVariant.warning}
      title={t("phasetwoManagedUserBannerTitle")}
      className="pf-v5-u-mx-lg pf-v5-u-mb-md"
      data-testid="phasetwo-managed-user-banner"
    >
      {t("phasetwoManagedUserBanner")}
    </Alert>
  );
};

/**
 * Disables every native control inside (inputs, buttons, switches) without
 * changing the layout. Used around upstream tabs that have no read-only mode.
 */
export const ReadOnlyFieldset = ({
  readOnly,
  children,
}: PropsWithChildren<{ readOnly: boolean }>) =>
  readOnly ? (
    <fieldset
      disabled
      style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}
      data-testid="phasetwo-managed-user-readonly"
    >
      {children}
    </fieldset>
  ) : (
    <>{children}</>
  );
