import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";

import { cn } from "../../lib/cn";
import { FormField } from "./FormField";
import { fieldControlClasses } from "./styles";

export type SelectOption = {
  value: string;
  label: string;
};

type SelectFieldProps = Omit<
  ComponentProps<"select">,
  "id" | "aria-describedby" | "aria-invalid" | "aria-required" | "children"
> & {
  label: string;
  hint?: string;
  error?: string;
  options: readonly SelectOption[];
  /** First, empty choice, such as "Escolha uma opção" */
  placeholder?: string;
};

/** Native select with label, hint and error. */
export function SelectField({
  label,
  hint,
  error,
  required,
  options,
  placeholder,
  className,
  ...props
}: SelectFieldProps) {
  return (
    <FormField label={label} hint={hint} error={error} required={required}>
      {(control) => (
        // The arrow is drawn here, over the select: with the one of the
        // system, Safari ignores the colors of the field and shows it gray.
        <span className="relative block">
          <select
            {...props}
            {...control}
            className={cn(
              fieldControlClasses(Boolean(error)),
              "h-11 appearance-none pr-10",
              className,
            )}
          >
            {placeholder && (
              <option value="" disabled>
                {placeholder}
              </option>
            )}

            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          {/* Not a target of its own: a click on it opens the select. */}
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-3.5 my-auto size-4 text-fg-muted"
          />
        </span>
      )}
    </FormField>
  );
}
