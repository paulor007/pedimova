import { MaskedTextField } from "../../../components/ui/MaskedTextField";
import { TextField } from "../../../components/ui/TextField";
import { TEST_CARDS } from "../../../domain/testCards";
import { maskCardExpiry, maskCardNumber } from "../../../lib/masks";
import type { CardInput } from "../../../services/paymentService";
import { CARD_FIELD, MAX_HOLDER, type CardErrors } from "./orderForm";

type CardFieldsProps = {
  card: CardInput;
  errors: CardErrors;
  onChange: (field: keyof CardInput, value: string) => void;
};

/**
 * The card of an order (T05). Only test numbers are taken, and the browser
 * is asked not to offer the ones it keeps of the person.
 */
export function CardFields({ card, errors, onChange }: CardFieldsProps) {
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]">
        <MaskedTextField
          label="Número do cartão"
          name={CARD_FIELD.number}
          required
          autoComplete="off"
          placeholder="0000 0000 0000 0000"
          mask={maskCardNumber}
          value={card.number}
          onValueChange={(number) => onChange("number", number)}
          error={errors.number}
        />
        <MaskedTextField
          label="Validade"
          name={CARD_FIELD.expiry}
          required
          autoComplete="off"
          placeholder="MM/AA"
          mask={maskCardExpiry}
          value={card.expiry}
          onValueChange={(expiry) => onChange("expiry", expiry)}
          error={errors.expiry}
        />
      </div>
      <TextField
        label="Nome no cartão"
        name={CARD_FIELD.holder}
        required
        autoComplete="off"
        maxLength={MAX_HOLDER}
        value={card.holder}
        onChange={(event) => onChange("holder", event.target.value)}
        error={errors.holder}
      />

      <section
        aria-label="Cartões de teste"
        className="grid gap-3 rounded-control border border-line p-4 text-sm"
      >
        <p className="text-fg-muted">
          Só estes números de teste são aceitos, com qualquer nome e validade.
          Nunca digite um cartão de verdade.
        </p>
        <ul className="grid gap-2">
          {TEST_CARDS.map(({ number, approved, label }) => (
            <li
              key={number}
              className="flex flex-wrap items-baseline justify-between gap-x-4"
            >
              <span className="font-mono whitespace-nowrap">
                {maskCardNumber(number)}
              </span>
              <span className={approved ? "text-success" : "text-danger"}>
                {approved ? "Aprova" : "Recusa"} ({label})
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
