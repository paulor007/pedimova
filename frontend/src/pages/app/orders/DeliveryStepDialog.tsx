import { useRef, useState } from "react";

import { ConfirmDialog } from "../../../components/ui/ConfirmDialog";
import { TextField } from "../../../components/ui/TextField";
import { formatCount } from "../../../lib/count";
import {
  SHIPMENT_RULES,
  type OrderDetail,
  type OrderRecord,
} from "../../../services/orderService";
import { useServices } from "../../../services/servicesContext";
import { useOrderChange } from "./useOrderChange";

const MAX_CODE = SHIPMENT_RULES.trackingCode.maxLength;
const CODE = new RegExp(`^(?:${SHIPMENT_RULES.trackingCode.pattern})?$`);

type DeliveryStepDialogProps = {
  step: "SHIP" | "DELIVER";
  open: boolean;
  /** The order as the screen has it now: the step is over it (RN23) */
  order: OrderRecord;
  onClose: () => void;
  onDone: (detail: OrderDetail) => void;
  /** Someone changed the order first */
  onOutdated: () => void;
};

/** Sends an order off, or ends it: neither can be undone (RF15, RN15). */
export function DeliveryStepDialog({
  step,
  open,
  order,
  onClose,
  onDone,
  onOutdated,
}: DeliveryStepDialogProps) {
  const { orders } = useServices();
  const { changing, failure, change, forget } = useOrderChange(onOutdated);
  const [code, setCode] = useState("");
  const [wrong, setWrong] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);
  const shipping = step === "SHIP";

  function close() {
    setCode("");
    setWrong(false);
    forget();
    onClose();
  }

  async function confirm() {
    const trackingCode = code.trim();
    if (!CODE.test(trackingCode)) {
      setWrong(true);
      codeRef.current?.focus();
      return;
    }
    const detail = await change(
      () =>
        shipping
          ? orders.ship(order, trackingCode || null)
          : orders.confirmDelivery(order),
      "Não foi possível mudar o pedido agora.",
    );
    if (detail) {
      close();
      onDone(detail);
    }
  }

  return (
    <ConfirmDialog
      open={open}
      tone="primary"
      title={
        shipping
          ? `Marcar o pedido ${order.number} como enviado?`
          : `Confirmar a entrega do pedido ${order.number}?`
      }
      description={
        shipping
          ? `${formatCount(order.itemCount, "unidade sai", "unidades saem")} do estoque, e o pedido não poderá mais ser cancelado.`
          : "O pedido termina como Entregue, e isso não pode ser desfeito."
      }
      confirmLabel={shipping ? "Marcar como enviado" : "Confirmar entrega"}
      confirmingLabel={shipping ? "Enviando…" : "Confirmando…"}
      confirming={changing}
      error={failure ?? undefined}
      onConfirm={() => void confirm()}
      onClose={close}
    >
      {shipping && (
        <TextField
          ref={codeRef}
          label="Código de rastreio (opcional)"
          name="rastreio"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={MAX_CODE}
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            setWrong(false);
          }}
          hint="O da transportadora, se houver."
          error={wrong ? "Use só letras, números e hífen." : undefined}
        />
      )}
    </ConfirmDialog>
  );
}
