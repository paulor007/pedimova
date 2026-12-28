import { useEffect } from "react";
import { useBlocker } from "react-router";

import { isSessionEnd } from "../../../auth/sessionEnd";
import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";

/**
 * Asks before leaving a form with unsaved changes: by the menu, by a link,
 * by Back or by Sair. The end of the session never waits for the answer,
 * with the question open or not (ADR 0016). Closing or reloading the tab is
 * out of its reach.
 */
export function UnsavedChangesDialog({
  dirty,
  title = "Sair sem salvar as alterações?",
  description = "O que você mudou neste formulário ainda não foi salvo e será perdido.",
}: {
  dirty: boolean;
  title?: string;
  description?: string;
}) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty &&
      // A link inside the page, such as the one to the content, leaves nothing.
      nextLocation.pathname !== currentLocation.pathname &&
      !isSessionEnd(nextLocation),
  );

  // Held, but with nothing left to lose: a new record that was just saved
  // and goes to its own address, or a save that ended with the question
  // open. The person goes on without being asked.
  useEffect(() => {
    if (blocker.state === "blocked" && !dirty) {
      blocker.proceed();
    }
  }, [blocker, dirty]);

  return (
    <ConfirmDialog
      open={blocker.state === "blocked" && dirty}
      title={title}
      description={description}
      confirmLabel="Sair sem salvar"
      cancelLabel="Continuar editando"
      onConfirm={() => blocker.proceed?.()}
      onClose={() => blocker.reset?.()}
    />
  );
}
