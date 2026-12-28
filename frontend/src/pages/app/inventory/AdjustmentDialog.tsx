import { useRef, useState, type FocusEvent } from "react";

import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { SelectField } from "../../../components/ui/SelectField";
import { TextAreaField } from "../../../components/ui/TextAreaField";
import { TextField } from "../../../components/ui/TextField";
import {
  isLeavingForFormButton,
  type FieldElement,
} from "../../../components/ui/fieldBlur";
import { useToast } from "../../../components/ui/toast/useToast";
import { STOCK_ADJUSTMENT_TYPE } from "../../../domain/inventory";
import { formatCount } from "../../../lib/count";
import {
  ADJUSTMENT_FIELD_RULES,
  type StockRow,
} from "../../../services/inventoryService";
import { ServiceError } from "../../../services/serviceCall";
import { useServices } from "../../../services/servicesContext";
import { errorMessage } from "../records/errorMessage";
import {
  ADJUSTMENT_FIELDS,
  EMPTY_ADJUSTMENT,
  adjustmentErrorsFromApi,
  adjustmentOf,
  availableAfter,
  quantityInput,
  validateAdjustment,
  type AdjustmentErrors,
  type AdjustmentField,
  type AdjustmentFields,
} from "./adjustmentForm";

const TYPE_OPTIONS = (["ENTRY", "LOSS", "COUNT_CORRECTION"] as const).map(
  (type) => ({ value: type, label: STOCK_ADJUSTMENT_TYPE[type].label }),
);

const COUNTED_OPTIONS = [
  { value: "MORE", label: "Unidades a mais" },
  { value: "FEWER", label: "Unidades a menos" },
];

const MAX_REASON = ADJUSTMENT_FIELD_RULES.reason.maxLength;

type AdjustmentDialogProps = {
  /** The product to adjust, with its balance; without one, it is closed */
  product: StockRow | undefined;
  /**
   * The window closes. The stock may have changed when an adjustment was
   * made, or when an answer never came to say whether it was.
   */
  onClose: (mayHaveChanged: boolean) => void;
  /** The balance shown is not the one of the stock any more */
  onOutdated: () => void;
};

/**
 * Changes the units of a product (RF09), with a reason (RN09). The window
 * has one key for all its attempts: trying again after an answer that never
 * came does not adjust the stock twice, since the API knows the key.
 */
