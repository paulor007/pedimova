import { cn } from "../../lib/cn";

type FilterOption<T extends string> = {
  value: T;
  label: string;
};

type FilterChipsProps<T extends string> = {
  /** Name of the group, such as "Situação"; the count of marked options follows it */
  legend: string;
  options: readonly FilterOption<T>[];
  selected: readonly T[];
  onChange: (selected: T[]) => void;
  className?: string;
};

/** Multiple choice for filters: a checkbox for each option, one beside the other. */
export function FilterChips<T extends string>({
  legend,
  options,
  selected,
  onChange,
  className,
}: FilterChipsProps<T>) {
  function toggle(value: T) {
    onChange(
      selected.includes(value)
        ? selected.filter((item) => item !== value)
        : [...selected, value],
    );
  }

  return (
    <fieldset className={cn("min-w-0", className)}>
      <legend className="text-sm font-medium text-fg">
        {legend}
        {selected.length > 0 && (
          <span className="text-fg-muted"> ({selected.length})</span>
        )}
      </legend>

      {/* The first checkbox of each line starts where the title does. */}
      <div className="mt-2 -ml-3 flex flex-wrap gap-2">
        {options.map((option) => {
          const checked = selected.includes(option.value);

          return (
            <label
              key={option.value}
              className={cn(
                "inline-flex min-h-11 cursor-pointer items-center gap-2 px-3 text-sm transition-colors lg:min-h-9",
                checked ? "text-fg" : "text-fg-muted hover:text-fg",
              )}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggle(option.value)}
                className="size-4 accent-accent"
              />
              {option.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
