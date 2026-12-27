/*
 * Pedimova masterdata service, version 1.
 *
 * Generated from contracts/masterdata-service.openapi.json by
 * `npm run api:types`. Do not edit: change the API, update the contract
 * and generate this file again.
 */

export interface AddressInput {
  city: string;
  complement?: string | null;
  district: string;
  number: string;
  postalCode: string;
  state:
    | "AC"
    | "AL"
    | "AM"
    | "AP"
    | "BA"
    | "CE"
    | "DF"
    | "ES"
    | "GO"
    | "MA"
    | "MG"
    | "MS"
    | "MT"
    | "PA"
    | "PB"
    | "PE"
    | "PI"
    | "PR"
    | "RJ"
    | "RN"
    | "RO"
    | "RR"
    | "RS"
    | "SC"
    | "SE"
    | "SP"
    | "TO";
  street: string;
}

export interface AddressModel {
  city: string;
  complement: string | null;
  district: string;
  number: string;
  postalCode: string;
  state:
    | "AC"
    | "AL"
    | "AM"
    | "AP"
    | "BA"
    | "CE"
    | "DF"
    | "ES"
    | "GO"
    | "MA"
    | "MG"
    | "MS"
    | "MT"
    | "PA"
    | "PB"
    | "PE"
    | "PI"
    | "PR"
    | "RJ"
    | "RN"
    | "RO"
    | "RR"
    | "RS"
    | "SC"
    | "SE"
    | "SP"
    | "TO";
  street: string;
}

export interface CustomerInput {
  address: AddressInput;
  /** CPF of a PERSON or CNPJ of a COMPANY, without punctuation: 11 digits for a CPF; 12 capital letters or digits followed by 2 digits for a CNPJ, which may be alphanumeric. The check digits must add up (modulo 11, each character worth its code minus that of '0'), and a number made of one repeated digit is refused. A document out of this rule answers 400 with the rule ValidDocument; a document of another customer answers 409 with the rule Unique. */
  document: string;
  email: string;
  kind: "PERSON" | "COMPANY";
  name: string;
  phone: string;
}

export interface CustomerModel {
  active: boolean;
  address: AddressModel;
  createdAt: string;
  /** CPF of a PERSON or CNPJ of a COMPANY, without punctuation: 11 digits for a CPF; 12 capital letters or digits followed by 2 digits for a CNPJ, which may be alphanumeric. The check digits must add up (modulo 11, each character worth its code minus that of '0'), and a number made of one repeated digit is refused. A document out of this rule answers 400 with the rule ValidDocument; a document of another customer answers 409 with the rule Unique. */
  document: string;
  email: string;
  id: string;
  inUse: boolean;
  kind: "PERSON" | "COMPANY";
  name: string;
  phone: string;
  updatedAt: string;
  version: number;
}

export interface CustomerSummaryModel {
  active: boolean;
  /** CPF of a PERSON or CNPJ of a COMPANY, without punctuation: 11 digits for a CPF; 12 capital letters or digits followed by 2 digits for a CNPJ, which may be alphanumeric. The check digits must add up (modulo 11, each character worth its code minus that of '0'), and a number made of one repeated digit is refused. A document out of this rule answers 400 with the rule ValidDocument; a document of another customer answers 409 with the rule Unique. */
  document: string;
  email: string;
  id: string;
  kind: "PERSON" | "COMPANY";
  name: string;
  phone: string;
}

/** A field of a request that a rule refused */
export interface FieldProblem {
  /** The rule that refused the field, such as NotBlank, Size, Pattern, Unique, ValidDocument, Enum or Type */
  code: string;
  /** What the rule asks, in English, for developers; never the value sent */
  detail: string;
  /** JSON Pointer (RFC 6901) to the field, such as #/address/postalCode */
  pointer: string;
}

export interface PageModelCustomerSummaryModel {
  first: number;
  items: CustomerSummaryModel[];
  last: number;
  page: number;
  pageCount: number;
  total: number;
}

export interface PageModelProductSummaryModel {
  first: number;
  items: ProductSummaryModel[];
  last: number;
  page: number;
  pageCount: number;
  total: number;
}

/** An error, in the format of RFC 9457 */
export interface Problem {
  detail?: string;
  /** Each field out of its rules; only in errors about fields */
  errors?: FieldProblem[];
  instance?: string;
  status: number;
  title: string;
  type?: string;
}

export interface ProductInput {
  category: "KITCHEN" | "OFFICE" | "CLEANING" | "APPLIANCES";
  description: string;
  minimumStock: number;
  name: string;
  priceCents: number;
  sku: string;
}

export interface ProductModel {
  active: boolean;
  category: "KITCHEN" | "OFFICE" | "CLEANING" | "APPLIANCES";
  createdAt: string;
  description: string;
  id: string;
  inUse: boolean;
  minimumStock: number;
  name: string;
  priceCents: number;
  sku: string;
  updatedAt: string;
  version: number;
}

export interface ProductSummaryModel {
  active: boolean;
  category: "KITCHEN" | "OFFICE" | "CLEANING" | "APPLIANCES";
  id: string;
  name: string;
  priceCents: number;
  sku: string;
}

