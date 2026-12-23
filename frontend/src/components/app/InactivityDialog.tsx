import { useId, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { Form } from "react-router";

import { useInactivity } from "../../auth/inactivityContext";
import { SESSION_END } from "../../auth/sessionEnd";
import { Button } from "../ui/Button";

function everySecond(onChange: () => void) {
  const id = setInterval(onChange, 1000);
  return () => clearInterval(id);
}

const noSubscription = () => () => {};

/** Whole seconds until the moment, read again each second while counting. */
function useSecondsUntil(moment: number | null): number {
  return useSyncExternalStore(
    moment === null ? noSubscription : everySecond,
    () =>
      moment === null
        ? 0
        : Math.max(0, Math.ceil((moment - Date.now()) / 1000)),
  );
}

/** As in 1:05. */
function minutesAndSeconds(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * The warning two minutes before the session ends for lack of use (ADR
 * 0015). Shown at the same time in every tab; staying in one closes it in
 * all. Escape also stays: it is the person, at the keyboard, choosing not to
 * leave.
 */
export function InactivityDialog() {
  const { state, stay } = useInactivity();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stayRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const open = state.phase === "warning";
  const seconds = useSecondsUntil(open ? state.endsAt : null);

  // As in ConfirmDialog: the native dialog keeps the focus inside and makes
  // the rest of the page inert while open.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) {
      return;
    }

    if (open && !dialog.open) {
      dialog.showModal();
      // On the choice to stay, not on the first button: staying takes one
      // key, and an Enter pressed by habit does not end the session.
      stayRef.current?.focus();
    }

    if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        stay();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-card border border-line-strong bg-surface p-0 text-fg shadow-overlay backdrop:bg-canvas/70 motion-safe:open:animate-rise"
    >
      {open && (
        <div className="grid gap-5 p-6">
          <div>
            <h2 id={titleId} className="text-lg font-semibold">
              Sua sessão vai terminar
            </h2>

            <p id={descriptionId} className="mt-2 text-sm text-fg-muted">
              Por segurança, a sessão termina depois de 30 minutos sem uso.
              Faltam{" "}
              <span className="font-mono font-semibold text-fg tabular-nums">
                {minutesAndSeconds(seconds)}
              </span>
              .
            </p>
          </div>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Form
              method="post"
              action="/sair"
              state={SESSION_END}
              className="contents"
            >
              <Button type="submit" variant="secondary">
                Sair agora
              </Button>
            </Form>

            <Button ref={stayRef} onClick={stay}>
              Continuar conectado
            </Button>
          </div>
        </div>
      )}
    </dialog>
  );
}
