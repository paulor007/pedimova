import type { IsoDateTime, UserActor } from "../domain/common";
import type { Customer } from "../domain/customer";
import type { StockAdjustment } from "../domain/inventory";
import type { NotificationKind } from "../domain/notification";
import type { PaymentMethod } from "../domain/payment";
import type { Product } from "../domain/product";

/*
 * The reference scenario of section 11 of the visual briefing, written as
 * the operations that lead to it. The generator replays them through the
 * rules, so the data can never contradict them.
 */

/** The briefing describes the platform at this moment. */
export const REFERENCE_MOMENT = "2026-10-19T14:30:00-03:00";

/** Seed of the ids and of the details the briefing leaves open. */
export const DEMO_SEED = 20261019;

/** When the catalog and the customers were registered. */
export const REGISTERED_AT = "2026-09-01T09:00:00-03:00";

const RAFAEL: UserActor = {
  kind: "USER",
  name: "Rafael Lima",
  profile: "ATTENDANT",
};
const JOANA: UserActor = {
  kind: "USER",
  name: "Joana Ribeiro",
  profile: "STOCK_CLERK",
};
const CARLOS: UserActor = {
  kind: "USER",
  name: "Carlos Mendes",
  profile: "FINANCE",
};
const MARINA: UserActor = {
  kind: "USER",
  name: "Marina Duarte",
  profile: "ADMIN",
};

/* Catalog ---------------------------------------------------------------- */

export type ScenarioProduct = Readonly<
  Pick<
    Product,
    "sku" | "name" | "description" | "category" | "priceCents" | "minimumStock"
  > & {
    /** Units in the warehouse before the first step */
    initialStock: number;
  }
>;

export const PRODUCTS: readonly ScenarioProduct[] = [
  {
    sku: "COZ-001",
    name: "Garrafa térmica 1 L",
    description: "Aço inox com tampa de rosca; mantém a temperatura por 12 h.",
    category: "KITCHEN",
    priceCents: 8990,
    minimumStock: 10,
    initialStock: 44,
  },
  {
    sku: "COZ-002",
    name: "Jogo de facas inox, 6 peças",
    description: "Lâminas de aço inox e cabos de polipropileno, com suporte.",
    category: "KITCHEN",
    priceCents: 14900,
    minimumStock: 8,
    initialStock: 8,
  },
  {
    sku: "COZ-003",
    name: "Pote hermético 500 ml",
    description: "Vidro com tampa de travas e vedação de silicone.",
    category: "KITCHEN",
    priceCents: 2450,
    minimumStock: 40,
    initialStock: 190,
  },
  {
    sku: "ESC-001",
    name: "Caderno universitário 200 folhas",
    description: "Capa dura, 10 matérias, folhas pautadas.",
    category: "OFFICE",
    priceCents: 3290,
    minimumStock: 30,
    initialStock: 95,
  },
  {
    sku: "ESC-002",
    name: "Cadeira de escritório ergonômica",
    description: "Encosto em tela, apoio lombar e braços reguláveis.",
    category: "OFFICE",
    priceCents: 129900,
    minimumStock: 5,
    initialStock: 4,
  },
  {
    sku: "LIM-001",
    name: "Detergente neutro 5 L",
    description: "Uso profissional, biodegradável.",
    category: "CLEANING",
    priceCents: 3870,
    minimumStock: 20,
    initialStock: 36,
  },
  {
    sku: "ELE-001",
    name: "Cafeteira elétrica 30 xícaras",
    description: "Jarra de vidro e placa de aquecimento.",
    category: "APPLIANCES",
    priceCents: 21990,
    minimumStock: 6,
    initialStock: 18,
  },
  {
    sku: "ELE-002",
    name: "Liquidificador 900 W",
    description: "Copo de 2,5 L e cinco velocidades.",
    category: "APPLIANCES",
    priceCents: 18900,
    minimumStock: 4,
    initialStock: 1,
  },
];

export type ScenarioCustomer = Readonly<
  Pick<Customer, "kind" | "name" | "document" | "email" | "phone" | "address">
>;

