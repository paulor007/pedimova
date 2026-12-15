import { Alert } from "../../../components/ui/Alert";
import { Button } from "../../../components/ui/Button";

type OutdatedAlertProps = {
  /** "produto" or "cliente" */
  noun: string;
  /** Labels of the fields the other person changed */
  changed: readonly string[];
  /** Replaces the form with the version saved by someone else */
  onUseLatest: () => void;
  /** Keeps the changes made here, over the version saved by someone else */
  onKeepMine: () => void;
};

/**
 * Someone saved this record after it was opened here (412). Nothing is
 * saved over that version until the person sees it and chooses: the fields
 * show the current values, and each button says what happens.
 */
export function OutdatedAlert({
  noun,
  changed,
  onUseLatest,
  onKeepMine,
}: OutdatedAlertProps) {
  return (
    <Alert
      tone="warning"
      role="alert"
      title={`Este ${noun} mudou depois que você o abriu`}
    >
      <p>
        {changed.length === 0
          ? "Outra pessoa salvou uma versão nova, sem mudar os campos deste formulário."
          : `Outra pessoa salvou uma versão nova. Mudaram: ${changed.join(", ")}. O valor atual aparece abaixo de cada um desses campos.`}
      </p>
      <p className="mt-1">
        Nada foi salvo. Usar a versão atual descarta o que você mudou aqui.
        Manter minhas alterações conserva o que você mudou e traz os valores
        atuais nos outros campos; depois, confira e salve.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={onUseLatest}>
          Usar a versão atual
        </Button>
        <Button variant="ghost" onClick={onKeepMine}>
          Manter minhas alterações
        </Button>
      </div>
    </Alert>
  );
}
