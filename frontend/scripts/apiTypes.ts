import { format, resolveConfig } from "prettier";

/*
 * Turns the OpenAPI description of a service into TypeScript: one type per
 * schema, the routes with their parameters, bodies and answers, and the
 * limits of each field the client sends. It reads only what the services of
 * Pedimova describe (objects, lists, enumerations, references and null), and
 * stops on anything else, so that a new construct is never turned into a
 * wrong type in silence.
 */

/** The parts of JSON Schema that the description uses. */
export interface JsonSchema {
  readonly type?: string | readonly string[];
  readonly enum?: readonly (string | number | null)[];
  readonly $ref?: string;
  readonly anyOf?: readonly JsonSchema[];
  readonly items?: JsonSchema;
  readonly properties?: Readonly<Record<string, JsonSchema>>;
  /** An object of any fields, as in the content of an event */
  readonly additionalProperties?: unknown;
  readonly required?: readonly string[];
  readonly description?: string;
  readonly format?: string;
  readonly pattern?: string;
  readonly maxLength?: number;
  readonly minLength?: number;
  readonly maxItems?: number;
  readonly minItems?: number;
  readonly minimum?: number;
  readonly maximum?: number;
  readonly default?: unknown;
}

interface Parameter {
  readonly in: string;
  readonly name: string;
  readonly required?: boolean;
  readonly description?: string;
  readonly schema: JsonSchema;
}

interface Content {
  readonly [mediaType: string]: { readonly schema?: JsonSchema };
}

interface Operation {
  readonly parameters?: readonly Parameter[];
  readonly requestBody?: { readonly content: Content };
  readonly responses: Readonly<Record<string, { readonly content?: Content }>>;
}

export interface OpenApiDescription {
  readonly info: { readonly title: string; readonly version: string };
  readonly paths: Readonly<Record<string, Readonly<Record<string, Operation>>>>;
  readonly components: {
    readonly schemas: Readonly<Record<string, JsonSchema>>;
  };
}

/** A service whose API the screens call. */
export interface ApiService {
  /** Its name, which the generated names start with, as in MasterdataPaths */
  readonly name:
    "masterdata" | "inventory" | "order" | "payment" | "notification" | "ops";
  /** The contract in the repository and the file generated from it. */
  readonly contract: URL;
  readonly output: URL;
}

export const API_SERVICES = [
  apiService("masterdata"),
  apiService("inventory"),
  apiService("order"),
  apiService("payment"),
  apiService("notification"),
  apiService("ops"),
] as const;

function apiService(name: ApiService["name"]): ApiService {
  return {
    name,
    contract: new URL(`../../${contractPath(name)}`, import.meta.url),
    output: new URL(`../src/services/${name}Api.ts`, import.meta.url),
  };
}

function contractPath(name: ApiService["name"]) {
  return `contracts/${name}-service.openapi.json`;
}

const METHODS = ["get", "post", "put", "delete"] as const;
const PARAMETER_PLACES = { path: "path", query: "query", header: "header" };
const REFERENCE = "#/components/schemas/";

/** The TypeScript of the whole description, formatted as the project is. */
export async function generateApiTypes(
  description: OpenApiDescription,
  { name, output }: ApiService = API_SERVICES[0],
): Promise<string> {
  const source = [
    header(description, name),
    ...Object.entries(description.components.schemas).map(([name, schema]) =>
      schemaType(name, schema),
    ),
    pathsType(description, name),
    inputRules(description, name),
  ].join("\n\n");
  const options = await resolveConfig(output);

  return format(source, { ...options, parser: "typescript" });
}

function header(description: OpenApiDescription, name: ApiService["name"]) {
  return [
    "/*",
    ` * ${description.info.title}, version ${description.info.version}.`,
    " *",
    ` * Generated from ${contractPath(name)} by`,
    " * `npm run api:types`. Do not edit: change the API, update the contract",
    " * and generate this file again.",
    " */",
  ].join("\n");
}

function schemaType(name: string, schema: JsonSchema) {
  if (typeOf(schema) === "object" && schema.properties) {
    return `${comment(schema.description)}export interface ${name} ${objectType(schema)}`;
  }
  return `${comment(schema.description)}export type ${name} = ${typeExpression(schema)};`;
}

function objectType(schema: JsonSchema): string {
  const required = new Set(schema.required ?? []);
  const fields = Object.entries(schema.properties ?? {}).map(
    ([field, value]) =>
      `${comment(value.description)}${propertyName(field)}${required.has(field) ? "" : "?"}: ${typeExpression(value)};`,
  );
  return `{\n${fields.join("\n")}\n}`;
}

function typeExpression(schema: JsonSchema): string {
  if (schema.$ref) {
    if (!schema.$ref.startsWith(REFERENCE)) {
      throw new Error(`A reference outside the schemas: ${schema.$ref}`);
    }
    return schema.$ref.slice(REFERENCE.length);
  }
  if (schema.anyOf) {
    return schema.anyOf.map(typeExpression).join(" | ");
  }
  const types = Array.isArray(schema.type) ? schema.type : [typeOf(schema)];
  return types.map((type) => singleType({ ...schema, type })).join(" | ");
}

