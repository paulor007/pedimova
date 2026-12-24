import { useRef, useState, type FocusEvent, type FormEvent } from "react";

import {
  isLeavingForFormButton,
  type FieldElement,
} from "../../../components/ui/fieldBlur";
import { ServiceError, type FieldProblem } from "../../../services/serviceCall";
import { errorMessage } from "./errorMessage";

/** A record the API keeps with a version, such as a product or a customer. */
type Versioned = Readonly<{ id: string; version: number }>;

export type RecordEditorConfig<
  Fields extends Record<Field, unknown>,
  Field extends string,
  Saved extends Versioned,
> = Readonly<{
  /** The record being changed, or null for a new one */
  record: Saved | null;
  empty: Fields;
  fieldsOf: (record: Saved) => Fields;
  /** In the order of the form, so that the first error gets the focus */
  order: readonly Field[];
  validate: (fields: Fields) => Partial<Record<Field, string>>;
  differentFields: (one: Fields, other: Fields) => Field[];
  /** The errors of the API placed in the fields, for the fields sent */
  errorsFromApi: (
    problems: readonly FieldProblem[],
    sent: Fields,
  ) => Readonly<{
    errors: Partial<Record<Field, string>>;
    unplaced: boolean;
  }>;
  /** Creates (base null) or changes the record over the version of base */
  save: (base: Saved | null, fields: Fields) => Promise<Saved>;
  /** Reads the record again, after someone else changed it */
  readAgain: (id: string) => Promise<Saved | null>;
  /** What a failure says when it has no message of its own */
  failureMessage: string;
}>;

/** What the form shows above its buttons after a save that failed. */
export type SaveProblem =
  | Readonly<{ kind: "failed"; message: string }>
  | Readonly<{ kind: "missing"; message: string }>;

/**
 * The life of a form that creates or changes a record over the API: fields
 * and their errors (on leaving a field and on saving), a single save at a
 * time, the errors the API gives placed in their fields, and a version
 * conflict that waits for the person to choose instead of saving over a
 * change made by someone else.
 */
export function useRecordEditor<
  Fields extends Record<Field, unknown>,
  Field extends string,
  Saved extends Versioned,
