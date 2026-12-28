import { useId } from "react";

import { cn } from "../../lib/cn";

type Choice<T extends string> = {
  value: T;
  label: string;
  /** What choosing it means */
  description?: string;
};

type ChoiceFieldProps<T extends string> = {
  /** The question, such as "Forma de pagamento" */
  legend: string;
  name: string;
  options: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
};

/** One choice among a few, all in sight: radio buttons shaped as cards. */
export function ChoiceField<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
}: ChoiceFieldProps<T>) {
  const id = useId();

  return (
    <fieldset className="min-w-0">
      <legend className="text-sm font-medium text-fg">{legend}</legend>

      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        {options.map((option) => {
          const labelId = `${id}-${option.value}`;
          const descriptionId = `${labelId}-ajuda`;

          return (
            <label
              key={option.value}
              className={cn(
                "flex min-h-11 cursor-pointer items-start gap-3 rounded-control border p-3 text-sm transition-colors",
                value === option.value
                  ? "border-accent bg-accent/10"
                  : "border-line-strong hover:border-fg-muted",
              )}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={value === option.value}
                onChange={() => onChange(option.value)}
                // The label around it holds the description too.
                aria-labelledby={labelId}
                aria-describedby={option.description && descriptionId}
                className="mt-0.5 size-4 shrink-0 accent-accent"
              />
              <span className="grid gap-0.5">
                <span id={labelId} className="font-medium text-fg">
                  {option.label}
                </span>
                {option.description && (
                  <span id={descriptionId} className="text-fg-muted">
                    {option.description}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
