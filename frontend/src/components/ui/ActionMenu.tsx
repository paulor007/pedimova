import { EllipsisVertical, type LucideIcon } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";

import { cn } from "../../lib/cn";
import { IconButton } from "./IconButton";

export type MenuAction = {
  /** Exact verb and what it acts on, such as "Copiar SKU" */
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  /** "danger" for what cannot be undone: in red, and apart from the others */
  tone?: "danger";
  /**
   * Cannot run now, such as with unsaved changes. The action stays in the
   * menu, for the person to know it exists; the screen says why beside it.
   */
  disabled?: boolean;
};

type ActionMenuProps = {
  /** Accessible name of the button, such as "Mais ações do produto" */
  label: string;
  /**
   * What the person can do, already without what their profile cannot. With
   * no action, there is no button either.
   */
  actions: readonly MenuAction[];
};

/** Height of an action, and the padding, gap and line around them, in pixels. */
const ACTION_HEIGHT = 44;
const MENU_MARGIN = 33;

/**
 * Three dots that open the secondary actions of a card, for the main one to
 * stay alone in sight. The keyboard follows the menu button of the ARIA
 * practices: the arrows walk through the actions, Escape gives the focus
 * back to the button and Tab goes on to the next control of the page.
 */
export function ActionMenu({ label, actions }: ActionMenuProps) {
  const [side, setSide] = useState<"below" | "above" | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // Where the focus goes when the menu shows: the first action or the last.
  const startRef = useRef<0 | -1>(0);
  const buttonId = useId();
  const menuId = useId();
  const open = side !== null;

  const items = () =>
    Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );

  useEffect(() => {
    if (!open) {
      return;
    }
    items().at(startRef.current)?.focus();

    function handlePointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setSide(null);
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [open]);

  function show(start: 0 | -1) {
    const box = buttonRef.current?.getBoundingClientRect();
    const height = actions.length * ACTION_HEIGHT + MENU_MARGIN;
    const fitsBelow = !box || window.innerHeight - box.bottom >= height;
    startRef.current = start;
    // Near the end of the screen the menu opens upwards, instead of making
    // the page longer.
    setSide(fitsBelow || box.top < height ? "below" : "above");
  }

  function close() {
    buttonRef.current?.focus();
    setSide(null);
  }

  function handleButtonKeyDown(event: ReactKeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      show(event.key === "ArrowDown" ? 0 : -1);
    }
  }

  function handleMenuKeyDown(event: ReactKeyboardEvent) {
    const all = items();
    const current = all.indexOf(event.target as HTMLElement);
    const next = {
      ArrowDown: (current + 1) % all.length,
      ArrowUp: (current - 1 + all.length) % all.length,
      Home: 0,
      End: all.length - 1,
    }[event.key];

    if (next !== undefined) {
      event.preventDefault();
      all[next]?.focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "Tab") {
      // Tab leaves from the button, which is where the person was.
      close();
    }
  }

  if (actions.length === 0) {
    return null;
  }

  return (
    <div ref={rootRef} className="relative">
      <IconButton
        ref={buttonRef}
        id={buttonId}
        icon={EllipsisVertical}
        label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? close() : show(0))}
        onKeyDown={handleButtonKeyDown}
        tone="quiet"
        className="aria-expanded:bg-surface-raised aria-expanded:text-fg"
      />

      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          tabIndex={-1}
          aria-labelledby={buttonId}
          onKeyDown={handleMenuKeyDown}
          className={cn(
            "absolute right-0 z-5 w-max max-w-[calc(100vw-2rem)] rounded-control border border-line-strong bg-surface p-1 shadow-overlay",
            side === "below" ? "top-full mt-1" : "bottom-full mb-1",
          )}
        >
          {actions.map(({ label: name, icon: Icon, onSelect, ...action }) => (
            <button
              key={name}
              type="button"
              role="menuitem"
              tabIndex={-1}
              // The arrows still reach it, as the ARIA practices ask.
              aria-disabled={action.disabled || undefined}
              onClick={() => {
                if (action.disabled) {
                  return;
                }
                // The focus is back on the button before the action runs, so
                // a window the action opens gives it back there.
                close();
                onSelect();
              }}
              className={cn(
                "flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-left text-sm font-medium hover:bg-surface-raised focus:bg-surface-raised",
                action.tone === "danger"
                  ? "relative text-danger not-first:mt-2.25 not-first:before:absolute not-first:before:inset-x-0 not-first:before:-top-1.25 not-first:before:border-t not-first:before:border-line"
                  : "text-fg",
                action.disabled && "cursor-not-allowed text-fg-muted",
              )}
            >
              <Icon
                aria-hidden="true"
                className={cn(
                  "size-4",
                  (action.tone !== "danger" || action.disabled) &&
                    "text-fg-muted",
                )}
              />
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
