import {
  useId,
  useLayoutEffect,
  useRef,
  type FormEvent,
  type ReactNode,
} from "react";

import { Alert } from "./Alert";
import { Button } from "./Button";

type ConfirmDialogProps = {
  open: boolean;
  /** Question that names the action, such as "Cancelar o pedido 1042?" */
  title: string;
  /** What will happen, in plain words */
  description: ReactNode;
  /** Exact verb of the action, such as "Cancelar pedido" */
  confirmLabel: string;
  /** Text while the action runs, such as "Cancelando…" */
  confirmingLabel?: string;
  /** Way out that changes nothing, such as "Manter pedido" */
  cancelLabel?: string;
  /** "danger" when the action destroys or undoes something */
  tone?: "danger" | "primary";
  /** Action in progress: the window cannot be closed */
  confirming?: boolean;
  /** Something is missing before the action can run, such as a field */
  confirmDisabled?: boolean;
  /** Why the last attempt failed; the window stays open */
  error?: string;
  /** Extra fields, such as the reason for a cancellation */
  children?: ReactNode;
  onConfirm: () => void;
  onClose: () => void;
};

/**
 * Modal window that asks before an action with an important effect.
 * Controlled by the parent through `open`; the native dialog keeps focus
 * inside, makes the rest of the page inert and returns focus on closing.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  confirmingLabel,
  cancelLabel = "Voltar",
  tone = "danger",
  confirming = false,
  confirmDisabled = false,
  error,
  children,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  // Runs before the screen updates, so a closed window never leaves the
  // page inert, even for a moment.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) {
      return;
    }

    if (open && !dialog.open) {
      dialog.showModal();
    }

    if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onConfirm();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      // Escape asks to close; the parent decides.
      onCancel={(event) => {
        event.preventDefault();

        if (!confirming) {
          onClose();
        }
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-card border border-line-strong bg-surface p-0 text-fg shadow-overlay backdrop:bg-canvas/70 motion-safe:open:animate-rise"
    >
      <form noValidate onSubmit={handleSubmit} className="grid gap-5 p-6">
        {/* A long code, such as a SKU of 32 letters, breaks to fit a phone. */}
        <div className="wrap-anywhere">
          <h2 id={titleId} className="text-lg font-semibold">
            {title}
          </h2>

          <div id={descriptionId} className="mt-2 text-sm text-fg-muted">
            {description}
          </div>
        </div>

        {children && <div className="grid gap-5 wrap-anywhere">{children}</div>}

        {error && (
          <Alert tone="danger" role="alert">
            {error}
          </Alert>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" disabled={confirming} onClick={onClose}>
            {cancelLabel}
          </Button>

          <Button
            type="submit"
            variant={tone}
            loading={confirming}
            loadingText={confirmingLabel}
            disabled={confirmDisabled}
          >
            {confirmLabel}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
