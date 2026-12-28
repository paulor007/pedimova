import {
  CircleAlert,
  PackagePlus,
  RotateCw,
  Save,
  SearchX,
} from "lucide-react";
import type { FocusEvent, ReactNode } from "react";
import { useNavigate, useParams } from "react-router";

import { ScreenHeader } from "../../../components/app/ScreenHeader";
import { ScreenMessage } from "../../../components/app/ScreenMessage";
import { Alert } from "../../../components/ui/Alert";
import { Button } from "../../../components/ui/Button";
import { ButtonLink } from "../../../components/ui/ButtonLink";
import { Card } from "../../../components/ui/Card";
import { CurrencyField } from "../../../components/ui/CurrencyField";
import { SelectField } from "../../../components/ui/SelectField";
import { Skeleton } from "../../../components/ui/Skeleton";
import { StateMessage } from "../../../components/ui/StateMessage";
import { TextAreaField } from "../../../components/ui/TextAreaField";
import { TextField } from "../../../components/ui/TextField";
import { TextLink } from "../../../components/ui/TextLink";
import { useToast } from "../../../components/ui/toast/useToast";
import { parseId, type ProductId } from "../../../domain/ids";
import { can } from "../../../domain/permissions";
import {
  PRODUCT_CATEGORIES,
  PRODUCT_CATEGORY,
  type Product,
  type ProductCategory,
} from "../../../domain/product";
import { formatDateTime } from "../../../lib/dates";
import { formatCents } from "../../../lib/money";
import { PRODUCT_FIELD_RULES } from "../../../services/productService";
import { useServices } from "../../../services/servicesContext";
import { useSession } from "../../../auth/useSession";
import { adjustmentPath } from "../inventory/inventoryPaths";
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
  EMPTY_PRODUCT,
  PRODUCT_FIELDS,
  PRODUCT_FIELD_LABEL,
  differentFields,
  draftOf,
  fieldsOf,
  minimumStockInput,
  productErrorsFromApi,
  readableValue,
  skuInput,
  validateProduct,
  type ProductField,
} from "./productForm";

const CATEGORY_OPTIONS = PRODUCT_CATEGORIES.map((category) => ({
  value: category,
  label: PRODUCT_CATEGORY[category].label,
}));

const LIST_PATH = "/app/produtos";

/** T10 for a new product: only those who manage products reach it. */
export function NewProductPage() {
  return (
    <div className="grid max-w-3xl gap-6">
      <BackToList path={LIST_PATH}>Voltar para produtos</BackToList>
      <ProductEditor product={null} />
    </div>
  );
}

