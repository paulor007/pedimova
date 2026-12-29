import { cn } from "../../lib/cn";

type SwitchProps = Readonly<{
  checked: boolean;
  /** The id of the text that names it, and of the one that explains it */
  labelledBy: string;
  describedBy?: string;
  /** The change was asked, and has not happened yet: new clicks wait */
  changing?: boolean;
  onChange: (checked: boolean) => void;
}>;

/** On or off, at once: there is nothing to confirm after it. */
export function Switch({
  checked,
  labelledBy,
  describedBy,
  changing = false,
  onChange,
}: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      aria-disabled={changing || undefined}
      onClick={() => {
        if (!changing) {
          onChange(!checked);
        }
      }}
      // The area to touch is larger than what is drawn.
      className="group -my-2 inline-flex h-11 shrink-0 items-center gap-2 rounded-control text-sm aria-disabled:cursor-progress"
    >
      <span aria-hidden="true" className="w-18 text-right text-fg-muted">
        {checked ? "Ligada" : "Desligada"}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "relative h-6 w-11 rounded-full border transition-colors",
          checked
            ? "border-warning bg-warning/25"
            : "border-line-strong bg-canvas group-hover:border-fg-muted",
          changing && "opacity-60",
        )}
      >
        <span
          className={cn(
            "absolute top-1/2 left-0.5 size-4.5 -translate-y-1/2 rounded-full transition-transform",
            checked ? "translate-x-5 bg-warning" : "bg-line-strong",
          )}
        />
      </span>
    </button>
  );
}
