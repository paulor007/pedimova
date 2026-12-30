import {
  useEffect,
  useId,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";

import { FormField } from "../../../components/ui/FormField";
import { fieldControlClasses } from "../../../components/ui/styles";
import { cn } from "../../../lib/cn";
import { formatCount } from "../../../lib/count";
import { errorMessage } from "./errorMessage";
import { useLoad } from "./useLoad";
import { SEARCH_PAUSE_MS } from "./useSearchBox";

type RecordPickerProps<T> = {
  label: string;
  name: string;
  placeholder?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  /** The records that have this text, the best ones first */
  search: (text: string, signal: AbortSignal) => Promise<readonly T[]>;
  getKey: (record: T) => string;
  /** One record in the list of what was found */
  renderOption: (record: T) => ReactNode;
  /** What it says when nothing has the text */
  emptyMessage: string;
  onPick: (record: T) => void;
};

/**
 * A search that ends in one record: the person types, sees what was found
 * below the field and picks one, by the mouse, by the finger or by the
 * keyboard (the combobox pattern of ARIA). The field empties after that, for
 * the next one.
 */
export function RecordPicker<T>({
  label,
  name,
  placeholder,
  hint,
  error,
  required,
  inputRef,
  search,
  getKey,
  renderOption,
  emptyMessage,
  onPick,
}: RecordPickerProps<T>) {
  const listId = useId();
  const [text, setText] = useState("");
  const [asked, setAsked] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  // The API is asked once for the whole word, after a pause in the typing.
  useEffect(() => {
    const timer = setTimeout(() => setAsked(text.trim()), SEARCH_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const found = useLoad(asked, (signal) =>
    asked === "" ? Promise.resolve([]) : search(asked, signal),
  );
  const waiting = found.status === "loading" || asked !== text.trim();
  const records = waiting ? [] : (found.data ?? []);
  const showing = open && text.trim() !== "";
  const optionId = (index: number) => `${listId}-${index}`;

  function pick(record: T) {
    setText("");
    setAsked("");
    setOpen(false);
    setActive(0);
    onPick(record);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp": {
        event.preventDefault();
        setOpen(true);
        if (showing && records.length > 0) {
          const step = event.key === "ArrowDown" ? 1 : -1;
          setActive((active + step + records.length) % records.length);
        }
        break;
      }
      case "Enter":
        // Enter here picks; it never sends the form around the field.
        event.preventDefault();
        if (showing && records[active] !== undefined) {
          pick(records[active]);
        }
        break;
      case "Escape":
        if (showing) {
          event.preventDefault();
          setOpen(false);
        }
        break;
    }
  }

  function status() {
    if (!showing) return "";
    if (waiting) return "Buscando…";
    if (found.status === "error") return errorMessage(found.error);
    return records.length === 0
      ? emptyMessage
      : formatCount(records.length, "resultado", "resultados");
  }

  return (
    <div
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
        }
      }}
    >
      <FormField label={label} hint={hint} error={error} required={required}>
        {(control) => (
          <div className="relative">
            <input
              {...control}
              ref={inputRef}
              name={name}
              type="text"
              role="combobox"
              autoComplete="off"
              aria-autocomplete="list"
              aria-expanded={showing && records.length > 0}
              aria-controls={listId}
              aria-activedescendant={
                showing && records.length > 0 ? optionId(active) : undefined
              }
              placeholder={placeholder}
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setActive(0);
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              onKeyDown={handleKeyDown}
              className={cn(fieldControlClasses(Boolean(error)), "h-11")}
            />
            {/* Under the field, and over what comes after it */}
            <div
              className={cn(
                "absolute inset-x-0 top-full z-20 mt-1 rounded-control border border-line-strong bg-surface-raised shadow-overlay",
                !showing && "hidden",
              )}
            >
              <ul
                id={listId}
                role="listbox"
                aria-label={label}
                className="max-h-72 overflow-y-auto"
              >
                {records.map((record, index) => (
                  <li
                    key={getKey(record)}
                    id={optionId(index)}
                    role="option"
                    aria-selected={index === active}
                    // The focus stays in the field, for the next search.
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => pick(record)}
                    onMouseMove={() => setActive(index)}
                    className={cn(
                      "cursor-pointer px-3.5 py-2.5 text-sm",
                      // The quieter text would be too faint over the mark.
                      index === active && "bg-accent/10 **:text-fg",
                    )}
                  >
                    {renderOption(record)}
                  </li>
                ))}
              </ul>

              {records.length === 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm text-fg-muted">
                  <span>{status()}</span>
                  {!waiting && found.status === "error" && (
                    <button
                      type="button"
                      onClick={found.reload}
                      className="rounded-control font-semibold text-accent"
                    >
                      Tentar de novo
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </FormField>

      {/* Always present, so what was found is read aloud */}
      <p aria-live="polite" className="sr-only">
        {status()}
      </p>
    </div>
  );
}