export const CUSTOMERS: readonly ScenarioCustomer[] = [
  {
    kind: "COMPANY",
    name: "Empório Serra Azul Ltda",
    document: "11222333000181",
    email: "compras.serraazul@exemplo.com.br",
    phone: "3135550101",
    address: {
      postalCode: "30110000",
      street: "Rua das Acácias",
      number: "120",
      complement: null,
      district: "Centro",
      city: "Belo Horizonte",
      state: "MG",
    },
  },
  {
    kind: "COMPANY",
    name: "Papelaria Ponto Final Ltda",
    document: "45678123000114",
    email: "contato.pontofinal@exemplo.com.br",
    phone: "1135550102",
    address: {
      postalCode: "05422001",
      street: "Rua dos Pinheiros",
      number: "870",
      complement: "Loja 2",
      district: "Pinheiros",
      city: "São Paulo",
      state: "SP",
    },
  },
  {
    kind: "COMPANY",
    name: "Cantina Bela Vista Ltda",
    document: "90817263000180",
    email: "financeiro.belavista@exemplo.com.br",
    phone: "2735550103",
    address: {
      postalCode: "29010120",
      street: "Rua Sete de Setembro",
      number: "410",
      complement: null,
      district: "Centro",
      city: "Vitória",
      state: "ES",
    },
  },
  {
    kind: "PERSON",
    name: "Ana Beatriz Souza",
    document: "12345678909",
    email: "ana.souza@exemplo.com.br",
    phone: "31995550104",
    address: {
      postalCode: "32040190",
      street: "Rua das Orquídeas",
      number: "58",
      complement: "Apto 302",
      district: "Eldorado",
      city: "Contagem",
      state: "MG",
    },
  },
  {
    kind: "PERSON",
    name: "Lucas Pereira Alves",
    document: "98765432100",
    email: "lucas.alves@exemplo.com.br",
    phone: "21995550105",
    address: {
      postalCode: "24220031",
      street: "Rua Gavião Peixoto",
      number: "215",
      complement: "Bloco B",
      district: "Icaraí",
      city: "Niterói",
      state: "RJ",
    },
  },
];

/* Operations ------------------------------------------------------------- */

/** A product by SKU and the quantity ordered. */
type Line = readonly [sku: string, quantity: number];

/**
 * One operation of the scenario. Orders, customers and products are named
 * the way people name them: number, name and SKU.
 */
export type ScenarioStep = Readonly<
  { at: IsoDateTime } & (
    | {
        step: "ORDER";
        number: number;
        customer: string;
        lines: readonly Line[];
        method: PaymentMethod;
        /** First characters of the payment id, as T12 shows it */
        paymentPrefix: string;
        by: UserActor;
      }
    | { step: "PIX_CHARGE"; number: number; responseTimeMs: number }
    | {
        step: "CARD_ANSWER";
        number: number;
        approved: boolean;
        responseTimeMs: number;
      }
    | {
        step: "PROVIDER_FAILURE";
        number: number;
        outcome: "TIMED_OUT" | "NOT_SENT";
        nextAttemptAt: IsoDateTime | null;
      }
    | { step: "PIX_PAID"; number: number; transaction: string }
    | { step: "PIX_EXPIRY"; number: number }
    | { step: "PICKING"; number: number; by: UserActor }
    | {
        step: "SHIPPING";
        number: number;
        by: UserActor;
        trackingCode: string | null;
        emailDelivered: boolean;
      }
    | { step: "DELIVERY"; number: number; by: UserActor }
    | { step: "CANCELLATION"; number: number; by: UserActor; note: string }
    | {
        step: "EMAIL_RETRY";
        number: number;
        email: NotificationKind;
        delivered: boolean;
      }
    | {
        step: "ADJUSTMENT";
        sku: string;
        adjustment: StockAdjustment;
        quantity: number;
        reason: string;
        by: UserActor;
      }
    | { step: "CUSTOMER_DEACTIVATED"; customer: string }
    | { step: "PRODUCT_DEACTIVATED"; sku: string }
  )
>;

