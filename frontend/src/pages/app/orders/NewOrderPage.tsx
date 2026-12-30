import { Check, Trash2, UserRound } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { useNavigate } from "react-router";

import { Alert } from "../../../components/ui/Alert";
import { Button } from "../../../components/ui/Button";
import { ButtonLink } from "../../../components/ui/ButtonLink";
import { Card } from "../../../components/ui/Card";
import { ChoiceField } from "../../../components/ui/ChoiceField";
import { IconButton } from "../../../components/ui/IconButton";
import { Skeleton } from "../../../components/ui/Skeleton";
import { TextField } from "../../../components/ui/TextField";
import { useToast } from "../../../components/ui/toast/useToast";
import type { ProductId } from "../../../domain/ids";
import { shortLabCode } from "../../../domain/lab";
import type { PaymentMethod } from "../../../domain/payment";
import { cn } from "../../../lib/cn";
import { formatCount } from "../../../lib/count";
import { maskDocument } from "../../../lib/documents";
import { maskCep, onlyDigits } from "../../../lib/masks";
import { formatCents } from "../../../lib/money";
import type { CustomerSummary } from "../../../services/customerService";
import type { CardInput } from "../../../services/paymentService";
import type { ProductSummary } from "../../../services/productService";
import { ServiceError } from "../../../services/serviceCall";
import { useServices } from "../../../services/servicesContext";
import { useAskingLabSession, useLabSession } from "../lab/labSessionContext";
import { BackToList } from "../records/BackToList";
import { errorMessage } from "../records/errorMessage";
import { useListReturn } from "../records/listReturn";
import { RecordPicker } from "../records/RecordPicker";
import { UnsavedChangesDialog } from "../records/UnsavedChangesDialog";
import { useLoad } from "../records/useLoad";
import { CardFields } from "./CardFields";
import { CustomerPicker } from "./CustomerPicker";
import {
  CARD_FIELD,
  EMPTY_CARD,
  MAX_LINES,
  NO_ERRORS,
  hasErrors,
  lineCents,
  orderErrorsFromApi,
  totalCents,
  unitsInput,
  unitsOf,
  validateOrder,
  withProduct,
  type OrderErrors,
  type OrderLine,
} from "./orderForm";
import { ORDERS_PATH, orderPath } from "./orderPaths";

const PAYMENT_OPTIONS = [
  {
    value: "PIX",
    label: "PIX",
    description: "O cliente paga com um código, dentro do prazo.",
  },
  {
    value: "CARD",
    label: "Cartão",
    description: "A resposta vem na hora. Um cartão recusado cancela o pedido.",
  },
] as const satisfies readonly {
  value: PaymentMethod;
  label: string;
  description: string;
}[];

/** The parts of the form: one at a time on phones, all of them on desktops. */
const STEPS = ["Cliente", "Itens", "Pagamento"] as const;
const [CUSTOMER_STEP, ITEMS_STEP, PAYMENT_STEP] = [0, 1, 2];

