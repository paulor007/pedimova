import type { Ref } from "react";

import { maskDocument } from "../../../lib/documents";
import type { CustomerSummary } from "../../../services/customerService";
import { useServices } from "../../../services/servicesContext";
import { RecordPicker } from "../records/RecordPicker";

type CustomerPickerProps = {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  /** Only who can place an order (RN01) */
  activeOnly?: boolean;
  onPick: (customer: CustomerSummary) => void;
};

/** Finds a customer by the name or by the document. */
export function CustomerPicker({
  activeOnly = false,
  ...props
}: CustomerPickerProps) {
  const { customers } = useServices();

  return (
    <RecordPicker<CustomerSummary>
      {...props}
      name="cliente"
      placeholder="Nome, CPF ou CNPJ"
      emptyMessage={
        activeOnly
          ? "Nenhum cliente ativo com esse nome ou documento."
          : "Nenhum cliente com esse nome ou documento."
      }
      search={async (search, signal) =>
        (
          await customers.list(
            { search, active: activeOnly || undefined },
            { signal },
          )
        ).items
      }
      getKey={(customer) => customer.id}
      renderOption={(customer) => (
        <>
          <span className="block font-medium text-fg wrap-anywhere">
            {customer.name}
          </span>
          <span className="font-mono text-xs text-fg-muted">
            {maskDocument(customer.document)}
          </span>
        </>
      )}
    />
  );
}
