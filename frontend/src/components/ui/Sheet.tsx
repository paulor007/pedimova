import { X } from "lucide-react";
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";

import { IconButton } from "./IconButton";

type SheetProps = {
  open: boolean;
  title: string;
  children: ReactNode;
  /** Buttons at the bottom, such as Limpar and Aplicar */
  footer: ReactNode;
  onClose: () => void;
};

/**
 * Panel that rises from the bottom of the screen, used for filters on phones.
 * A native modal dialog, controlled by `open` like the confirmation window.
 */
export function Sheet({ open, title, children, footer, onClose }: SheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // Same reason as in ConfirmDialog: never leave the page inert behind a
  // closed panel, even for a moment.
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

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // A tap on the dark area lands on the dialog itself, not on its content.
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="mx-0 mt-auto mb-0 w-full max-w-none rounded-t-card border-t border-line-strong bg-surface p-0 text-fg shadow-overlay backdrop:bg-canvas/70 motion-safe:open:animate-rise"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-line py-1 pr-2 pl-4">
          <h2 id={titleId} className="text-base font-semibold">
            {title}
          </h2>

          <IconButton icon={X} label="Fechar" onClick={onClose} />
        </header>

        <div className="flex-1 overflow-y-auto p-4">{children}</div>

        <footer className="grid grid-cols-2 gap-3 border-t border-line p-4">
          {footer}
        </footer>
      </div>
    </dialog>
  );
}
