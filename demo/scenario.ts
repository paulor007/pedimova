/*
 * What the public demonstration has every morning (ADR 0039): the catalog and
 * the customers of the reference scenario, a few more of each, and the orders
 * of the last four weeks. Everybody and everything here is invented.
 *
 * Only what happened and when is written here. data.ts makes it happen through
 * the API, as the people of the distributor would, so that no rule is skipped.
 */
import {
  CUSTOMERS as REFERENCE_CUSTOMERS,
  PRODUCTS as REFERENCE_PRODUCTS,
  type ScenarioCustomer,
  type ScenarioProduct,
} from "../frontend/src/demo/scenario.ts";

type DemoProduct = Omit<ScenarioProduct, "initialStock">;

export const PRODUCTS: readonly DemoProduct[] = [
  ...REFERENCE_PRODUCTS.map(({ initialStock: _, ...product }) => product),
  {
    sku: "COZ-004",
    name: "Assadeira de alumínio 40 cm",
    description: "Alumínio polido, com alças.",
    category: "KITCHEN",
    priceCents: 5690,
    minimumStock: 15,
  },
  {
    sku: "ESC-003",
    name: "Caneta esferográfica azul, caixa com 50",
    description: "Ponta média de 1,0 mm.",
    category: "OFFICE",
    priceCents: 4750,
    minimumStock: 20,
  },
  {
    sku: "LIM-002",
    name: "Pano multiuso, rolo com 300",
    description: "Picotado, para limpeza leve.",
    category: "CLEANING",
    priceCents: 8290,
    minimumStock: 12,
  },
  {
    sku: "ELE-003",
    name: "Ventilador de mesa 40 cm",
    description: "Três velocidades e grade removível.",
    category: "APPLIANCES",
    priceCents: 17990,
    minimumStock: 8,
  },
];

export const CUSTOMERS: readonly ScenarioCustomer[] = [
  ...REFERENCE_CUSTOMERS,
  {
    kind: "COMPANY",
    name: "Pousada Vale das Araras Ltda",
    document: "33444555000181",
    email: "reservas.araras@exemplo.com.br",
    phone: "6235550106",
    address: {
      postalCode: "73770000",
      street: "Rua dos Buritis",
      number: "75",
      complement: null,
      district: "Setor Turístico",
      city: "Alto Paraíso de Goiás",
      state: "GO",
    },
  },
  {
    kind: "COMPANY",
    name: "Escola Caminho do Saber Ltda",
    document: "55666777000181",
    email: "secretaria.caminho@exemplo.com.br",
    phone: "4135550107",
    address: {
      postalCode: "80010000",
      street: "Rua Quinze de Novembro",
      number: "1450",
      complement: "Bloco A",
      district: "Centro",
      city: "Curitiba",
      state: "PR",
    },
  },
  {
    kind: "PERSON",
    name: "Helena Prado Martins",
    document: "11122233396",
    email: "helena.martins@exemplo.com.br",
    phone: "71995550108",
    address: {
      postalCode: "40140110",
      street: "Rua do Farol",
      number: "33",
      complement: "Apto 101",
      district: "Barra",
      city: "Salvador",
      state: "BA",
    },
  },
  {
    kind: "PERSON",
    name: "Otávio Reis Fontana",
    document: "22233344405",
    email: "otavio.fontana@exemplo.com.br",
    phone: "51995550109",
    address: {
      postalCode: "90040060",
      street: "Avenida das Laranjeiras",
      number: "902",
      complement: null,
      district: "Farroupilha",
      city: "Porto Alegre",
      state: "RS",
    },
  },
];

/** How far an order went, and why it stopped when it was cancelled. */
export type Outcome =
  | "AWAITING_PAYMENT"
  | "PAID"
  | "PICKING"
  | "SHIPPED"
  | "DELIVERED"
  /** The card is refused */
  | "DECLINED"
  /** There is less in the warehouse than what was asked for */
  | "NO_STOCK"
  /** Somebody gave up after paying, and the money goes back */
  | "GAVE_UP";

