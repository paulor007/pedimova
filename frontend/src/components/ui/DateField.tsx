import { useState, type ComponentProps } from "react";

import { isCalendarDay } from "../../lib/dates";
import { TextField } from "./TextField";

type DateFieldProps = Omit<
  ComponentProps<typeof TextField>,
  "type" | "value" | "defaultValue" | "onChange"
> & {
  /** A day such as "2026-10-19", or "" for none */
  value: string;
  onChange: (day: string) => void;
};

/**
 * A day, with the calendar of the browser. The field keeps what is being
 * typed, and says only whole days: the year 2026 passes through 0002, 0020
 * and 0202 on its way.
 */
export function DateField({ value, onChange, ...props }: DateFieldProps) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);

  // The day changed elsewhere, such as when the filters are cleared.
  if (value !== seen) {
    setSeen(value);
    setText(value);
  }

  return (
    <TextField
      {...props}
      type="date"
      value={text}
      onChange={(event) => {
        const day = event.target.value;
        setText(day);
        if (day !== value && (day === "" || isCalendarDay(day))) {
          onChange(day);
        }
      }}
    />
  );
}
