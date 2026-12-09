import { type ReactElement, useRef } from "react";
import { useTranslation } from "react-i18next";
import { ButtonVariant } from "@patternfly/react-core";
import { useConfirmDialog } from "../../components/confirm-dialog/ConfirmDialog";
import { currentHost, frontendUrlNeedsConfirmation } from "./frontend-url";
import { hostedAdminGuardsEnabled } from "../hosted-guards-context";

/**
 * Wraps a form submit handler so that changing the Frontend URL to a host
 * other than the console's own asks for confirmation first. Saving is never
 * blocked outright: a custom domain we can't see from here may be valid.
 * Hosted clusters only: with the flag off, saving goes straight through.
 *
 * Returns the guarded submit handler and the dialog to render.
 */
export const useFrontendUrlSaveGuard = <T>(
  savedFrontendUrl: unknown,
  getFrontendUrl: () => unknown,
  submit: (values: T) => Promise<void>,
): [(values: T) => Promise<void>, () => ReactElement] => {
  const { t } = useTranslation();
  const pending = useRef<T | undefined>(undefined);

  const [toggleConfirm, ConfirmDialog] = useConfirmDialog({
    titleKey: "phasetwoFrontendUrlConfirmTitle",
    continueButtonLabel: "phasetwoFrontendUrlConfirmContinue",
    continueButtonVariant: ButtonVariant.danger,
    children: t("phasetwoFrontendUrlConfirmMessage", {
      current: currentHost(),
      entered: String(getFrontendUrl() ?? ""),
    }),
    onConfirm: async () => {
      const values = pending.current;
      pending.current = undefined;
      if (values !== undefined) await submit(values);
    },
    onCancel: () => {
      pending.current = undefined;
    },
  });

  const guardedSubmit = async (values: T) => {
    if (
      hostedAdminGuardsEnabled() &&
      frontendUrlNeedsConfirmation(
        getFrontendUrl(),
        savedFrontendUrl,
        currentHost(),
      )
    ) {
      pending.current = values;
      toggleConfirm();
      return;
    }
    await submit(values);
  };

  return [guardedSubmit, ConfirmDialog];
};