/** Every operation, in the order it happened. */
export const STEPS: readonly ScenarioStep[] = [
  // 13/10: the PIX of #1036 is never paid.
  {
    at: "2026-10-13T16:02:00-03:00",
    step: "ORDER",
    number: 1036,
    customer: "Lucas Pereira Alves",
    lines: [["ELE-002", 1]],
    method: "PIX",
    paymentPrefix: "3c91e0",
    by: RAFAEL,
  },
  {
    at: "2026-10-13T16:02:00-03:00",
    step: "PIX_CHARGE",
    number: 1036,
    responseTimeMs: 210,
  },
  { at: "2026-10-13T16:17:00-03:00", step: "PIX_EXPIRY", number: 1036 },

  // 14/10: the last blender is defective, and the product leaves the catalog.
  {
    at: "2026-10-14T09:00:00-03:00",
    step: "ADJUSTMENT",
    sku: "ELE-002",
    adjustment: { type: "LOSS", direction: "OUT" },
    quantity: 1,
    reason: "Unidade com defeito, devolvida ao fornecedor",
    by: JOANA,
  },
  {
    at: "2026-10-14T09:05:00-03:00",
    step: "PRODUCT_DEACTIVATED",
    sku: "ELE-002",
  },
  {
    at: "2026-10-14T10:15:00-03:00",
    step: "ORDER",
    number: 1037,
    customer: "Cantina Bela Vista Ltda",
    lines: [["ELE-001", 2]],
    method: "CARD",
    paymentPrefix: "47b2d5",
    by: RAFAEL,
  },
  {
    at: "2026-10-14T10:15:00-03:00",
    step: "CARD_ANSWER",
    number: 1037,
    approved: false,
    responseTimeMs: 320,
  },

  // 15/10
  {
    at: "2026-10-15T09:12:00-03:00",
    step: "ORDER",
    number: 1038,
    customer: "Empório Serra Azul Ltda",
    lines: [
      ["COZ-003", 10],
      ["COZ-001", 2],
    ],
    method: "PIX",
    paymentPrefix: "5a0c7f",
    by: RAFAEL,
  },
  {
    at: "2026-10-15T09:12:00-03:00",
    step: "PIX_CHARGE",
    number: 1038,
    responseTimeMs: 190,
  },
  {
    at: "2026-10-15T09:20:00-03:00",
    step: "PIX_PAID",
    number: 1038,
    transaction: "txn_1038",
  },
  {
    at: "2026-10-15T10:00:00-03:00",
    step: "CUSTOMER_DEACTIVATED",
    customer: "Lucas Pereira Alves",
  },
  {
    at: "2026-10-15T14:00:00-03:00",
    step: "PICKING",
    number: 1038,
    by: JOANA,
  },

  // 16/10
  {
    at: "2026-10-16T10:30:00-03:00",
    step: "SHIPPING",
    number: 1038,
    by: JOANA,
    trackingCode: null,
    emailDelivered: true,
  },
  {
    at: "2026-10-16T10:40:00-03:00",
    step: "ORDER",
    number: 1039,
    customer: "Cantina Bela Vista Ltda",
    lines: [
      ["ELE-001", 1],
      ["LIM-001", 4],
    ],
    method: "CARD",
    paymentPrefix: "6e19b4",
    by: RAFAEL,
  },
  {
    at: "2026-10-16T10:40:00-03:00",
    step: "CARD_ANSWER",
    number: 1039,
    approved: true,
    responseTimeMs: 280,
  },

  // 17/10
  {
    at: "2026-10-17T09:30:00-03:00",
    step: "PICKING",
    number: 1039,
    by: JOANA,
  },
  {
    at: "2026-10-17T11:15:00-03:00",
    step: "DELIVERY",
    number: 1038,
    by: JOANA,
  },
  {
    at: "2026-10-17T15:05:00-03:00",
    step: "ORDER",
    number: 1040,
    customer: "Papelaria Ponto Final Ltda",
    lines: [["ESC-001", 20]],
    method: "CARD",
    paymentPrefix: "7d58a2",
    by: RAFAEL,
  },
  {
    at: "2026-10-17T15:05:00-03:00",
    step: "CARD_ANSWER",
    number: 1040,
    approved: true,
    responseTimeMs: 300,
  },

  // 18/10: pay_8f3a21 receives the same confirmation twice.
  {
    at: "2026-10-18T08:47:03-03:00",
    step: "ORDER",
    number: 1041,
    customer: "Ana Beatriz Souza",
    lines: [
      ["COZ-002", 1],
      ["COZ-003", 3],
    ],
    method: "PIX",
    paymentPrefix: "8f3a21",
    by: RAFAEL,
  },
  {
    at: "2026-10-18T08:47:03-03:00",
    step: "PIX_CHARGE",
    number: 1041,
    responseTimeMs: 180,
  },
  {
    at: "2026-10-18T08:52:41-03:00",
    step: "PIX_PAID",
    number: 1041,
    transaction: "txn_1041",
  },
  {
    at: "2026-10-18T08:52:44-03:00",
    step: "PIX_PAID",
    number: 1041,
    transaction: "txn_1041",
  },
  {
    at: "2026-10-18T09:30:00-03:00",
    step: "CANCELLATION",
    number: 1040,
    by: CARLOS,
    note: "Cliente desistiu da compra",
  },
  // The "pedido enviado" e-mail of #1039 fails five times and goes to the DLQ.
  {
    at: "2026-10-18T16:05:00-03:00",
    step: "SHIPPING",
    number: 1039,
    by: JOANA,
    trackingCode: "OF483920175BR",
    emailDelivered: false,
  },
  ...["16:06", "16:07", "16:09", "16:12"].map((time): ScenarioStep => ({
    at: `2026-10-18T${time}:00-03:00`,
    step: "EMAIL_RETRY",
    number: 1039,
    email: "ORDER_SHIPPED",
    delivered: false,
  })),

  // 19/10: the movements of today in T11.
  {
    at: "2026-10-19T08:40:00-03:00",
    step: "PICKING",
    number: 1041,
    by: JOANA,
  },
  {
    at: "2026-10-19T09:10:00-03:00",
    step: "ADJUSTMENT",
    sku: "LIM-001",
    adjustment: { type: "ENTRY", direction: "IN" },
    quantity: 24,
    reason: "Reposição do fornecedor",
    by: JOANA,
  },
  {
    at: "2026-10-19T11:20:02-03:00",
    step: "ORDER",
    number: 1042,
    customer: "Empório Serra Azul Ltda",
    lines: [
      ["ESC-002", 1],
      ["ESC-001", 5],
    ],
    method: "CARD",
    paymentPrefix: "92c6e8",
    by: RAFAEL,
  },
  {
    at: "2026-10-19T11:20:03-03:00",
    step: "CARD_ANSWER",
    number: 1042,
    approved: true,
    responseTimeMs: 740,
  },
  {
    at: "2026-10-19T14:18:00-03:00",
    step: "ORDER",
    number: 1043,
    customer: "Papelaria Ponto Final Ltda",
    lines: [
      ["COZ-001", 2],
      ["COZ-002", 1],
    ],
    method: "PIX",
    paymentPrefix: "a1d743",
    by: RAFAEL,
  },
  {
    at: "2026-10-19T14:18:00-03:00",
    step: "PIX_CHARGE",
    number: 1043,
    responseTimeMs: 160,
  },
  // #1044 is the order of the lab session: the provider does not answer.
  {
    at: "2026-10-19T14:26:05-03:00",
    step: "ORDER",
    number: 1044,
    customer: "Ana Beatriz Souza",
    lines: [["ELE-001", 1]],
    method: "CARD",
    paymentPrefix: "b5e08c",
    by: MARINA,
  },
  ...["14:26:05", "14:26:08", "14:26:11"].map((time): ScenarioStep => ({
    at: `2026-10-19T${time}-03:00`,
    step: "PROVIDER_FAILURE",
    number: 1044,
    outcome: "TIMED_OUT",
    nextAttemptAt: null,
  })),
  {
    at: "2026-10-19T14:26:35-03:00",
    step: "PROVIDER_FAILURE",
    number: 1044,
    outcome: "NOT_SENT",
    nextAttemptAt: "2026-10-19T14:31:00-03:00",
  },
];