>(config: RecordEditorConfig<Fields, Field, Saved>) {
  const { record } = config;
  // The version the next change is made over: the record read, then each
  // version saved here, or the one chosen in a conflict.
  const [base, setBase] = useState<Saved | null>(record);
  const [fields, setFields] = useState<Fields>(() =>
    record ? config.fieldsOf(record) : config.empty,
  );
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [apiErrors, setApiErrors] = useState<Partial<Record<Field, string>>>(
    {},
  );
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<SaveProblem | null>(null);
  const [latest, setLatest] = useState<Saved | null>(null);
  const savingRef = useRef(false);

  // The screen read the record again, as after a change of situation: a
  // newer version takes the place of the base and of the fields, but only
  // when the form has nothing unsaved. With changes in the form, the base
  // stays, so that saving them meets the version conflict and the person
  // sees what changed instead of overwriting it.
  const [shown, setShown] = useState(record);
  if (record !== shown) {
    setShown(record);
    if (
      record &&
      base &&
      record.version > base.version &&
      config.differentFields(fields, config.fieldsOf(base)).length === 0
    ) {
      setBase(record);
      setFields(config.fieldsOf(record));
    }
  }

  // The record as the server has it, for what is beside the form: the one
  // just saved here, until the screen reads a newer one. It never has what
  // is only typed, and in a conflict it is the version of the other person.
  const stored =
    record && base && base.version > record.version ? base : record;

  const clientErrors = config.validate(fields);
  const errors: Partial<Record<Field, string>> = {};
  for (const field of config.order) {
    const shownError =
      submitted || touched[field] ? clientErrors[field] : undefined;
    const error = shownError ?? apiErrors[field];
    if (error !== undefined) {
      errors[field] = error;
    }
  }

  const baseFields = base ? config.fieldsOf(base) : config.empty;
  const dirty = config.differentFields(fields, baseFields).length > 0;
  const latestFields = latest ? config.fieldsOf(latest) : null;
  // What the other person changed: the fields whose saved value is no
  // longer the one this form started from.
  const changedInLatest = latestFields
    ? config.differentFields(baseFields, latestFields)
    : [];

  function setField<K extends keyof Fields>(field: K, value: Fields[K]) {
    setFields((current) => ({ ...current, [field]: value }));
    // An error of the API is about the value sent; a new value clears it.
    setApiErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field as unknown as Field];
      return next;
    });
  }

  function markTouched(field: Field, event: FocusEvent<FieldElement>) {
    // Going straight to a button of the form: the button decides.
    if (isLeavingForFormButton(event)) {
      return;
    }
    setTouched((current) => ({ ...current, [field]: true }));
  }

  function focusField(form: HTMLFormElement | null, field: Field) {
    const element = form?.elements.namedItem(field);
    if (element instanceof HTMLElement) {
      element.focus();
    }
  }

  async function submit(
    event: FormEvent<HTMLFormElement>,
    onSaved: (saved: Saved, created: boolean) => void,
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    // One save at a time: a second Enter or click waits for the first.
    if (savingRef.current || latest !== null) {
      return;
    }

    const found = config.validate(fields);
    const firstInvalid = config.order.find((field) => found[field]);
    if (firstInvalid !== undefined) {
      setSubmitted(true);
      focusField(form, firstInvalid);
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setProblem(null);
    try {
      const saved = await config.save(base, fields);
      setBase(saved);
      setFields(config.fieldsOf(saved));
      setTouched({});
      setSubmitted(false);
      setApiErrors({});
      onSaved(saved, base === null);
    } catch (error) {
      await handleFailure(error, form);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function handleFailure(error: unknown, form: HTMLFormElement | null) {
    if (!(error instanceof ServiceError)) {
      setProblem({ kind: "failed", message: config.failureMessage });
      return;
    }
    switch (error.kind) {
      case "INVALID": {
        const placed = config.errorsFromApi(error.fields, fields);
        setApiErrors(placed.errors);
        setSubmitted(true);
        const first = config.order.find((field) => placed.errors[field]);
        if (first !== undefined) {
          focusField(form, first);
        }
        if (placed.unplaced || first === undefined) {
          setProblem({ kind: "failed", message: error.message });
        }
        return;
      }
      case "OUTDATED":
        await showLatest(error);
        return;
      case "NOT_FOUND":
        setProblem({ kind: "missing", message: error.message });
        return;
      default:
        setProblem({
          kind: "failed",
          message: errorMessage(error, config.failureMessage),
        });
    }
  }

  async function showLatest(outdated: ServiceError) {
    if (base === null) {
      setProblem({ kind: "failed", message: outdated.message });
      return;
    }
    try {
      const current = await config.readAgain(base.id);
      if (current === null) {
        setProblem({
          kind: "missing",
          message: "Este cadastro não existe mais.",
        });
        return;
      }
      setLatest(current);
    } catch {
      setProblem({
        kind: "failed",
        message: `${outdated.message} A versão atual não pôde ser carregada agora; tente salvar de novo em instantes.`,
      });
    }
  }

  /** The person takes the version saved by someone else. */
  function takeLatest() {
    if (latest === null) return;
    setBase(latest);
    setFields(config.fieldsOf(latest));
    setApiErrors({});
    setTouched({});
    setSubmitted(false);
    setLatest(null);
  }

  /**
   * The person keeps what they changed here, over the version of someone
   * else: the fields they changed keep their values, and the others take
   * the current ones, so that saving does not undo the other change.
   */
  function keepMine() {
    if (latest === null || latestFields === null) return;
    const mine = config.differentFields(baseFields, fields);
    const merged = { ...latestFields };
    for (const field of mine) {
      merged[field] = fields[field];
    }
    setBase(latest);
    setFields(merged);
    setLatest(null);
  }

  /** Puts back the values of the version the form started from. */
  function discard() {
    setFields(base ? config.fieldsOf(base) : config.empty);
    setApiErrors({});
    setTouched({});
    setSubmitted(false);
    setProblem(null);
  }

  return {
    base,
    stored,
    fields,
    setField,
    errors,
    markTouched,
    submit,
    saving,
    problem,
    dirty,
    /** The version someone else saved, while the person has not chosen */
    latest,
    latestFields,
    changedInLatest,
    takeLatest,
    keepMine,
    discard,
  };
}