/** T10 for a product already saved: edited by who manages, read by the others. */
export function ProductPage() {
  const { products } = useServices();
  const session = useSession();
  const canManage = can(session.profile, "products:manage");
  const canDelete = can(session.profile, "products:delete");
  const toast = useToast();
  const navigate = useNavigate();
  const back = useListReturn(LIST_PATH);
  const copyActions = useCopyActions();
  const id = parseId<"Product">(useParams().id ?? "");
  const loaded = useLoad(`product ${id}`, (signal) =>
    id ? products.get(id, { signal }) : Promise.resolve(null),
  );
  // While the product is read again, the screen keeps the version it has.
  const kept = loaded.latest?.id === id ? loaded.latest : undefined;
  const product = loaded.status === "ready" ? loaded.data : (kept ?? undefined);

  if (loaded.status === "error" && !kept) {
    return (
      <div className="grid max-w-3xl gap-6">
        <BackToList path={LIST_PATH}>Voltar para produtos</BackToList>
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

  if (product === undefined) {
    return (
      <div className="grid max-w-3xl gap-6" aria-busy="true">
        <BackToList path={LIST_PATH}>Voltar para produtos</BackToList>
        <p aria-live="polite" className="sr-only">
          Carregando o produto…
        </p>
        <Card className="grid gap-4">
          <Skeleton className="h-6 w-64 max-w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-24 w-full" />
        </Card>
      </div>
    );
  }

  if (product === null) {
    return (
      <ScreenMessage
        icon={SearchX}
        overline="Produto não encontrado"
        title="Não encontramos este produto"
        actions={<ButtonLink to={back.to}>Ver produtos</ButtonLink>}
      >
        <p>O endereço pode ter sido digitado errado.</p>
      </ScreenMessage>
    );
  }

  return (
    <div className="grid max-w-3xl gap-6">
      <BackToList path={LIST_PATH}>Voltar para produtos</BackToList>
      {loaded.status === "error" && (
        <Alert tone="danger" role="alert">
          {errorMessage(loaded.error)} A situação mostrada pode estar
          desatualizada.
        </Alert>
      )}
      {canManage ? (
        <ProductEditor
          key={product.id}
          product={product}
          onOutdated={loaded.reload}
          situation={(stored, dirty) => (
            <SituationCard
              noun="produto"
              name={stored.sku}
              active={stored.active}
              activeMeaning="Ativo: aparece para novos pedidos."
              inactiveMeaning="Inativo: não entra em novos pedidos. Os pedidos já feitos continuam como estão, e o produto pode ser ativado de novo."
              blockedReason={
                dirty
                  ? `Salve ou descarte as alterações antes de mudar a situação${canDelete && !stored.inUse ? " ou excluir" : ""}.`
                  : undefined
              }
              moreActions={copyActions({
                noun: "produto",
                code: { label: "SKU", value: stored.sku },
                path: `${LIST_PATH}/${product.id}`,
              })}
              deletion={
                !canDelete
                  ? undefined
                  : stored.inUse
                    ? {
                        refusal:
                          "Já foi usado em pedidos ou no estoque: pode ser desativado, mas não excluído.",
                      }
                    : {
                        code: { label: "SKU", value: stored.sku },
                        normalize: skuInput,
                        run: (confirmation) =>
                          products.delete(
                            { id: stored.id, version: stored.version },
                            confirmation,
                          ),
                        onGone: (message) => {
                          toast.success(message);
                          // Back must not open the product that is gone.
                          void navigate(back.to, { replace: true });
                        },
                      }
              }
              activate={() => products.activate(product.id)}
              deactivate={() => products.deactivate(product.id)}
              onChanged={loaded.reload}
            />
          )}
        />
      ) : (
        <ProductDetails product={product} />
      )}
    </div>
  );
}

type ProductEditorProps = {
  /** The product to change, or null for a new one */
  product: Product | null;
  /** Someone else changed the product: the screen reads it again */
  onOutdated?: () => void;
  /**
   * The card of the situation: it shows the product as it is stored, and
   * knows if the form has unsaved changes.
   */
  situation?: (stored: Product, dirty: boolean) => ReactNode;
};

function ProductEditor({ product, onOutdated, situation }: ProductEditorProps) {
  const { products } = useServices();
  const toast = useToast();
  const navigate = useNavigate();
  const back = useListReturn(LIST_PATH);
  const editor = useRecordEditor({
    record: product,
    empty: EMPTY_PRODUCT,
    fieldsOf,
    order: PRODUCT_FIELDS,
    validate: validateProduct,
    differentFields,
    errorsFromApi: productErrorsFromApi,
    save: (base, fields) =>
      base
        ? products.update(
            { id: base.id, version: base.version },
            draftOf(fields),
          )
        : products.create(draftOf(fields)),
    readAgain: async (id) => {
      onOutdated?.();
      return products.get(id as ProductId);
    },
    failureMessage: "Não foi possível salvar o produto agora.",
  });
  const { fields, errors, latestFields } = editor;
  const conflict = editor.latest !== null;

  /** The hint of a field: its current value, while in conflict. */
  function hintOf(field: ProductField, hint?: string) {
    if (latestFields && editor.changedInLatest.includes(field)) {
      return `Valor atual: ${readableValue(field, latestFields)}`;
    }
    return hint;
  }

  function handleSaved(saved: Product, created: boolean) {
    if (created) {
      toast.success(`Produto ${saved.sku} cadastrado.`);
      // Back from the product goes to the list, not to an empty form.
      void navigate(`${LIST_PATH}/${saved.id}`, {
        replace: true,
        state: back.state,
      });
    } else {
      toast.success(`Produto ${saved.sku} salvo.`);
    }
  }

  const blur =
    (field: ProductField) =>
    (
      event: FocusEvent<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >,
    ) =>
      editor.markTouched(field, event);

  return (
    <>
      <ScreenHeader
        module="products"
        title={editor.base ? editor.base.name : "Novo produto"}
        badge={editor.base && <SituationBadge active={editor.base.active} />}
        action={editor.base && <StockEntryLink id={editor.base.id} />}
      >
        <p className="text-sm text-fg-muted">
          {editor.base ? (
            <>
              <span className="font-mono">{editor.base.sku}</span> · atualizado
              em {formatDateTime(editor.base.updatedAt)}
            </>
          ) : (
            "O produto novo começa com estoque zero."
          )}
        </p>
      </ScreenHeader>

      {conflict && (
        <OutdatedAlert
          noun="produto"
          changed={editor.changedInLatest.map(
            (field) => PRODUCT_FIELD_LABEL[field],
          )}
          onUseLatest={editor.takeLatest}
          onKeepMine={editor.keepMine}
        />
      )}

      <Card highlighted>
        <form
          noValidate
          aria-label={editor.base ? "Dados do produto" : "Novo produto"}
          onSubmit={(event) => void editor.submit(event, handleSaved)}
          className="grid gap-5"
        >
          <p className="text-xs text-fg-muted">
            Campos com <span className="text-danger">*</span> são obrigatórios.
          </p>

          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              label="SKU"
              name="sku"
              required
              autoComplete="off"
              spellCheck={false}
              maxLength={PRODUCT_FIELD_RULES.sku.maxLength}
              value={fields.sku}
              onChange={(event) =>
                editor.setField("sku", skuInput(event.target.value))
              }
              onBlur={blur("sku")}
              hint={hintOf("sku", "Código único, como ESC-010.")}
              error={errors.sku}
            />
            <SelectField
              label="Categoria"
              name="category"
              required
              placeholder="Escolha a categoria"
              options={CATEGORY_OPTIONS}
              value={fields.category}
              onChange={(event) =>
                editor.setField(
                  "category",
                  event.target.value as ProductCategory | "",
                )
              }
              onBlur={blur("category")}
              hint={hintOf("category")}
              error={errors.category}
            />
          </div>

          <TextField
            label="Nome"
            name="name"
            required
            maxLength={PRODUCT_FIELD_RULES.name.maxLength}
            value={fields.name}
            onChange={(event) => editor.setField("name", event.target.value)}
            onBlur={blur("name")}
            hint={hintOf("name")}
            error={errors.name}
          />

          <TextAreaField
            label="Descrição"
            name="description"
            rows={4}
            maxLength={PRODUCT_FIELD_RULES.description.maxLength}
            value={fields.description}
            onChange={(event) =>
              editor.setField("description", event.target.value)
            }
            onBlur={blur("description")}
            hint={hintOf(
              "description",
              `${fields.description.length} de ${PRODUCT_FIELD_RULES.description.maxLength} caracteres`,
            )}
            error={errors.description}
          />

          <div className="grid gap-5 sm:grid-cols-2">
            <CurrencyField
              label="Preço"
              name="priceCents"
              required
              cents={fields.priceCents}
              onCentsChange={(cents) => editor.setField("priceCents", cents)}
              onBlur={blur("priceCents")}
              hint={hintOf(
                "priceCents",
                "O preço de novos pedidos; os já feitos mantêm o seu.",
              )}
              error={errors.priceCents}
            />
            <TextField
              label="Estoque mínimo"
              name="minimumStock"
              required
              inputMode="numeric"
              value={fields.minimumStock}
              onChange={(event) =>
                editor.setField(
                  "minimumStock",
                  minimumStockInput(event.target.value),
                )
              }
              onBlur={blur("minimumStock")}
              hint={hintOf(
                "minimumStock",
                "Abaixo dele, o estoque mostra um alerta.",
              )}
              error={errors.minimumStock}
            />
          </div>

          {editor.problem && (
            <Alert tone="danger" role="alert">
              {editor.problem.message}
              {editor.problem.kind === "missing" ? (
                <>
                  {" "}
                  <TextLink to={back.to}>Voltar para produtos</TextLink>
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
              Salvar produto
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

/** To the window of T11 that adjusts the stock, with this product chosen. */
function StockEntryLink({ id }: { id: ProductId }) {
  const session = useSession();

  return (
    can(session.profile, "inventory:adjust") && (
      <ButtonLink variant="secondary" to={adjustmentPath(id)}>
        <PackagePlus aria-hidden="true" className="size-4" />
        Registrar entrada de estoque
      </ButtonLink>
    )
  );
}

/** T10 for who only views products: the fields, without the actions. */
function ProductDetails({ product }: { product: Product }) {
  const rows: [string, ReactNode][] = [
    ["SKU", <span className="font-mono">{product.sku}</span>],
    ["Categoria", PRODUCT_CATEGORY[product.category].label],
    ["Preço", formatCents(product.priceCents)],
    ["Estoque mínimo", product.minimumStock],
    [
      "Descrição",
      product.description.trim() === "" ? "—" : product.description,
    ],
    ["Situação", <SituationBadge active={product.active} />],
    ["Atualizado em", formatDateTime(product.updatedAt)],
  ];
  return (
    <>
      <ScreenHeader
        module="products"
        title={product.name}
        action={<StockEntryLink id={product.id} />}
      />
      <Card highlighted>
        <dl className="grid gap-4 sm:grid-cols-[12rem_1fr]">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-sm font-medium text-fg-muted">{label}</dt>
              <dd className="text-fg whitespace-pre-line">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6 text-sm text-fg-muted">
          Só o perfil Administrador altera produtos.
        </p>
      </Card>
    </>
  );
}