function singleType(schema: JsonSchema): string {
  // An enumeration that may be null lists it too, and null is a type of its own.
  if (schema.enum && schema.type !== "null") {
    return schema.enum
      .filter((value) => value !== null)
      .map((value) => JSON.stringify(value))
      .join(" | ");
  }
  switch (schema.type) {
    case "string":
      return "string";
    case "integer":
    case "number":
      return "number";
    case "boolean":
      return "boolean";
    case "null":
      return "null";
    case "array":
      if (!schema.items) {
        throw new Error("A list without the type of its items");
      }
      return `${wrapUnion(typeExpression(schema.items))}[]`;
    case "object":
      return schema.properties === undefined && schema.additionalProperties
        ? "Record<string, unknown>"
        : objectType(schema);
    default:
      throw new Error(`A type the generator does not know: ${schema.type}`);
  }
}

function typeOf(schema: JsonSchema) {
  if (Array.isArray(schema.type)) {
    return schema.type.find((type) => type !== "null");
  }
  return schema.type as string | undefined;
}

function wrapUnion(type: string) {
  return type.includes("|") ? `(${type})` : type;
}

/**
 * The routes, as MasterdataPaths["/products"]["get"]: the parameters by
 * where they go, the body and the answers by status. An answer without a
 * body, such as 204 or 304, is null.
 */
function pathsType(description: OpenApiDescription, name: ApiService["name"]) {
  const service = name.charAt(0).toUpperCase() + name.slice(1);
  const paths = Object.entries(description.paths).map(([path, item]) => {
    const operations = METHODS.filter((method) => item[method]).map(
      (method) => `${method}: ${operationType(item[method])};`,
    );
    return `${JSON.stringify(path)}: {\n${operations.join("\n")}\n};`;
  });
  return [
    "/** The routes of the service, with what each one takes and answers. */",
    `export interface ${service}Paths {\n${paths.join("\n")}\n}`,
  ].join("\n");
}

function operationType(operation: Operation) {
  const parts: string[] = [];
  for (const [place, key] of Object.entries(PARAMETER_PLACES)) {
    const parameters = (operation.parameters ?? []).filter(
      (parameter) => parameter.in === place,
    );
    if (parameters.length > 0) {
      const fields = parameters.map(
        (parameter) =>
          `${comment(parameter.description)}${propertyName(parameter.name)}${parameter.required ? "" : "?"}: ${typeExpression(parameter.schema)};`,
      );
      parts.push(`${key}: {\n${fields.join("\n")}\n};`);
    }
  }
  if (operation.requestBody) {
    parts.push(`body: ${contentType(operation.requestBody.content)};`);
  }
  const responses = Object.entries(operation.responses).map(
    ([status, response]) => `${status}: ${contentType(response.content)};`,
  );
  parts.push(`responses: {\n${responses.join("\n")}\n};`);
  return `{\n${parts.join("\n")}\n}`;
}

function contentType(content: Content | undefined) {
  const schemas = Object.values(content ?? {}).flatMap((media) =>
    media.schema ? [typeExpression(media.schema)] : [],
  );
  return schemas.length === 0 ? "null" : [...new Set(schemas)].join(" | ");
}

/**
 * The limits of each field a client sends, as the API checks them: the
 * forms read them from here instead of writing them a second time.
 */
function inputRules(
  description: OpenApiDescription,
  service: ApiService["name"],
) {
  const inputs = Object.entries(description.components.schemas).filter(
    ([name]) => name.endsWith("Input"),
  );
  const entries = inputs.map(([name, schema]) => {
    const required = new Set(schema.required ?? []);
    const fields = Object.entries(schema.properties ?? {}).map(
      ([field, value]) => {
        const rule: Record<string, unknown> = { required: required.has(field) };
        if (value.minLength) rule.minLength = value.minLength;
        if (value.maxLength !== undefined) rule.maxLength = value.maxLength;
        if (value.minItems) rule.minItems = value.minItems;
        if (value.maxItems !== undefined) rule.maxItems = value.maxItems;
        if (value.minimum !== undefined) rule.minimum = value.minimum;
        if (value.maximum !== undefined) rule.maximum = value.maximum;
        if (value.pattern !== undefined) rule.pattern = value.pattern;
        return `${propertyName(field)}: ${JSON.stringify(rule)},`;
      },
    );
    return `${name}: {\n${fields.join("\n")}\n},`;
  });
  return [
    "/** The limits of each field a client sends, as the API checks them. */",
    `export const ${service}InputRules = {\n${entries.join("\n")}\n} as const;`,
  ].join("\n");
}

function propertyName(name: string) {
  return /^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name);
}

function comment(text: string | undefined) {
  return text ? `/** ${text.replaceAll("*/", "* /")} */\n` : "";
}