export type DemoOrder = Readonly<{
  /** How many days before today it was made; null is now, when this runs */
  daysAgo: number | null;
  /** The hour in Brasília */
  at: string;
  /** The beginning of the name of the customer */
  customer: string;
  lines: readonly (readonly [sku: string, quantity: number])[];
  method: "PIX" | "CARD";
  outcome: Outcome;
}>;

const order = (
  daysAgo: number | null,
  at: string,
  customer: string,
  lines: DemoOrder["lines"],
  method: DemoOrder["method"],
  outcome: Outcome,
): DemoOrder => ({ daysAgo, at, customer, lines, method, outcome });

/** In the order they were made. */
export const ORDERS: readonly DemoOrder[] = [
  order(
    27,
    "09:12",
    "Empório",
    [
      ["COZ-003", 24],
      ["COZ-001", 4],
    ],
    "PIX",
    "DELIVERED",
  ),
  order(
    26,
    "14:35",
    "Escola",
    [
      ["ESC-001", 40],
      ["ESC-003", 6],
    ],
    "CARD",
    "DELIVERED",
  ),
  order(
    24,
    "10:48",
    "Cantina",
    [
      ["LIM-001", 6],
      ["LIM-002", 2],
    ],
    "PIX",
    "DELIVERED",
  ),
  order(23, "16:20", "Ana Beatriz", [["COZ-002", 1]], "CARD", "DELIVERED"),
  order(
    21,
    "11:05",
    "Pousada",
    [
      ["ELE-003", 4],
      ["ELE-001", 1],
    ],
    "PIX",
    "DELIVERED",
  ),
  order(20, "09:40", "Lucas", [["ELE-002", 1]], "CARD", "DECLINED"),
  order(
    19,
    "15:10",
    "Papelaria",
    [
      ["ESC-001", 30],
      ["ESC-003", 10],
    ],
    "PIX",
    "DELIVERED",
  ),
  order(
    17,
    "10:22",
    "Helena",
    [
      ["COZ-004", 2],
      ["COZ-003", 6],
    ],
    "CARD",
    "DELIVERED",
  ),
  order(
    16,
    "13:50",
    "Empório",
    [
      ["COZ-001", 6],
      ["COZ-004", 4],
    ],
    "PIX",
    "DELIVERED",
  ),
  order(14, "09:18", "Escola", [["ESC-002", 2]], "CARD", "GAVE_UP"),
  order(
    13,
    "11:36",
    "Cantina",
    [
      ["ELE-001", 2],
      ["LIM-001", 4],
    ],
    "PIX",
    "DELIVERED",
  ),
  order(12, "17:02", "Otávio", [["ELE-003", 1]], "CARD", "DELIVERED"),
  order(
    10,
    "10:15",
    "Pousada",
    [
      ["LIM-002", 4],
      ["COZ-003", 18],
    ],
    "PIX",
    "DELIVERED",
  ),
  order(9, "14:44", "Papelaria", [["ESC-002", 12]], "PIX", "NO_STOCK"),
  order(
    8,
    "09:55",
    "Ana Beatriz",
    [
      ["COZ-001", 1],
      ["COZ-003", 3],
    ],
    "PIX",
    "DELIVERED",
  ),
  order(
    6,
    "10:30",
    "Empório",
    [
      ["COZ-004", 6],
      ["COZ-002", 2],
    ],
    "CARD",
    "DELIVERED",
  ),
  order(
    6,
    "15:25",
    "Escola",
    [
      ["ESC-001", 25],
      ["ESC-003", 4],
    ],
    "PIX",
    "DELIVERED",
  ),
  order(5, "11:12", "Helena", [["ELE-001", 1]], "CARD", "DELIVERED"),
  order(
    4,
    "09:26",
    "Cantina",
    [
      ["LIM-001", 8],
      ["LIM-002", 3],
    ],
    "PIX",
    "SHIPPED",
  ),
  order(
    3,
    "13:08",
    "Otávio",
    [
      ["COZ-002", 1],
      ["COZ-004", 1],
    ],
    "CARD",
    "DECLINED",
  ),
  order(
    3,
    "16:40",
    "Papelaria",
    [
      ["ESC-001", 20],
      ["ESC-002", 1],
    ],
    "CARD",
    "SHIPPED",
  ),
  order(
    2,
    "10:05",
    "Pousada",
    [
      ["ELE-003", 2],
      ["COZ-003", 12],
    ],
    "PIX",
    "SHIPPED",
  ),
  order(2, "14:18", "Ana Beatriz", [["COZ-001", 2]], "PIX", "GAVE_UP"),
  order(
    1,
    "09:32",
    "Empório",
    [
      ["COZ-003", 20],
      ["COZ-001", 3],
    ],
    "CARD",
    "PICKING",
  ),
  order(
    1,
    "11:20",
    "Helena",
    [
      ["COZ-004", 1],
      ["LIM-002", 1],
    ],
    "PIX",
    "PICKING",
  ),
  order(
    1,
    "15:47",
    "Escola",
    [
      ["ESC-003", 8],
      ["ESC-001", 15],
    ],
    "CARD",
    "PAID",
  ),
  order(1, "17:31", "Otávio", [["ELE-001", 1]], "PIX", "PAID"),
  // Made as this runs: the first waits for its PIX, and expires in 15 minutes.
  order(null, "", "Papelaria", [["ESC-003", 5]], "PIX", "AWAITING_PAYMENT"),
  order(null, "", "Cantina", [["LIM-001", 2]], "CARD", "PAID"),
];

