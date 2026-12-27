import { useRef, useState } from "react";

import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { TextField } from "../../../components/ui/TextField";
import { ServiceError } from "../../../services/serviceCall";
import { errorMessage } from "./errorMessage";

export type Deletion = Readonly<{
  /** What identifies the record for people: its SKU, CPF or CNPJ */
  code: Readonly<{ label: string; value: string }>;
  /** How the API writes what was typed, such as a CPF without punctuation */
  normalize: (typed: string) => string;
  /** Deletes the record as it is stored, confirmed by what was typed */
  run: (confirmation: string) => Promise<void>;
  /** The record is gone, by this deletion or by an earlier one */
  onGone: (message: string) => void;
}>;

type DeletionDialogProps = {
  open: boolean;
  /** "produto" or "cliente", for the texts */
  noun: string;
  /** How the record is named in the question, such as its SKU */
  name: string;
  deletion: Deletion;
  onClose: () => void;
  /** Nothing was deleted, and the record is not what this screen shows */
  onRefused: (message: string) => void;
};

/**
 * Asks before deleting a record for good (RN17): the button only works once
 * the person types the code of the record as it is stored, and the API
 * compares it again. A failure of the network keeps the window open, since
 * trying again is safe: a record already gone answers as gone.
 */
export function DeletionDialog({
  open,
  noun,
  name,
  deletion,
  onClose,
  onRefused,
}: DeletionDialogProps) {
  const { code, normalize } = deletion;
  const [typed, setTyped] = useState("");
  const [running, setRunning] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const runningRef = useRef(false);
  const matches = normalize(typed) === normalize(code.value);

  function close() {
    setTyped("");
    setFailure(null);
    onClose();
  }

  async function run() {
    // A second Enter while the first runs, or a submit without the button.
    if (runningRef.current || !matches) {
      return;
    }
    runningRef.current = true;
    setRunning(true);
    setFailure(null);
    try {
      await deletion.run(normalize(typed));
      close();
      deletion.onGone(`${capitalized(noun)} ${name} excluído.`);
    } catch (error) {
      const kind = error instanceof ServiceError ? error.kind : null;
      const message = errorMessage(
        error,
        `Não foi possível excluir o ${noun} agora.`,
      );
      if (kind === "NOT_FOUND") {
        close();
        deletion.onGone(`${capitalized(noun)} ${name} já não existe mais.`);
      } else if (kind === "IN_USE" || kind === "OUTDATED") {
        close();
        onRefused(message);
      } else {
        setFailure(message);
      }
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  }

  return (
    <ConfirmDialog
      open={open}
      title={`Excluir definitivamente o ${noun} ${name}?`}
      description="O cadastro deixa de existir, e isso não pode ser desfeito. Se ele só não deve entrar em novos pedidos, desative-o."
      confirmLabel="Excluir definitivamente"
      confirmingLabel="Excluindo…"
      cancelLabel={`Manter ${noun}`}
      tone="danger"
      confirming={running}
      confirmDisabled={!matches}
      error={failure ?? undefined}
      onConfirm={() => void run()}
      onClose={close}
    >
      <TextField
        label={`${code.label} do ${noun}`}
        hint={`Digite ${code.value} para confirmar.`}
        required
        readOnly={running}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
    </ConfirmDialog>
  );
}

function capitalized(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
