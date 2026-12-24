import { Power, PowerOff } from "lucide-react";
import { useRef, useState } from "react";

import { ActionMenu, type MenuAction } from "../../../components/ui/ActionMenu";
import { Alert } from "../../../components/ui/Alert";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { useToast } from "../../../components/ui/toast/useToast";
import { errorMessage } from "./errorMessage";
import { SituationBadge } from "./SituationBadge";

type SituationCardProps = {
  /** "produto" or "cliente", for the texts */
  noun: string;
  /** How the record is named in the confirmation, such as its SKU */
  name: string;
  active: boolean;
  /** What being active means for this kind of record */
  activeMeaning: string;
  /** What being inactive means for this kind of record */
  inactiveMeaning: string;
  /** Why the situation cannot change now, such as unsaved changes */
  blockedReason?: string;
  /** The secondary actions this person can take, in the menu beside it */
  moreActions: readonly MenuAction[];
  activate: () => Promise<void>;
  deactivate: () => Promise<void>;
  /** After a change: the screen reads the record again */
  onChanged: () => void;
};

/**
 * The situation of a product or a customer, and the action that changes
 * it. Deactivating asks first, with the exact verb; activating does not,
 * since it only gives back what deactivating took. Neither deletes the
 * record (RN17). What else can be done with the record waits in the menu
 * beside it, unsaved changes or not: nothing there changes the situation.
 */
export function SituationCard({
  noun,
  name,
  active,
  activeMeaning,
  inactiveMeaning,
  blockedReason,
  moreActions,
  activate,
  deactivate,
  onChanged,
}: SituationCardProps) {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [running, setRunning] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const runningRef = useRef(false);

  async function run(action: () => Promise<void>, done: string) {
    // A second click while the first runs changes nothing.
    if (runningRef.current) {
      return;
    }
    runningRef.current = true;
    setRunning(true);
    setFailure(null);
    try {
      await action();
      setConfirming(false);
      toast.success(done);
      onChanged();
    } catch (error) {
      setFailure(
        errorMessage(error, `Não foi possível mudar a situação do ${noun}.`),
      );
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  }

  return (
    <Card className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Situação</h2>
        <SituationBadge active={active} />
      </div>
      <p className="text-sm text-fg-muted">
        {active ? activeMeaning : inactiveMeaning}
      </p>

      {failure && !confirming && (
        <Alert tone="danger" role="alert">
          {failure}
        </Alert>
      )}

      <div className="grid gap-2">
        <div className="flex items-center gap-1">
          <Button
            variant="secondary"
            disabled={blockedReason !== undefined}
            loading={running && !confirming}
            loadingText={`Ativando ${noun}…`}
            aria-describedby={blockedReason ? "situacao-bloqueada" : undefined}
            onClick={() => {
              if (active) {
                setFailure(null);
                setConfirming(true);
              } else {
                void run(activate, `${capitalized(noun)} ativado.`);
              }
            }}
          >
            {active ? (
              <PowerOff aria-hidden="true" className="size-4" />
            ) : (
              <Power aria-hidden="true" className="size-4" />
            )}
            {active ? `Desativar ${noun}` : `Ativar ${noun}`}
          </Button>
          <ActionMenu label={`Mais ações do ${noun}`} actions={moreActions} />
        </div>
        {blockedReason && (
          <p id="situacao-bloqueada" className="text-sm text-fg-muted">
            {blockedReason}
          </p>
        )}
      </div>

      <ConfirmDialog
        open={confirming}
        title={`Desativar o ${noun} ${name}?`}
        description={inactiveMeaning}
        confirmLabel={`Desativar ${noun}`}
        confirmingLabel="Desativando…"
        cancelLabel={`Manter ${noun} ativo`}
        tone="danger"
        confirming={running}
        error={failure ?? undefined}
        onConfirm={() =>
          void run(deactivate, `${capitalized(noun)} desativado.`)
        }
        onClose={() => {
          setConfirming(false);
          setFailure(null);
        }}
      />
    </Card>
  );
}

function capitalized(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