/** The routes of the service, with what each one takes and answers. */
export interface MasterdataPaths {
  "/customers": {
    get: {
      query: {
        search?: string;
        active?: boolean;
        sortColumn?: "NAME";
        direction?: "ASC" | "DESC";
        page?: number;
      };
      responses: {
        200: PageModelCustomerSummaryModel;
        400: Problem;
        401: Problem;
        403: Problem;
        503: Problem;
      };
    };
    post: {
      body: CustomerInput;
      responses: {
        201: CustomerModel;
        400: Problem;
        401: Problem;
        403: Problem;
        409: Problem;
        503: Problem;
      };
    };
  };
  "/customers/{id}": {
    get: {
      path: {
        id: string;
      };
      header: {
        /** The ETag of a read already made; the same version answers 304, without the body */
        "If-None-Match"?: string;
      };
      responses: {
        200: CustomerModel;
        304: null;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        503: Problem;
      };
    };
    put: {
      path: {
        id: string;
      };
      header: {
        "If-Match": string;
      };
      body: CustomerInput;
      responses: {
        200: CustomerModel;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        409: Problem;
        412: Problem;
        428: Problem;
        503: Problem;
      };
    };
    delete: {
      path: {
        id: string;
      };
      header: {
        "If-Match": string;
        /** What the person typed to confirm the deletion: the SKU of the product, or the CPF or CNPJ of the customer, without punctuation */
        "Deletion-Confirmation": string;
      };
      responses: {
        204: null;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        409: Problem;
        412: Problem;
        422: Problem;
        428: Problem;
        503: Problem;
      };
    };
  };
  "/customers/{id}/active": {
    put: {
      path: {
        id: string;
      };
      responses: {
        204: null;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        503: Problem;
      };
    };
    delete: {
      path: {
        id: string;
      };
      responses: {
        204: null;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        503: Problem;
      };
    };
  };
  "/products": {
    get: {
      query: {
        search?: string;
        category?: "KITCHEN" | "OFFICE" | "CLEANING" | "APPLIANCES";
        active?: boolean;
        sortColumn?: "SKU" | "NAME" | "PRICE";
        direction?: "ASC" | "DESC";
        page?: number;
      };
      responses: {
        200: PageModelProductSummaryModel;
        400: Problem;
        401: Problem;
        403: Problem;
        503: Problem;
      };
    };
    post: {
      body: ProductInput;
      responses: {
        201: ProductModel;
        400: Problem;
        401: Problem;
        403: Problem;
        409: Problem;
        503: Problem;
      };
    };
  };
  "/products/{id}": {
    get: {
      path: {
        id: string;
      };
      header: {
        /** The ETag of a read already made; the same version answers 304, without the body */
        "If-None-Match"?: string;
      };
      responses: {
        200: ProductModel;
        304: null;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        503: Problem;
      };
    };
    put: {
      path: {
        id: string;
      };
      header: {
        "If-Match": string;
      };
      body: ProductInput;
      responses: {
        200: ProductModel;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        409: Problem;
        412: Problem;
        428: Problem;
        503: Problem;
      };
    };
    delete: {
      path: {
        id: string;
      };
      header: {
        "If-Match": string;
        /** What the person typed to confirm the deletion: the SKU of the product, or the CPF or CNPJ of the customer, without punctuation */
        "Deletion-Confirmation": string;
      };
      responses: {
        204: null;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        409: Problem;
        412: Problem;
        422: Problem;
        428: Problem;
        503: Problem;
      };
    };
  };
  "/products/{id}/active": {
    put: {
      path: {
        id: string;
      };
      responses: {
        204: null;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        503: Problem;
      };
    };
    delete: {
      path: {
        id: string;
      };
      responses: {
        204: null;
        400: Problem;
        401: Problem;
        403: Problem;
        404: Problem;
        503: Problem;
      };
    };
  };
}

/** The limits of each field a client sends, as the API checks them. */
export const masterdataInputRules = {
  AddressInput: {
    city: { required: true, minLength: 1, maxLength: 80 },
    complement: { required: false, maxLength: 60 },
    district: { required: true, minLength: 1, maxLength: 80 },
    number: { required: true, minLength: 1, maxLength: 20 },
    postalCode: { required: true, pattern: "^([0-9]{8})$" },
    state: { required: true },
    street: { required: true, minLength: 1, maxLength: 120 },
  },
  CustomerInput: {
    address: { required: true },
    document: {
      required: true,
      minLength: 1,
      pattern: "^([0-9]{11}|[0-9A-Z]{12}[0-9]{2})$",
    },
    email: { required: true, minLength: 1, maxLength: 254 },
    kind: { required: true },
    name: { required: true, minLength: 1, maxLength: 150 },
    phone: { required: true, pattern: "^([0-9]{10,11})$" },
  },
  ProductInput: {
    category: { required: true },
    description: { required: true, maxLength: 2000 },
    minimumStock: { required: true, minimum: 0 },
    name: { required: true, minLength: 1, maxLength: 120 },
    priceCents: { required: true, minimum: 0 },
    sku: {
      required: true,
      maxLength: 32,
      pattern: "^([A-Z0-9]+(-[A-Z0-9]+)*)$",
    },
  },
} as const;