/** What is in the warehouse when the day begins. The ones left out have none. */
export const FREE_TODAY: Readonly<Record<string, number>> = {
  "COZ-001": 22,
  "COZ-002": 5,
  "COZ-003": 96,
  "COZ-004": 31,
  "ESC-001": 58,
  "ESC-002": 3,
  "ESC-003": 44,
  "LIM-001": 14,
  "LIM-002": 26,
  "ELE-001": 9,
  "ELE-003": 17,
};

export type DemoAdjustment = Readonly<{
  daysAgo: number;
  at: string;
  sku: string;
  type: "ENTRY" | "LOSS" | "COUNT_CORRECTION";
  direction: "IN" | "OUT";
  quantity: number;
  reason: string;
}>;

/** Beyond the first entry of each product, which data.ts works out. */
export const ADJUSTMENTS: readonly DemoAdjustment[] = [
  {
    daysAgo: 22,
    at: "08:30",
    sku: "ESC-001",
    type: "ENTRY",
    direction: "IN",
    quantity: 60,
    reason: "Reposição do fornecedor",
  },
  {
    daysAgo: 19,
    at: "09:00",
    sku: "ELE-002",
    type: "LOSS",
    direction: "OUT",
    quantity: 1,
    reason: "Unidade com defeito, devolvida ao fornecedor",
  },
  {
    daysAgo: 11,
    at: "17:45",
    sku: "COZ-003",
    type: "COUNT_CORRECTION",
    direction: "OUT",
    quantity: 2,
    reason: "Duas quebradas na contagem do mês",
  },
  {
    daysAgo: 7,
    at: "08:50",
    sku: "LIM-001",
    type: "ENTRY",
    direction: "IN",
    quantity: 24,
    reason: "Reposição do fornecedor",
  },
];

/** What left the catalog and the customers who no longer buy. */
export const DEACTIVATED = {
  product: { daysAgo: 19, at: "09:05", sku: "ELE-002" },
  customer: { daysAgo: 18, at: "10:00", name: "Lucas" },
} as const;
