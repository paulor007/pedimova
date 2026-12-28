import { useRef, useState } from "react";

import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { TextAreaField } from "../../../components/ui/TextAreaField";
import { ORDER_STATUS } from "../../../domain/orderStatus";
import { formatCents } from "../../../lib/money";
import {
  CANCELLATION_RULES,
  type OrderDetail,
  type OrderRecord,
} from "../../../services/orderService";
import { ServiceError } from "../../../services/serviceCall";
import { useServices } from "../../../services/servicesContext";
import { errorMessage } from "../records/errorMessage";

const MAX_REASON = CANCELLATION_RULES.reason.maxLength;

type CancelOrderDialogProps = {
  open: boolean;
  /** The order as the screen has it now: the cancellation is over it (RN23) */
  order: OrderRecord;
  onClose: () => void;
  onCancelled: (detail: OrderDetail) => void;
  /** Someone, or the platform, changed the order first */
  onOutdated: () => void;
};

/** Cancels an order that was not shipped, always with a reason (RF16). */
export function CancelOrderDialog({
  open,
  order,
  onClose,
  onCancelled,
  onOutdated,
}: CancelOrderDialogProps) {
  const { orders } = useServices();
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const cancellingRef = useRef(false);
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  function close() {
    setReason("");
    setMissing(false);
    setFailure(null);
    onClose();
  }

  async function cancel() {
    // One at a time: a second Enter waits for the first.
    if (cancellingRef.current) {
      return;
    }
    if (reason.trim() === "") {
      setMissing(true);
      reasonRef.current?.focus();
      return;
    }
    cancellingRef.current = true;
    setCancelling(true);
    setFailure(null);
    try {
      const detail = await orders.cancel(order, reason.trim());
      close();
      onCancelled(detail);
    } catch (error) {
      setFailure(
        errorMessage(error, "Não foi possível cancelar o pedido agora."),
      );
      if (error instanceof ServiceError && error.kind === "OUTDATED") {
        onOutdated();
      }
    } finally {
      cancellingRef.current = false;
      setCancelling(false);
    }
  }

  return (
    <ConfirmDialog
      open={open}
      title={`Cancelar o pedido ${order.number}?`}
      description={
        <>
          Situação agora: <strong>{ORDER_STATUS[order.status].label}</strong>. O
          estoque volta a ter as unidades separadas para ele, e o cancelamento
          não pode ser desfeito.
          {(order.status === "PAID" || order.status === "PICKING") && (
            <>
              {" "}
              <strong>
                O pagamento de {formatCents(order.totalCents)} será devolvido
                por inteiro ao cliente.
              </strong>
            </>
          )}
        </>
      }
      confirmLabel="Cancelar pedido"
      confirmingLabel="Cancelando…"
      cancelLabel="Manter pedido"
      confirming={cancelling}
      error={failure ?? undefined}
      onConfirm={() => void cancel()}
      onClose={close}
    >
      <TextAreaField
        ref={reasonRef}
        label="Motivo"
        name="motivo"
        required
        rows={3}
        maxLength={MAX_REASON}
        value={reason}
        onChange={(event) => {
          setReason(event.target.value);
          setMissing(false);
        }}
        hint={`${reason.length} de ${MAX_REASON} caracteres`}
        error={missing ? "Escreva o motivo do cancelamento." : undefined}
      />
    </ConfirmDialog>
  );
}
