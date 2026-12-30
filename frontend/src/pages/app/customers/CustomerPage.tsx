import {
  CircleAlert,
  RotateCw,
  Save,
  SearchX,
  WandSparkles,
} from "lucide-react";
import type { FocusEvent, ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { ScreenHeader } from "../../../components/app/ScreenHeader";
import { ScreenMessage } from "../../../components/app/ScreenMessage";
import { Alert } from "../../../components/ui/Alert";
import { Button } from "../../../components/ui/Button";
import { ButtonLink } from "../../../components/ui/ButtonLink";
import { Card } from "../../../components/ui/Card";
import { MaskedTextField } from "../../../components/ui/MaskedTextField";
import { SelectField } from "../../../components/ui/SelectField";
import { Skeleton } from "../../../components/ui/Skeleton";
import { StateMessage } from "../../../components/ui/StateMessage";
import { touchAreaClasses } from "../../../components/ui/styles";
import { TextField } from "../../../components/ui/TextField";
import { TextLink } from "../../../components/ui/TextLink";
import { useToast } from "../../../components/ui/toast/useToast";
import { PUBLIC_DEMO } from "../../../config/publicDemo";
import type { BrazilianState } from "../../../domain/address";
import {
  CUSTOMER_KIND,
  type Customer,
  type CustomerKind,
} from "../../../domain/customer";
import { parseId, type CustomerId } from "../../../domain/ids";
import { can } from "../../../domain/permissions";
import { cn } from "../../../lib/cn";
import { formatCount } from "../../../lib/count";
import { formatDateTime } from "../../../lib/dates";
import { maskDocument, normalizeDocument } from "../../../lib/documents";
import { maskCep, maskPhone } from "../../../lib/masks";
import { formatCents } from "../../../lib/money";
import {
  ADDRESS_FIELD_RULES,
  CUSTOMER_FIELD_RULES,
} from "../../../services/customerService";
import { useServices } from "../../../services/servicesContext";
import { useSession } from "../../../auth/useSession";
import { OrderStatusBadge } from "../orders/OrderStatusBadge";
import { customerOrdersPath, orderPath } from "../orders/orderPaths";
import { BackToList } from "../records/BackToList";
import { errorMessage } from "../records/errorMessage";
import { useListReturn } from "../records/listReturn";
import { OutdatedAlert } from "../records/OutdatedAlert";
import { SituationBadge } from "../records/SituationBadge";
import { SituationCard } from "../records/SituationCard";
import { UnsavedChangesDialog } from "../records/UnsavedChangesDialog";
import { useCopyActions } from "../records/useCopyActions";
import { useLoad } from "../records/useLoad";
import { useRecordEditor } from "../records/useRecordEditor";
import {
  CUSTOMER_FIELDS,
  EMPTY_CUSTOMER,
  STATE_OPTIONS,
  customerErrorsFromApi,
  customerFieldLabel,
  differentFields,
  documentInput,
  draftOf,
  fieldsOf,
  phoneInput,
  postalCodeInput,
  readableValue,
  validateCustomer,
  type CustomerField,
} from "./customerForm";
import { fictitiousCustomer } from "./fictitiousCustomer";

const KIND_OPTIONS = (["PERSON", "COMPANY"] as const).map((kind) => ({
  value: kind,
  label: CUSTOMER_KIND[kind].label,
}));

const LIST_PATH = "/app/clientes";

/** T08 for a new customer: only those who manage customers reach it. */
export function NewCustomerPage() {
  return (
    <div className="grid max-w-3xl gap-6">
      <BackToList path={LIST_PATH}>Voltar para clientes</BackToList>
      <CustomerEditor customer={null} />
    </div>
  );
}

/** T08 for a customer already saved: edited by who manages, read by the others. */
export function CustomerPage() {
  const { customers } = useServices();
  const session = useSession();
  const canManage = can(session.profile, "customers:manage");
  // The Atendente edits customers, but only the Administrador activates and
  // deactivates them; the heading still shows the situation to both.
  const canChangeSituation = can(session.profile, "customers:change-situation");
  const canDelete = can(session.profile, "customers:delete");
  const toast = useToast();
  const navigate = useNavigate();
  const back = useListReturn(LIST_PATH);
  const copyActions = useCopyActions();
  const id = parseId<"Customer">(useParams().id ?? "");
  const loaded = useLoad(`customer ${id}`, (signal) =>
    id ? customers.get(id, { signal }) : Promise.resolve(null),
  );
  // While the customer is read again, the screen keeps the version it has.
  const kept = loaded.latest?.customer.id === id ? loaded.latest : undefined;
  const detail = loaded.status === "ready" ? loaded.data : (kept ?? undefined);

  if (loaded.status === "error" && !kept) {
    return (
      <div className="grid max-w-3xl gap-6">
        <BackToList path={LIST_PATH}>Voltar para clientes</BackToList>
        <Card>
          <StateMessage
            role="alert"
            tone="danger"
            icon={CircleAlert}
            title={errorMessage(loaded.error)}
            action={
              <Button variant="secondary" onClick={loaded.reload}>
                <RotateCw aria-hidden="true" className="size-4" />
                Tentar de novo
              </Button>
            }
          >
            Confira a conexão e tente de novo.
          </StateMessage>
        </Card>
      </div>
    );
  }

  if (detail === undefined) {
    return (
      <div className="grid max-w-3xl gap-6" aria-busy="true">
        <BackToList path={LIST_PATH}>Voltar para clientes</BackToList>
        <p aria-live="polite" className="sr-only">
          Carregando o cliente…
        </p>
        <Card className="grid gap-4">
          <Skeleton className="h-6 w-64 max-w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-24 w-full" />
        </Card>
      </div>
    );
  }

  if (detail === null) {
    return (
      <ScreenMessage
        icon={SearchX}
        overline="Cliente não encontrado"
        title="Não encontramos este cliente"
        actions={<ButtonLink to={back.to}>Ver clientes</ButtonLink>}
      >
        <p>O endereço pode ter sido digitado errado.</p>
      </ScreenMessage>
    );
  }

  const { customer } = detail;

  return (
    <div className="grid max-w-3xl gap-6">
      <BackToList path={LIST_PATH}>Voltar para clientes</BackToList>
      {loaded.status === "error" && (
        <Alert tone="danger" role="alert">
          {errorMessage(loaded.error)} A situação mostrada pode estar
          desatualizada.
        </Alert>
      )}
      {canManage ? (
        <CustomerEditor
          key={customer.id}
          customer={customer}
          onOutdated={loaded.reload}
          situation={
            canChangeSituation
              ? (stored, dirty) => (
                  <SituationCard
                    noun="cliente"
                    name={stored.name}
                    active={stored.active}
                    activeMeaning="Ativo: pode fazer novos pedidos."
                    inactiveMeaning="Inativo: não faz novos pedidos. O cadastro e os pedidos já feitos continuam guardados, e o cliente pode ser ativado de novo."
                    blockedReason={
                      dirty
                        ? `Salve ou descarte as alterações antes de mudar a situação${canDelete && !stored.inUse ? " ou excluir" : ""}.`
                        : undefined
                    }
                    moreActions={copyActions({
                      noun: "cliente",
                      code: {
                        label: CUSTOMER_KIND[stored.kind].document,
                        value: maskDocument(stored.document),
                      },
                      path: `${LIST_PATH}/${customer.id}`,
                    })}
                    deletion={
                      !canDelete
                        ? undefined
                        : stored.inUse
                          ? {
                              refusal:
                                "Já foi usado em pedidos: pode ser desativado, mas não excluído.",
                            }
                          : {
                              code: {
                                label: CUSTOMER_KIND[stored.kind].document,
                                value: maskDocument(stored.document),
                              },
                              normalize: normalizeDocument,
                              run: (confirmation) =>
                                customers.delete(
                                  { id: stored.id, version: stored.version },
                                  confirmation,
                                ),
                              onGone: (message) => {
                                toast.success(message);
                                // Back must not open the customer that is gone.
                                void navigate(back.to, { replace: true });
                              },
                            }
                    }
                    activate={() => customers.activate(customer.id)}
                    deactivate={() => customers.deactivate(customer.id)}
                    onChanged={loaded.reload}
                  />
                )
              : undefined
          }
        />
      ) : (
        <CustomerDetails customer={customer} />
      )}
      <OrderHistory customerId={customer.id} />
    </div>
  );
}

type CustomerEditorProps = {
  /** The customer to change, or null for a new one */
  customer: Customer | null;
  /** Someone else changed the customer: the screen reads it again */
  onOutdated?: () => void;
  /**
   * The card of the situation: it shows the customer as it is stored, and
   * knows if the form has unsaved changes.
   */
  situation?: (stored: Customer, dirty: boolean) => ReactNode;
};

function CustomerEditor({
  customer,
  onOutdated,
  situation,
}: CustomerEditorProps) {
  const { customers } = useServices();
  const toast = useToast();
  const navigate = useNavigate();
  const back = useListReturn(LIST_PATH);
  const editor = useRecordEditor({
    record: customer,
    empty: EMPTY_CUSTOMER,
    fieldsOf,
    order: CUSTOMER_FIELDS,
    validate: validateCustomer,
    differentFields,
    errorsFromApi: (problems, sent) =>
      customerErrorsFromApi(problems, sent.kind),
    save: (base, values) =>
      base
        ? customers.update(
            { id: base.id, version: base.version },
            draftOf(values),
          )
        : customers.create(draftOf(values)),
    readAgain: async (id) => {
      onOutdated?.();
      const detail = await customers.get(id as CustomerId);
      return detail?.customer ?? null;
    },
    failureMessage: "Não foi possível salvar o cliente agora.",
  });
  const { fields, errors, latestFields } = editor;
  const conflict = editor.latest !== null;

  /** The hint of a field: its current value, while in conflict. */
  function hintOf(field: CustomerField, hint?: string) {
    if (latestFields && editor.changedInLatest.includes(field)) {
      return `Valor atual: ${readableValue(field, latestFields)}`;
    }
    return hint;
  }

  function handleSaved(saved: Customer, created: boolean) {
    if (created) {
      toast.success(`Cliente ${saved.name} cadastrado.`);
      // Back from the customer goes to the list, not to an empty form.
      void navigate(`${LIST_PATH}/${saved.id}`, {
        replace: true,
        state: back.state,
      });
    } else {
      toast.success(`Cliente ${saved.name} salvo.`);
    }
  }

  function changeKind(kind: CustomerKind) {
    editor.setField("kind", kind);
    // The document takes the punctuation of the new kind.
    editor.setField("document", documentInput(kind, fields.document));
  }

  function fillWithFiction() {
    const invented = fictitiousCustomer(fields.kind);
    for (const field of CUSTOMER_FIELDS) {
      editor.setField(field, invented[field]);
    }
  }

  const blur =
    (field: CustomerField) =>
    (
      event: FocusEvent<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >,
    ) =>
      editor.markTouched(field, event);

  /** The props every text field of the form shares. */
  function textProps(field: CustomerField) {
    return {
      name: field,
      label: customerFieldLabel(field, fields.kind),
      onBlur: blur(field),
      error: errors[field],
    };
  }

  return (
    <>
      <ScreenHeader
        module="customers"
        title={editor.base ? editor.base.name : "Novo cliente"}
        badge={editor.base && <SituationBadge active={editor.base.active} />}
      >
        {editor.base && (
          <p className="text-sm text-fg-muted">
            {CUSTOMER_KIND[editor.base.kind].label} ·{" "}
            <span className="font-mono">
              {maskDocument(editor.base.document)}
            </span>{" "}
            · atualizado em {formatDateTime(editor.base.updatedAt)}
          </p>
        )}
      </ScreenHeader>

      {conflict && (
        <OutdatedAlert
          noun="cliente"
          changed={editor.changedInLatest.map((field) =>
            customerFieldLabel(field, fields.kind),
          )}
          onUseLatest={editor.takeLatest}
          onKeepMine={editor.keepMine}
        />
      )}

      <Card highlighted>
        <form
          noValidate
          aria-label={editor.base ? "Dados do cliente" : "Novo cliente"}
          onSubmit={(event) => void editor.submit(event, handleSaved)}
          className="grid gap-5"
        >
          {PUBLIC_DEMO && (
            <Alert
              tone="warning"
              title="Não digite dados reais"
              action={
                !editor.base && (
                  <Button variant="secondary" onClick={fillWithFiction}>
                    <WandSparkles aria-hidden="true" className="size-4" />
                    Preencher com dados fictícios
                  </Button>
                )
              }
            >
              A demonstração é pública: quem entra depois de você vê este
              cadastro. Tudo volta ao início às 3h.
            </Alert>
          )}

          <p className="text-xs text-fg-muted">
            Campos com <span className="text-danger">*</span> são obrigatórios.
          </p>

          <div className="grid gap-5 sm:grid-cols-2">
            <SelectField
              label="Tipo de cliente"
              name="kind"
              required
              options={KIND_OPTIONS}
              value={fields.kind}
              onChange={(event) =>
                changeKind(event.target.value as CustomerKind)
              }
              onBlur={blur("kind")}
              hint={hintOf("kind", "Troca os rótulos de nome e documento.")}
              error={errors.kind}
            />
            <MaskedTextField
              {...textProps("document")}
              required
              autoComplete="off"
              spellCheck={false}
              inputMode={fields.kind === "PERSON" ? "numeric" : "text"}
              placeholder={
                fields.kind === "PERSON"
                  ? "000.000.000-00"
                  : "00.000.000/0000-00"
              }
              value={fields.document}
              mask={(typed) => documentInput(fields.kind, typed)}
              onValueChange={(value) => editor.setField("document", value)}
              hint={hintOf(
                "document",
                fields.kind === "COMPANY"
                  ? "Aceita o CNPJ alfanumérico, com letras nas 12 primeiras posições."
                  : undefined,
              )}
            />
          </div>

          <TextField
            {...textProps("name")}
            required
            autoComplete={fields.kind === "PERSON" ? "name" : "organization"}
            maxLength={CUSTOMER_FIELD_RULES.name.maxLength}
            value={fields.name}
            onChange={(event) => editor.setField("name", event.target.value)}
            hint={hintOf("name")}
          />

          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              {...textProps("email")}
              required
              type="email"
              autoComplete="email"
              spellCheck={false}
              maxLength={CUSTOMER_FIELD_RULES.email.maxLength}
              value={fields.email}
              onChange={(event) => editor.setField("email", event.target.value)}
              hint={hintOf("email", "Recebe os avisos dos pedidos.")}
            />
            <MaskedTextField
              {...textProps("phone")}
              required
              type="tel"
              autoComplete="tel-national"
              placeholder="(00) 00000-0000"
              value={fields.phone}
              mask={phoneInput}
              onValueChange={(value) => editor.setField("phone", value)}
              hint={hintOf("phone")}
            />
          </div>

          <fieldset className="mt-2 grid gap-5">
            <legend className="mb-4 font-semibold text-fg">
              Endereço de entrega
            </legend>
            <div className="grid gap-5 sm:grid-cols-[10rem_1fr]">
              <MaskedTextField
                {...textProps("postalCode")}
                required
                autoComplete="postal-code"
                placeholder="00000-000"
                value={fields.postalCode}
                mask={postalCodeInput}
                onValueChange={(value) => editor.setField("postalCode", value)}
                hint={hintOf("postalCode")}
              />
              <TextField
                {...textProps("street")}
                required
                autoComplete="address-line1"
                maxLength={ADDRESS_FIELD_RULES.street.maxLength}
                value={fields.street}
                onChange={(event) =>
                  editor.setField("street", event.target.value)
                }
                hint={hintOf("street")}
              />
            </div>
            <div className="grid gap-5 sm:grid-cols-[10rem_1fr]">
              <TextField
                {...textProps("number")}
                required
                maxLength={ADDRESS_FIELD_RULES.number.maxLength}
                value={fields.number}
                onChange={(event) =>
                  editor.setField("number", event.target.value)
                }
                hint={hintOf("number")}
              />
              <TextField
                {...textProps("complement")}
                autoComplete="address-line2"
                maxLength={ADDRESS_FIELD_RULES.complement.maxLength}
                value={fields.complement}
                onChange={(event) =>
                  editor.setField("complement", event.target.value)
                }
                hint={hintOf("complement", "Sala, bloco, andar.")}
              />
            </div>
            <div className="grid gap-5 sm:grid-cols-[1fr_1fr_7rem]">
              <TextField
                {...textProps("district")}
                required
                maxLength={ADDRESS_FIELD_RULES.district.maxLength}
                value={fields.district}
                onChange={(event) =>
                  editor.setField("district", event.target.value)
                }
                hint={hintOf("district")}
              />
              <TextField
                {...textProps("city")}
                required
                autoComplete="address-level2"
                maxLength={ADDRESS_FIELD_RULES.city.maxLength}
                value={fields.city}
                onChange={(event) =>
                  editor.setField("city", event.target.value)
                }
                hint={hintOf("city")}
              />
              <SelectField
                label="UF"
                name="state"
                required
                placeholder="UF"
                options={STATE_OPTIONS}
                value={fields.state}
                onChange={(event) =>
                  editor.setField(
                    "state",
                    event.target.value as BrazilianState | "",
                  )
                }
                onBlur={blur("state")}
                hint={hintOf("state")}
                error={errors.state}
              />
            </div>
          </fieldset>

          {editor.problem && (
            <Alert tone="danger" role="alert">
              {editor.problem.message}
              {editor.problem.kind === "missing" ? (
                <>
                  {" "}
                  <TextLink to={back.to}>Voltar para clientes</TextLink>
                </>
              ) : (
                " Os dados continuam no formulário."
              )}
            </Alert>
          )}

          <div className="flex flex-wrap gap-3">
            <Button
              type="submit"
              loading={editor.saving}
              loadingText="Salvando…"
              disabled={conflict || editor.problem?.kind === "missing"}
            >
              <Save aria-hidden="true" className="size-4" />
              Salvar cliente
            </Button>
            {editor.base ? (
              editor.dirty && (
                <Button
                  variant="ghost"
                  onClick={editor.discard}
                  disabled={editor.saving}
                >
                  Descartar alterações
                </Button>
              )
            ) : (
              <ButtonLink to={back.to} variant="ghost">
                Cancelar
              </ButtonLink>
            )}
          </div>
        </form>
      </Card>

      {editor.stored && situation?.(editor.stored, editor.dirty)}

      <UnsavedChangesDialog dirty={editor.dirty} />
    </>
  );
}

/** T08 for who only views customers: the fields, without the actions. */
function CustomerDetails({ customer }: { customer: Customer }) {
  const { address } = customer;
  const labels = CUSTOMER_KIND[customer.kind];
  const rows: [string, ReactNode][] = [
    ["Tipo de cliente", labels.label],
    [
      labels.document,
      <span className="font-mono">{maskDocument(customer.document)}</span>,
    ],
    ["E-mail", customer.email],
    ["Telefone", maskPhone(customer.phone)],
    [
      "Endereço",
      [
        `${address.street}, ${address.number}${address.complement ? `, ${address.complement}` : ""}`,
        `${address.district}, ${address.city} – ${address.state}`,
        `CEP ${maskCep(address.postalCode)}`,
      ].join("\n"),
    ],
    ["Situação", <SituationBadge active={customer.active} />],
    ["Atualizado em", formatDateTime(customer.updatedAt)],
  ];
  return (
    <>
      <ScreenHeader module="customers" title={customer.name} />
      <Card highlighted>
        <dl className="grid gap-4 sm:grid-cols-[12rem_1fr]">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-sm font-medium text-fg-muted">{label}</dt>
              <dd className="whitespace-pre-line text-fg">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6 text-sm text-fg-muted">
          Os perfis Administrador e Atendente alteram clientes.
        </p>
      </Card>
    </>
  );
}

/** How many orders the page shows; the list of orders has them all. */
const LATEST_ORDERS = 5;

/** The last orders of the customer, newest first (RF05). */
function OrderHistory({ customerId }: { customerId: CustomerId }) {
  const { orders } = useServices();
  const loaded = useLoad(`orders of ${customerId}`, (signal) =>
    // Without those of the lab, which are in no number of the screens.
    orders.list({ customerId, lab: false }, { signal }),
  );
  const page = loaded.data;
  // The orders may come without the total, and the other way round.
  const bought = useLoad(`bought by ${customerId}`, (signal) =>
    orders.indicators({ customerId }, { signal }),
  );

  return (
    <Card className="grid gap-4" aria-busy={loaded.status === "loading"}>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">Histórico de pedidos</h2>
        {page && page.total > 0 && (
          <TextLink to={customerOrdersPath(customerId)} className="text-sm">
            {page.total > LATEST_ORDERS
              ? `Ver os ${formatCount(page.total, "pedido", "pedidos")}`
              : "Ver na lista de pedidos"}
          </TextLink>
        )}
      </div>
      {loaded.status === "loading" && <Skeleton className="h-24 w-full" />}
      {loaded.status === "error" && (
        <Alert
          tone="danger"
          role="alert"
          action={
            <Button variant="secondary" onClick={loaded.reload}>
              Tentar de novo
            </Button>
          }
        >
          {errorMessage(loaded.error)}
        </Alert>
      )}
      {page && page.total === 0 && (
        <p className="text-sm text-fg-muted">Nenhum pedido ainda.</p>
      )}
      {page && page.total > 0 && (
        <p className="text-sm text-fg-muted">
          Total comprado:{" "}
          {bought.status === "loading" && (
            <Skeleton className="inline-block h-4 w-24 align-middle" />
          )}
          {bought.status === "error" && "indisponível agora"}
          {bought.status === "ready" && (
            <>
              <span className="font-semibold text-fg tabular-nums">
                {formatCents(bought.data.paidCents)}
              </span>{" "}
              em{" "}
              {formatCount(
                bought.data.paidOrders,
                "pedido pago",
                "pedidos pagos",
              )}
            </>
          )}
        </p>
      )}
      {page && page.total > 0 && (
        <ul className="divide-y divide-line" aria-label="Pedidos do cliente">
          {page.items.slice(0, LATEST_ORDERS).map((order) => (
            <li
              key={order.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <Link
                to={orderPath(order.number)}
                className={cn(
                  "rounded-control font-medium text-fg hover:text-accent",
                  touchAreaClasses,
                )}
              >
                Pedido {order.number}
              </Link>
              <span className="text-sm text-fg-muted">
                {formatDateTime(order.createdAt)}
              </span>
              <OrderStatusBadge status={order.status} />
              <span className="tabular-nums">
                {formatCents(order.totalCents)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
