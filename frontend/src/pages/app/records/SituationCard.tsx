import { Power, PowerOff, Trash2 } from "lucide-react";
import { useRef, useState } from "react";

import { ActionMenu, type MenuAction } from "../../../components/ui/ActionMenu";
import { Alert } from "../../../components/ui/Alert";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { useToast } from "../../../components/ui/toast/useToast";
import { DeletionDialog, type Deletion } from "./DeletionDialog";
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
  /**
   * For who may delete the record: how to, or why it cannot be deleted any
   * more, such as after its first order. The others see neither.
   */
  deletion?: Deletion | Readonly<{ refusal: string }>;
  activate: () => Promise<void>;
  deactivate: () => Promise<void>;
  /** After a change: the screen reads the record again */
  onChanged: () => void;
};

/**
 * The situation of a product or a customer, and the action that changes
 * it. Deactivating asks first, with the exact verb; activating does not,
 * since it only gives back what deactivating took. What else can be done
 * with the record waits in the menu beside it. Copying works with unsaved
 * changes or not; deleting, the last one, waits for them as the situation
 * does, and only exists for a record never used (RN17).
 */
export function SituationCard({
  noun,
  name,
  active,
  activeMeaning,
  inactiveMeaning,
  blockedReason,
  moreActions,
  deletion,
  activate,
  deactivate,
  onChanged,
}: SituationCardProps) {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [running, setRunning] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const runningRef = useRef(false);
  const canDelete = deletion !== undefined && "run" in deletion;
  const actions: readonly MenuAction[] = canDelete
    ? [
        ...moreActions,
        {
          label: "Excluir definitivamente",
          icon: Trash2,
          tone: "danger",
          disabled: blockedReason !== undefined,
          onSelect: () => {
            setFailure(null);
            setDeleting(true);
          },
        },
      ]
    : moreActions;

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
          <ActionMenu label={`Mais ações do ${noun}`} actions={actions} />
        </div>
        {blockedReason && (
          <p id="situacao-bloqueada" className="text-sm text-fg-muted">
            {blockedReason}
          </p>
        )}
        {deletion && "refusal" in deletion && (
          <p className="text-sm text-fg-muted">{deletion.refusal}</p>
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

      {canDelete && (
        <DeletionDialog
          open={deleting}
          noun={noun}
          name={name}
          deletion={deletion}
          onClose={() => setDeleting(false)}
          onRefused={(message) => {
            setFailure(message);
            onChanged();
          }}
        />
      )}
    </Card>
  );
}

function capitalized(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