/** T05: an order for a customer, with its products and the payment. */
export function NewOrderPage() {
  const { customers, products, inventory, orders, payments } = useServices();
  const toast = useToast();
  const navigate = useNavigate();
  const back = useListReturn(ORDERS_PATH);
  // With one, what is created here is of the lab (RN27).
  const labSession = useLabSession();
  const askingLab = useAskingLabSession();

  const [customer, setCustomer] = useState<CustomerSummary | null>(null);
  const [lines, setLines] = useState<readonly OrderLine[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("PIX");
  const [card, setCard] = useState<CardInput>(EMPTY_CARD);
  const [step, setStep] = useState(CUSTOMER_STEP);
  const [errors, setErrors] = useState<OrderErrors>(NO_ERRORS);
  const [failure, setFailure] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [created, setCreated] = useState(false);

  const sendingRef = useRef(false);
  // One key for all the attempts of this order (RN12): trying again after an
  // answer that never came does not create it twice, since the API knows it.
  const keyRef = useRef<string | null>(null);
  // What the provider gave for the card, while the person does not change it.
  const tokenRef = useRef<{ card: CardInput; token: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const customerRef = useRef<HTMLInputElement>(null);
  const changeCustomerRef = useRef<HTMLButtonElement>(null);
  const productRef = useRef<HTMLInputElement>(null);
  const stepRef = useRef<HTMLParagraphElement>(null);

  // The address is in the record of the customer, and not in the list.
  const record = useLoad(`customer ${customer?.id}`, (signal) =>
    customer ? customers.get(customer.id, { signal }) : Promise.resolve(null),
  );
  const productIds = lines.map((line) => line.product.id);
  const stock = useLoad(
    `stock ${productIds.toSorted().join()}`,
    async (signal) =>
      productIds.length === 0
        ? []
        : (await inventory.balances({ productIds }, { signal })).items,
  );

  const total = formatCents(totalCents(lines));
  const dirty = !created && (customer !== null || lines.length > 0);

  /** Units that can be sold now; null when the stock does not say. */
  function availableOf(product: ProductId): number | null {
    const balances = stock.data ?? stock.latest;
    return (
      balances?.find((row) => row.productId === product)?.available ?? null
    );
  }

  function changeErrors(change: Partial<OrderErrors>) {
    setErrors((current) => ({ ...current, ...change }));
  }

  function chooseCustomer(chosen: CustomerSummary) {
    // The field gives its place to the customer, and the focus with it.
    flushSync(() => {
      setCustomer(chosen);
      changeErrors({ customer: undefined });
    });
    changeCustomerRef.current?.focus();
  }

  function changeCustomer() {
    flushSync(() => setCustomer(null));
    customerRef.current?.focus();
  }

  function changeLines(next: readonly OrderLine[]) {
    setLines(next);
    changeErrors({ items: undefined });
  }

  function addProduct(product: ProductSummary) {
    changeLines(withProduct(lines, product));
    clearQuantityError(product.id);
  }

  function clearQuantityError(product: ProductId) {
    changeErrors({ quantities: { ...errors.quantities, [product]: "" } });
  }

  function changeQuantity(product: ProductId, quantity: string) {
    changeLines(
      lines.map((line) =>
        line.product.id === product
          ? { ...line, quantity: unitsInput(quantity) }
          : line,
      ),
    );
    clearQuantityError(product);
  }

  function removeLine(product: ProductId) {
    changeLines(lines.filter((line) => line.product.id !== product));
    productRef.current?.focus();
  }

  function changeCard(field: keyof CardInput, value: string) {
    setCard((current) => ({ ...current, [field]: value }));
    changeErrors({ card: { ...errors.card, [field]: undefined } });
  }

  function changeMethod(method: PaymentMethod) {
    setPaymentMethod(method);
    changeErrors({ card: {} });
  }

  function goTo(next: number) {
    flushSync(() => setStep(next));
    stepRef.current?.focus();
  }

  /** Shows what is wrong, in its step, with the focus on the first one. */
  function showErrors(found: OrderErrors) {
    const wrong = lines.find((line) => found.quantities[line.product.id]);
    const inItems = found.items !== undefined || wrong !== undefined;
    const first = found.customer
      ? CUSTOMER_STEP
      : inItems
        ? ITEMS_STEP
        : PAYMENT_STEP;
    flushSync(() => {
      setErrors(found);
      setStep(first);
    });
    if (found.customer) {
      (customerRef.current ?? changeCustomerRef.current)?.focus();
      return;
    }
    if (inItems) {
      const field = wrong && fieldOf(`quantidade-${wrong.product.id}`);
      (field ?? productRef.current)?.focus();
      return;
    }
    const inCard = (["number", "expiry", "holder"] as const).find(
      (field) => found.card[field],
    );
    if (inCard) {
      fieldOf(CARD_FIELD[inCard])?.focus();
    }
  }

  function fieldOf(name: string): HTMLElement | null {
    const field = formRef.current?.elements.namedItem(name);
    return field instanceof HTMLElement ? field : null;
  }

  const validate = () =>
    validateOrder(customer, lines, { method: paymentMethod, card });

  /**
   * What stands for the card, asked once for the same card: trying again
   * does not leave another one behind. The number goes only to the provider.
   */
  async function tokenOfCard(): Promise<string> {
    if (tokenRef.current?.card !== card) {
      const token = await payments.cardToken({
        ...card,
        number: onlyDigits(card.number),
        holder: card.holder.trim(),
      });
      tokenRef.current = { card, token };
    }
    return tokenRef.current.token;
  }

  /** On phones: the next step, once this one is right. */
  function continueToNext() {
    const found = validate();
    if (step === CUSTOMER_STEP && found.customer) {
      showErrors({ ...NO_ERRORS, customer: found.customer });
    } else if (
      step === ITEMS_STEP &&
      (found.items || Object.keys(found.quantities).length > 0)
    ) {
      showErrors({ ...found, customer: undefined, card: {} });
    } else {
      goTo(step + 1);
    }
  }

  async function confirm() {
    // One at a time: a second click waits for the first.
    if (sendingRef.current) {
      return;
    }
    const found = validate();
    if (customer === null || hasErrors(found)) {
      showErrors(found);
      return;
    }

    sendingRef.current = true;
    keyRef.current ??= crypto.randomUUID();
    setSending(true);
    setFailure(null);
    setErrors(NO_ERRORS);
    try {
      const { order } = await orders.create({
        key: keyRef.current,
        customerId: customer.id,
        items: lines.map((line) => ({
          productId: line.product.id,
          quantity: unitsOf(line)!,
        })),
        inLab: labSession !== null,
        ...(paymentMethod === "CARD"
          ? { paymentMethod, cardToken: await tokenOfCard() }
          : { paymentMethod }),
      });
      setCreated(true);
      toast.success(`Pedido ${order.number} criado.`);
      // Back from the order goes to the list, not to an empty form.
      void navigate(orderPath(order.number), {
        replace: true,
        state: back.state,
      });
    } catch (error) {
      handleFailure(error);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  function handleFailure(error: unknown) {
    setFailure(errorMessage(error, "Não foi possível criar o pedido agora."));
    if (!(error instanceof ServiceError)) {
      return;
    }
    if (error.kind === "LAB_ENDED") {
      setFailure(
        "A sessão de laboratório terminou, e nada foi criado. Se você confirmar de novo, este será um pedido comum.",
      );
    }
    if (error.kind === "ALREADY_RECORDED") {
      // That key is spent: what the person confirms now is another order.
      keyRef.current = null;
      tokenRef.current = null;
    }
    if (error.kind === "INVALID") {
      const placed = orderErrorsFromApi(error.fields, lines);
      if (hasErrors(placed)) {
        showErrors(placed);
      }
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // On phones, Enter in a step before the last one goes to the next.
    if (step < PAYMENT_STEP && window.matchMedia("(width < 64rem)").matches) {
      continueToNext();
    } else {
      void confirm();
    }
  }

  const stepClasses = (own: number) => cn(step !== own && "max-lg:hidden");

  return (
    <div className="grid gap-6">
      <BackToList path={ORDERS_PATH}>Voltar para pedidos</BackToList>

      {(labSession || askingLab) && (
        <Alert
          tone="info"
          title="Pedido de teste do laboratório"
          className={cn(!labSession && "invisible")}
        >
          Ele será da sua sessão{" "}
          <span className="font-mono text-xs">
            {shortLabCode(labSession?.code ?? "lab-0000")}
          </span>
          , com as falhas que você ligou, e aparecerá para todos com a marca
          Laboratório.
        </Alert>
      )}

      <form
        ref={formRef}
        noValidate
        onSubmit={handleSubmit}
        className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]"
      >
        <div className="grid min-w-0 gap-6">
          <p
            ref={stepRef}
            tabIndex={-1}
            className="text-sm font-medium text-fg-muted outline-none lg:hidden"
          >
            Passo {step + 1} de {STEPS.length}: {STEPS[step]}
          </p>

          <Card
            highlighted
            className={cn("grid gap-4", stepClasses(CUSTOMER_STEP))}
          >
            <h2 className="text-lg font-semibold">Cliente</h2>
            {customer === null ? (
              <CustomerPicker
                label="Buscar cliente"
                required
                activeOnly
                inputRef={customerRef}
                hint="Só clientes ativos podem fazer pedidos."
                error={errors.customer}
                onPick={chooseCustomer}
              />
            ) : (
              <div className="grid gap-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 gap-3">
                    <UserRound
                      aria-hidden="true"
                      className="mt-0.5 size-5 shrink-0 text-fg-muted"
                    />
                    <div className="grid min-w-0 gap-0.5 text-sm text-fg-muted wrap-anywhere">
                      <p className="text-base font-semibold text-fg">
                        {customer.name}
                      </p>
                      <p className="font-mono">
                        {maskDocument(customer.document)}
                      </p>
                      <p>{customer.email}</p>
                      {record.status === "loading" && (
                        <Skeleton className="mt-1 h-4 w-56 max-w-full" />
                      )}
                      {record.data && (
                        <address className="not-italic">
                          {addressOf(record.data.customer.address)}
                        </address>
                      )}
                      {record.status === "error" && (
                        <p>Endereço indisponível agora.</p>
                      )}
                    </div>
                  </div>
                  <Button
                    ref={changeCustomerRef}
                    variant="secondary"
                    onClick={changeCustomer}
                  >
                    Trocar cliente
                  </Button>
                </div>
                {errors.customer && (
                  <p role="alert" className="text-xs text-danger">
                    {errors.customer}
                  </p>
                )}
              </div>
            )}
          </Card>

          <Card className={cn("grid gap-4", stepClasses(ITEMS_STEP))}>
            <h2 className="text-lg font-semibold">Itens</h2>
            <RecordPicker<ProductSummary>
              label="Incluir produto"
              name="produto"
              placeholder="Nome ou SKU"
              required
              inputRef={productRef}
              hint={
                lines.length >= MAX_LINES
                  ? `Um pedido tem até ${MAX_LINES} produtos diferentes.`
                  : undefined
              }
              error={errors.items}
              emptyMessage="Nenhum produto ativo com esse nome ou SKU."
              search={async (search, signal) =>
                (await products.list({ search, active: true }, { signal }))
                  .items
              }
              getKey={(product) => product.id}
              renderOption={(product) => (
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 wrap-anywhere">
                    <span className="font-medium text-fg">{product.name}</span>{" "}
                    <span className="font-mono text-xs text-fg-muted">
                      {product.sku}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {formatCents(product.priceCents)}
                  </span>
                </span>
              )}
              onPick={(product) => {
                if (
                  lines.length < MAX_LINES ||
                  productIds.includes(product.id)
                ) {
                  addProduct(product);
                }
              }}
            />

            {lines.length === 0 ? (
              <p className="text-sm text-fg-muted">
                Nenhum item ainda. Busque os produtos pelo nome ou pelo SKU.
              </p>
            ) : (
              <ul aria-label="Itens do pedido" className="divide-y divide-line">
                {lines.map((line) => (
                  <OrderLineRow
                    key={line.product.id}
                    line={line}
                    available={availableOf(line.product.id)}
                    stock={stock.status}
                    error={errors.quantities[line.product.id] || undefined}
                    onQuantity={(quantity) =>
                      changeQuantity(line.product.id, quantity)
                    }
                    onRemove={() => removeLine(line.product.id)}
                  />
                ))}
              </ul>
            )}
          </Card>

          <Card className={cn("grid gap-4", stepClasses(PAYMENT_STEP))}>
            <h2 className="text-lg font-semibold">Pagamento</h2>
            <ChoiceField
              legend="Forma de pagamento"
              name="pagamento"
              options={PAYMENT_OPTIONS}
              value={paymentMethod}
              onChange={changeMethod}
            />
            {paymentMethod === "CARD" && (
              <CardFields
                card={card}
                errors={errors.card}
                onChange={changeCard}
              />
            )}
          </Card>
        </div>

        <Card
          role="group"
          aria-label="Resumo do pedido"
          className="grid gap-4 max-lg:sticky max-lg:bottom-0 max-lg:z-10 -mx-6 md:-mx-10 lg:mx-0 max-lg:rounded-b-none max-lg:shadow-overlay lg:sticky lg:top-24"
        >
          <h2 className="text-lg font-semibold max-lg:sr-only">Resumo</h2>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm text-fg-muted">
              {formatCount(lines.length, "produto", "produtos")}
            </span>
            <span className="text-xl font-semibold tabular-nums">
              <span className="sr-only">Total: </span>
              {total}
            </span>
          </div>

          <p className="text-sm text-fg-muted max-lg:hidden">
            Ao confirmar, o estoque separa todos os itens ou nenhum. Se faltar
            algum, o pedido é cancelado.
          </p>

          {failure && (
            <Alert tone="danger" role="alert">
              {failure}
            </Alert>
          )}

          <div className="flex flex-wrap gap-3 lg:flex-col">
            {step < PAYMENT_STEP && (
              <Button
                onClick={continueToNext}
                className="max-lg:order-last max-lg:flex-1 lg:hidden"
              >
                Continuar
              </Button>
            )}
            <Button
              type="submit"
              loading={sending}
              loadingText="Confirmando…"
              className={cn(
                "max-lg:order-last max-lg:flex-1",
                step < PAYMENT_STEP && "max-lg:hidden",
              )}
            >
              <Check aria-hidden="true" className="size-4" />
              Confirmar pedido
            </Button>
            {step > CUSTOMER_STEP && (
              <Button
                variant="secondary"
                disabled={sending}
                onClick={() => goTo(step - 1)}
                className="lg:hidden"
              >
                Voltar
              </Button>
            )}
            <ButtonLink variant="ghost" to={back.to}>
              Cancelar
            </ButtonLink>
          </div>
        </Card>
      </form>

      <UnsavedChangesDialog
        dirty={dirty}
        title="Sair sem confirmar o pedido?"
        description="O que você preencheu neste pedido será perdido."
      />
    </div>
  );
}

type Address = Readonly<{
  postalCode: string;
  street: string;
  number: string;
  complement: string | null;
  district: string;
  city: string;
  state: string;
}>;

function addressOf(address: Address): string {
  const street = [address.street, address.number, address.complement]
    .filter(Boolean)
    .join(", ");
  return `${street} · ${address.district} · ${address.city}/${address.state} · ${maskCep(address.postalCode)}`;
}

type OrderLineRowProps = {
  line: OrderLine;
  /** Null when the stock does not say */
  available: number | null;
  stock: "loading" | "ready" | "error";
  error?: string;
  onQuantity: (quantity: string) => void;
  onRemove: () => void;
};

/** One product of the order, with its price, quantity and subtotal. */
function OrderLineRow({
  line,
  available,
  stock,
  error,
  onQuantity,
  onRemove,
}: OrderLineRowProps) {
  const { product } = line;
  const units = unitsOf(line);
  // A warning, and not an error: the stock decides when the order arrives.
  const tooMany = available !== null && units !== null && units > available;

  function availability() {
    if (available !== null) {
      return formatCount(available, "disponível", "disponíveis");
    }
    if (stock === "loading") return "consultando o estoque…";
    return stock === "error" ? "estoque indisponível agora" : "sem saldo ainda";
  }

  return (
    <li className="grid gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 wrap-anywhere">
          <p className="font-medium text-fg">{product.name}</p>
          <p className="text-sm text-fg-muted">
            <span className="font-mono text-xs">{product.sku}</span> ·{" "}
            <span className="tabular-nums">
              {formatCents(product.priceCents)}
            </span>{" "}
            · {availability()}
          </p>
        </div>
        <IconButton
          icon={Trash2}
          label={`Remover ${product.name}`}
          tone="quiet"
          onClick={onRemove}
        />
      </div>
      <div className="flex items-end justify-between gap-3">
        <div className="w-32">
          <TextField
            label="Quantidade"
            // The name of the product tells one field from the others.
            aria-label={`Quantidade de ${product.name}`}
            name={`quantidade-${product.id}`}
            inputMode="numeric"
            autoComplete="off"
            required
            value={line.quantity}
            onChange={(event) => onQuantity(event.target.value)}
            error={error}
          />
        </div>
        <p className="pb-2.5 text-right">
          <span className="sr-only">Subtotal: </span>
          <span className="font-semibold tabular-nums">
            {formatCents(lineCents(line))}
          </span>
        </p>
      </div>
      <div aria-live="polite">
        {tooMany && (
          <Alert tone="warning">
            {available === 0
              ? "Não há unidades disponíveis agora."
              : `Há ${formatCount(available, "unidade disponível", "unidades disponíveis")} agora.`}{" "}
            Você pode confirmar, mas o pedido será cancelado se o estoque não
            tiver tudo.
          </Alert>
        )}
      </div>
    </li>
  );
}
