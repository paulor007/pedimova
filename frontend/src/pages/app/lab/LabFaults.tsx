import { useId, useState } from "react";

import { Alert } from "../../../components/ui/Alert";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { Switch } from "../../../components/ui/Switch";
import { useToast } from "../../../components/ui/toast/useToast";
import {
  LAB_FAULT,
  LAB_FAULTS,
  type LabFault,
  type LabSession,
} from "../../../domain/lab";
import { useServices } from "../../../services/servicesContext";
import { TimeLeft } from "../payments/TimeLeft";
import { errorMessage } from "../records/errorMessage";

type LabFaultsProps = Readonly<{
  session: LabSession;
  /** Something changed, or could not: what is on now has to be read again */
  onChanged: () => void;
}>;

/** What the session breaks, each fault with its switch (RN27, RN29). */
export function LabFaults({ session, onChanged }: LabFaultsProps) {
  const { lab } = useServices();
  const toast = useToast();
  const [changing, setChanging] = useState<LabFault | null>(null);
  const [failure, setFailure] = useState<string>();
  const [asking, setAsking] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [restoreFailure, setRestoreFailure] = useState<string>();

  async function change(fault: LabFault, on: boolean) {
    // One at a time: a second click waits for the first.
    if (changing !== null) {
      return;
    }
    setChanging(fault);
    setFailure(undefined);
    try {
      await (on ? lab.turnOn(fault) : lab.turnOff(fault));
    } catch (error) {
      setFailure(errorMessage(error, "Não foi possível mudar a falha agora."));
    } finally {
      setChanging(null);
      onChanged();
    }
  }

  async function restore() {
    setRestoring(true);
    setRestoreFailure(undefined);
    try {
      await lab.restore();
      setAsking(false);
      toast.success("Todas as falhas da sessão foram desligadas.");
    } catch (error) {
      setRestoreFailure(
        errorMessage(error, "Não foi possível restaurar agora."),
      );
    } finally {
      setRestoring(false);
      onChanged();
    }
  }

  return (
    <Card
      role="region"
      aria-labelledby="falhas"
      className="grid min-w-0 content-start gap-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 flex-1 basis-64 gap-1">
          <h2 id="falhas" className="text-lg font-semibold">
            Falhas controladas
          </h2>
          <p className="text-sm text-fg-muted">
            Valem só para os pedidos criados nesta sessão, e cada uma se desliga
            sozinha em 10 minutos.
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() => {
            setRestoreFailure(undefined);
            setAsking(true);
          }}
        >
          Restaurar tudo
        </Button>
      </div>

      {failure && (
        <Alert tone="danger" role="alert">
          {failure}
        </Alert>
      )}

      <ul className="divide-y divide-line">
        {LAB_FAULTS.map((fault) => (
          <li key={fault} className="py-4 first:pt-0 last:pb-0">
            <FaultLine
              fault={fault}
              until={
                session.faults.find((active) => active.fault === fault)?.until
              }
              changing={changing === fault}
              onChange={(on) => void change(fault, on)}
            />
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={asking}
        title="Restaurar tudo?"
        description="Todas as falhas desta sessão são desligadas agora. Os pedidos continuam de onde estão, e as mensagens que já foram para a DLQ esperam a sua decisão na tela Eventos."
        confirmLabel="Restaurar tudo"
        confirmingLabel="Restaurando…"
        cancelLabel="Manter como está"
        tone="primary"
        confirming={restoring}
        error={restoreFailure}
        onConfirm={() => void restore()}
        onClose={() => setAsking(false)}
      />
    </Card>
  );
}

type FaultLineProps = Readonly<{
  fault: LabFault;
  /** Until when it is on; undefined when it is off */
  until: string | undefined;
  changing: boolean;
  onChange: (on: boolean) => void;
}>;

function FaultLine({ fault, until, changing, onChange }: FaultLineProps) {
  const id = useId();
  const { label, effect } = LAB_FAULT[fault];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 text-sm">
      <h3 id={`${id}-nome`} className="font-medium text-fg">
        {label}
      </h3>
      <Switch
        checked={until !== undefined}
        labelledBy={`${id}-nome`}
        describedBy={`${id}-efeito`}
        changing={changing}
        onChange={onChange}
      />
      {/* On a phone it needs the whole line. */}
      <div className="grid gap-1 max-sm:col-span-2">
        <p id={`${id}-efeito`} className="text-fg-muted">
          {effect}
        </p>
        {until !== undefined && (
          <p className="text-warning">
            Desliga sozinha em <TimeLeft until={until} />
          </p>
        )}
      </div>
    </div>
  );
}