export function AdjustmentDialog({
  product,
  onClose,
  onOutdated,
}: AdjustmentDialogProps) {
  const { inventory } = useServices();
  const toast = useToast();
  const [fields, setFields] = useState<AdjustmentFields>(EMPTY_ADJUSTMENT);
  const [touched, setTouched] = useState<
    Partial<Record<AdjustmentField, boolean>>
  >({});
  const [apiErrors, setApiErrors] = useState<AdjustmentErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const attemptedRef = useRef(false);
  const keyRef = useRef<string | null>(null);
  const typeRef = useRef<HTMLSelectElement>(null);

  const found = product ? validateAdjustment(fields, product) : {};
  const errors: AdjustmentErrors = {};
  for (const field of ADJUSTMENT_FIELDS) {
    const error =
      (touched[field] ? found[field] : undefined) ?? apiErrors[field];
    if (error !== undefined) {
      errors[field] = error;
    }
  }
  const after = product ? availableAfter(fields, product) : null;

  function setField<Field extends AdjustmentField>(
    field: Field,
    value: AdjustmentFields[Field],
  ) {
    setFields((current) => ({ ...current, [field]: value }));
    // An error of the API is about the values sent; a new one clears it.
    setApiErrors({});
  }

  const blur =
    (field: AdjustmentField) => (event: FocusEvent<FieldElement>) => {
      if (!isLeavingForFormButton(event)) {
        setTouched((current) => ({ ...current, [field]: true }));
      }
    };

  function focusField(field: AdjustmentField) {
    const element = typeRef.current?.form?.elements.namedItem(field);
    if (element instanceof HTMLElement) {
      element.focus();
    }
  }

  function showErrors(first: AdjustmentField | undefined) {
    setTouched({ type: true, counted: true, quantity: true, reason: true });
    if (first !== undefined) {
      focusField(first);
    }
  }

  function close() {
    const mayHaveChanged = attemptedRef.current;
    setFields(EMPTY_ADJUSTMENT);
    setTouched({});
    setApiErrors({});
    setFailure(null);
    attemptedRef.current = false;
    keyRef.current = null;
    onClose(mayHaveChanged);
  }

  async function adjust() {
    // One at a time: a second Enter waits for the first.
    if (savingRef.current || !product) {
      return;
    }
    const adjustment = adjustmentOf(fields);
    const firstInvalid = ADJUSTMENT_FIELDS.find((field) => found[field]);
    if (adjustment === null || firstInvalid !== undefined) {
      showErrors(firstInvalid);
      return;
    }

    savingRef.current = true;
    attemptedRef.current = true;
    keyRef.current ??= crypto.randomUUID();
    setSaving(true);
    setFailure(null);
    try {
      const movement = await inventory.adjust({
        key: keyRef.current,
        productId: product.productId,
        adjustment,
        quantity: Number(fields.quantity),
        reason: fields.reason.trim(),
      });
      close();
      toast.success(
        `Estoque ajustado: ${product.sku} com ${formatCount(movement.availableAfter, "unidade disponível", "unidades disponíveis")}.`,
      );
    } catch (error) {
      handleFailure(error);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function handleFailure(error: unknown) {
    const kind = error instanceof ServiceError ? error.kind : null;
    if (error instanceof ServiceError && kind === "INVALID") {
      const placed = adjustmentErrorsFromApi(error.fields);
      const first = ADJUSTMENT_FIELDS.find((field) => placed.errors[field]);
      setApiErrors(placed.errors);
      showErrors(first);
      if (first !== undefined && !placed.unplaced) {
        return;
      }
    }
    if (kind === "ALREADY_RECORDED") {
      // That key is spent: what the person decides now is another adjustment.
      keyRef.current = null;
    }
    if (kind === "OUTDATED" || kind === "ALREADY_RECORDED") {
      onOutdated();
    }
    setFailure(
      errorMessage(error, "Não foi possível ajustar o estoque agora."),
    );
  }

  return (
    <ConfirmDialog
      open={product !== undefined}
      title={`Ajustar o estoque de ${product?.sku ?? ""}?`}
      description={
        product && (
          <>
            {product.name}: {product.physical} no depósito, {product.reserved}{" "}
            para pedidos e <strong>{product.available}</strong> disponíveis. O
            ajuste fica nas movimentações, com o seu nome.
          </>
        )
      }
      confirmLabel="Ajustar estoque"
      confirmingLabel="Ajustando…"
      tone="primary"
      confirming={saving}
      error={failure ?? undefined}
      onConfirm={() => void adjust()}
      onClose={close}
    >
      <SelectField
        ref={typeRef}
        label="Tipo de ajuste"
        name="type"
        required
        options={TYPE_OPTIONS}
        value={fields.type}
        onChange={(event) =>
          setField("type", event.target.value as AdjustmentFields["type"])
        }
        onBlur={blur("type")}
        error={errors.type}
      />
      {fields.type === "COUNT_CORRECTION" && (
        <SelectField
          label="A contagem encontrou"
          name="counted"
          required
          placeholder="Escolha"
          options={COUNTED_OPTIONS}
          value={fields.counted}
          onChange={(event) =>
            setField(
              "counted",
              event.target.value as AdjustmentFields["counted"],
            )
          }
          onBlur={blur("counted")}
          error={errors.counted}
        />
      )}
      <TextField
        label="Quantidade"
        name="quantity"
        required
        inputMode="numeric"
        autoComplete="off"
        value={fields.quantity}
        onChange={(event) =>
          setField("quantity", quantityInput(event.target.value))
        }
        onBlur={blur("quantity")}
        hint={
          after !== null && after >= 0
            ? `Disponível depois do ajuste: ${after}`
            : "Quantas unidades entram ou saem."
        }
        error={errors.quantity}
      />
      <TextAreaField
        label="Motivo"
        name="reason"
        required
        rows={3}
        maxLength={MAX_REASON}
        value={fields.reason}
        onChange={(event) => setField("reason", event.target.value)}
        onBlur={blur("reason")}
        hint={`${fields.reason.length} de ${MAX_REASON} caracteres`}
        error={errors.reason}
      />
    </ConfirmDialog>
  );
}
