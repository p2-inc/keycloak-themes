import type { PropsWithChildren } from "react";
import { useTranslation } from "react-i18next";
import { Alert, AlertVariant, Label, Tooltip } from "@patternfly/react-core";
import { LockIcon } from "@patternfly/react-icons";
import { AccessContext, useAccess } from "../../context/access/Access";
import { withholdManageUsers } from "./managed-user";
import "./managed-user.css";

/**
 * "Managed by Phase Two" label for the users list and the user header. The
 * list uses the compact size so the row keeps the height of the others.
 */
export const ManagedUserBadge = ({
  isCompact = false,
}: {
  isCompact?: boolean;
}) => {
  const { t } = useTranslation();
  return (
    <Tooltip content={t("phasetwoManagedUserTooltip")}>
      <Label
        color="blue"
        isCompact={isCompact}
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
 * changing the layout, and gives PatternFly's wrappers (text inputs, typeahead
 * selects) their disabled look, which they otherwise only get from
 * `isDisabled`. Used around upstream tabs that have no read-only mode. Row
 * dragging (credential order) is cancelled too, since `disabled` doesn't stop
 * it.
 */
export const ReadOnlyFieldset = ({
  readOnly,
  children,
}: PropsWithChildren<{ readOnly: boolean }>) =>
  readOnly ? (
    <fieldset
      disabled
      className="phasetwo-managed-readonly"
      onDragStartCapture={(event) => event.preventDefault()}
      data-testid="phasetwo-managed-user-readonly"
    >
      {children}
    </fieldset>
  ) : (
    <>{children}</>
  );

/**
 * Read-only lists (role mapping, groups): hides the row selection column and
 * the empty state's add buttons, and keeps search, filters and paging usable.
 */
export const ReadOnlyList = ({
  readOnly,
  children,
}: PropsWithChildren<{ readOnly: boolean }>) =>
  readOnly ? (
    <div
      className="phasetwo-managed-list"
      data-testid="phasetwo-managed-user-readonly-list"
    >
      {children}
    </div>
  ) : (
    <>{children}</>
  );

/**
 * Re-provides the admin's access without `manage-users`, so the upstream tabs
 * below render the read-only state they show to a view-only admin.
 */
export const ManagedUserAccess = ({
  readOnly,
  children,
}: PropsWithChildren<{ readOnly: boolean }>) => {
  const access = useAccess();
  return readOnly ? (
    <AccessContext.Provider value={withholdManageUsers(access)}>
      {children}
    </AccessContext.Provider>
  ) : (
    <>{children}</>
  );
};
