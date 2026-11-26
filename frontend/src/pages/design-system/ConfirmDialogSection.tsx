import { useRef, useState } from "react";

import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog";
import { isLeavingForFormButton } from "../../components/ui/fieldBlur";
import { TextAreaField } from "../../components/ui/TextAreaField";
import { useToast } from "../../components/ui/toast/useToast";
import { wait } from "../../lib/wait";

const REASON_MAX = 200;

/** Cancelling a paid order: reason required and a warning about the refund. */
function CancelOrderDemo() {
  const toast = useToast();
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonTouched, setReasonTouched] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string>();
  const [simulateFailure, setSimulateFailure] = useState(false);

  const reasonError =
    reason.trim() === "" ? "Informe o motivo do cancelamento." : undefined;

  function openDialog() {
    // Every opening starts clean.
    setReason("");
    setReasonTouched(false);
    setAttempted(false);
    setError(undefined);
    setOpen(true);
  }

  async function handleConfirm() {
    if (reasonError) {
      setAttempted(true);
      reasonRef.current?.focus();
      return;
    }

    setError(undefined);
    setConfirming(true);
    await wait(1500);
    setConfirming(false);

    if (simulateFailure) {
      setError(
        "Não foi possível cancelar o pedido. Nada foi alterado; tente de novo.",
      );
      return;
    }

    setOpen(false);
    toast.success("Pedido cancelado.");
  }

  return (
    <div className="grid gap-3">
      <h3 className="text-lg font-semibold">Cancelar pedido já pago</h3>

      <p className="text-sm text-fg-muted">
        Ação destrutiva, com motivo obrigatório e aviso de estorno.
      </p>

      <div className="flex flex-wrap items-center gap-4">
        <Button variant="secondary" onClick={openDialog}>
          Cancelar pedido
        </Button>

        <label className="flex min-h-11 items-center gap-2 text-sm text-fg-muted">
          <input
            type="checkbox"
            checked={simulateFailure}
            onChange={(event) => setSimulateFailure(event.target.checked)}
            className="size-4 accent-accent"
          />
          Simular falha ao cancelar
        </label>
      </div>

      <ConfirmDialog
        open={open}
        title="Cancelar o pedido 1042?"
        description={
          <>
            O pedido já foi pago. Ao cancelar, os <strong>R$ 1.463,50</strong>{" "}
            serão estornados ao cliente e o estoque reservado volta a ficar
            disponível. Essa ação não pode ser desfeita.
          </>
        }
        confirmLabel="Cancelar pedido"
        confirmingLabel="Cancelando…"
        cancelLabel="Manter pedido"
        confirming={confirming}
        error={error}
        onConfirm={handleConfirm}
        onClose={() => setOpen(false)}
      >
        <TextAreaField
          ref={reasonRef}
          label="Motivo do cancelamento"
          name="reason"
          required
          maxLength={REASON_MAX}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          onBlur={(event) => {
            if (!isLeavingForFormButton(event)) {
              setReasonTouched(true);
            }
          }}
          hint="Fica registrado no histórico do pedido."
          error={attempted || reasonTouched ? reasonError : undefined}
          className="min-h-24"
        />
      </ConfirmDialog>
    </div>
  );
}

/** Restoring the failure lab: important effect, nothing to fill in. */
function RestoreLabDemo() {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);

  async function handleConfirm() {
    setConfirming(true);
    await wait(800);
    setConfirming(false);
    setOpen(false);
    toast.success("Laboratório restaurado.");
  }

  return (
    <div className="grid gap-3">
      <h3 className="text-lg font-semibold">Restaurar tudo</h3>

      <p className="text-sm text-fg-muted">
        Efeito importante, sem nada para preencher.
      </p>

      <div>
        <Button variant="secondary" onClick={() => setOpen(true)}>
          Restaurar tudo
        </Button>
      </div>

      <ConfirmDialog
        open={open}
        title="Restaurar o laboratório?"
        description="As falhas ligadas são desligadas e o pagamento volta a funcionar normalmente. Os pedidos de teste já criados continuam como estão."
        confirmLabel="Restaurar tudo"
        confirmingLabel="Restaurando…"
        tone="primary"
        confirming={confirming}
        onConfirm={handleConfirm}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}

/** Confirmation window for destructive and important actions. */
export function ConfirmDialogSection() {
  return (
    <section id="confirmacao" className="mt-12">
      <h2 className="text-xl font-semibold">Janela de confirmação</h2>

      <p className="mt-1 text-sm text-fg-muted">
        Diz o efeito da ação antes de executá-la; o botão repete o verbo exato.
      </p>

      <Card className="mt-6 grid gap-8 md:grid-cols-2">
        <CancelOrderDemo />
        <RestoreLabDemo />
      </Card>
    </section>
  );
}
