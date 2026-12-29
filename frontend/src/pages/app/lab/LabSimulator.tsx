import { useRef, useState } from "react";

import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { Skeleton } from "../../../components/ui/Skeleton";
import { TextLink } from "../../../components/ui/TextLink";
import { useToast } from "../../../components/ui/toast/useToast";
import { formatCents } from "../../../lib/money";
import type { PaymentSummary } from "../../../services/paymentService";
import { useServices } from "../../../services/servicesContext";
import { orderPath } from "../orders/orderPaths";
import { PaymentStatusBadge } from "../payments/PaymentStatusBadge";
import { TimeLeft } from "../payments/TimeLeft";
import { paymentPath } from "../payments/paymentPaths";
import { errorMessage } from "../records/errorMessage";
import { PanelPart } from "../records/PanelPart";
import { useFreshLoad } from "../records/useFreshLoad";

/** A PIX lives two minutes here: the screen follows it closely. */
const PAUSE_MS = 3_000;

type Act = "PAY" | "REFUSE" | "REPEAT";

const ACT: Record<Act, { label: string; about: string; done: string }> = {
  PAY: {
    label: "Pagar",
    about: "Pagar o PIX",
    done: "Pagamento enviado. A confirmação do provedor chega em instantes.",
  },
  REFUSE: {
    label: "Recusar",
    about: "Recusar o PIX",
    done: "Recusa enviada. A confirmação do provedor chega em instantes.",
  },
  REPEAT: {
    label: "Reenviar confirmação",
    about: "Reenviar confirmação",
    done: "Confirmação reenviada. No pagamento, ela aparece como ignorada.",
  },
};

/** What can be played on a charge: to answer it, or to say the answer again. */
function actsOn({ status }: PaymentSummary): readonly Act[] {
  switch (status) {
    case "AWAITING_PAYMENT":
      return ["PAY", "REFUSE"];
    case "APPROVED":
    case "DECLINED":
    case "REFUNDED":
      return ["REPEAT"];
    default:
      return [];
  }
}

/** The customer and the provider of the PIX of the session (RF31). */
export function LabSimulator({ code }: { code: string }) {
  const { payments } = useServices();
  const toast = useToast();
  const [playing, setPlaying] = useState<{ id: string; act: Act } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const charges = useFreshLoad(
    `charges of ${code}`,
    async (signal) =>
      (await payments.list({ labSession: code, methods: ["PIX"] }, { signal }))
        .items,
    PAUSE_MS,
  );

  async function play(act: Act, { id }: PaymentSummary) {
    // One at a time: a second click waits for the first.
    if (playing !== null) {
      return;
    }
    setPlaying({ id, act });
    try {
      await {
        PAY: payments.simulatePayment,
        REFUSE: payments.simulateRefusal,
        REPEAT: payments.repeatConfirmation,
      }[act](id);
      toast.success(ACT[act].done);
      if (act !== "REPEAT") {
        // The button goes away with the news, and the focus stays around.
        listRef.current?.focus();
      }
    } catch (error) {
      toast.error(errorMessage(error, "Não foi possível fazer isso agora."));
    } finally {
      setPlaying(null);
      charges.retry();
    }
  }

  return (
    <Card
      ref={listRef}
      tabIndex={-1}
      role="region"
      aria-labelledby="simulador"
      className="grid min-w-0 content-start gap-4 outline-none"
    >
      <div className="grid gap-1">
        <h2 id="simulador" className="text-lg font-semibold">
          Simulador do provedor
        </h2>
        <p className="text-sm text-fg-muted">
          As cobranças PIX desta sessão. Aqui você faz o papel do cliente e do
          provedor; nenhum dinheiro se move.
        </p>
      </div>

      <div>
        <PanelPart part={charges} placeholder={<Skeleton className="h-20" />}>
          {(found) =>
            found.length === 0 ? (
              <p className="text-sm">Nenhuma cobrança PIX nesta sessão.</p>
            ) : (
              <ul
                aria-label="Cobranças PIX da sessão"
                className="divide-y divide-line"
              >
                {found.map((payment) => (
                  <li
                    key={payment.id}
                    className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4 first:pt-0 last:pb-0"
                  >
                    <div className="grid min-w-0 gap-1.5 text-sm">
                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <TextLink to={orderPath(payment.orderNumber)}>
                          Pedido {payment.orderNumber}
                        </TextLink>
                        <span className="font-semibold tabular-nums">
                          {formatCents(payment.amountCents)}
                        </span>
                        <PaymentStatusBadge status={payment.status} />
                      </p>
                      <p className="text-fg-muted">
                        {payment.status === "AWAITING_PAYMENT" &&
                          payment.expiresAt && (
                            <>
                              Vence em <TimeLeft until={payment.expiresAt} />
                              {" · "}
                            </>
                          )}
                        <TextLink to={paymentPath(payment.id)}>
                          Ver o pagamento {payment.shortId}
                        </TextLink>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 max-sm:w-full">
                      {actsOn(payment).map((act) => (
                        <Button
                          key={act}
                          variant={act === "PAY" ? "primary" : "secondary"}
                          className="max-sm:flex-1"
                          aria-label={`${ACT[act].about} do pedido ${payment.orderNumber}`}
                          loading={
                            playing?.id === payment.id && playing.act === act
                          }
                          onClick={() => void play(act, payment)}
                        >
                          {ACT[act].label}
                        </Button>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )
          }
        </PanelPart>
      </div>
    </Card>
  );
}
