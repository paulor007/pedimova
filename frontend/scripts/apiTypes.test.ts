import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

import {
  API_SERVICES,
  generateApiTypes,
  type JsonSchema,
  type OpenApiDescription,
} from "./apiTypes.ts";

/** A description with only the schemas and routes a case needs. */
function description(
  schemas: Record<string, JsonSchema>,
  paths: OpenApiDescription["paths"] = {},
): OpenApiDescription {
  return {
    info: { title: "Test service", version: "1" },
    paths,
    components: { schemas },
  };
}

describe("the types of the API", () => {
  // The contract is the description of the Java code (a test of the service
  // checks it); this checks that the file the screens use is its translation.
  it.each(API_SERVICES)(
    "match the contract of the $name service",
    async (service) => {
      const contract = JSON.parse(await readFile(service.contract, "utf8"));
      const committed = (await readFile(service.output, "utf8")).replaceAll(
        "\r\n",
        "\n",
      );

      expect(
        committed,
        `src/services/${service.name}Api.ts is out of date: run npm run api:types`,
      ).toBe(await generateApiTypes(contract, service));
    },
  );

  it("make optional only what the schema does not require", async () => {
    const types = await generateApiTypes(
      description({
        Item: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            note: { type: ["string", "null"] },
            count: { type: "integer" },
          },
          required: ["id", "note"],
        },
      }),
    );

    expect(types).toContain("id: string;");
    expect(types).toContain("note: string | null;");
    expect(types).toContain("count?: number;");
  });

  it("write once the null of an enumeration that may be empty", async () => {
    const types = await generateApiTypes(
      description({
        Direction: { type: ["string", "null"], enum: ["IN", "OUT", null] },
      }),
    );

    expect(types).toContain('export type Direction = "IN" | "OUT" | null;');
  });

  it("write an object of any fields", async () => {
    const types = await generateApiTypes(
      description({
        Event: {
          type: "object",
          properties: { content: { type: "object", additionalProperties: {} } },
          required: ["content"],
        },
      }),
    );

    expect(types).toContain("content: Record<string, unknown>;");
  });

  it("write an object that may be null", async () => {
    const types = await generateApiTypes(
      description({
        Refund: { type: "object", properties: {}, required: [] },
        Payment: {
          type: "object",
          properties: {
            refund: {
              anyOf: [
                { $ref: "#/components/schemas/Refund" },
                { type: "null" },
              ],
            },
          },
          required: ["refund"],
        },
      }),
    );

    expect(types).toContain("refund: Refund | null;");
  });

  it("write enumerations, lists and references", async () => {
    const types = await generateApiTypes(
      description({
        Kind: { type: "string", enum: ["A", "B"] },
        Page: {
          type: "object",
          properties: {
            items: {
              type: "array",
              items: { $ref: "#/components/schemas/Kind" },
            },
            kinds: {
              type: "array",
              items: { type: "string", enum: ["A", "B"] },
            },
          },
          required: ["items", "kinds"],
        },
      }),
    );

    expect(types).toContain('export type Kind = "A" | "B";');
    expect(types).toContain("items: Kind[];");
    expect(types).toContain('kinds: ("A" | "B")[];');
  });

  it("describe each route with its parameters, body and answers", async () => {
    const types = await generateApiTypes(
      description(
        { Item: { type: "object", properties: {}, required: [] } },
        {
          "/items/{id}": {
            put: {
              parameters: [
                {
                  in: "path",
                  name: "id",
                  required: true,
                  schema: { type: "string" },
                },
                {
                  in: "header",
                  name: "If-Match",
                  required: true,
                  schema: { type: "string" },
                },
              ],
              requestBody: {
                content: {
                  "application/json": {
                    schema: { $ref: "#/components/schemas/Item" },
                  },
                },
              },
              responses: {
                "200": {
                  content: {
                    "application/json": {
                      schema: { $ref: "#/components/schemas/Item" },
                    },
                  },
                },
                "204": {},
              },
            },
          },
        },
      ),
    );

    expect(types).toMatch(
      /"\/items\/\{id\}": \{\s+put: \{\s+path: \{\s+id: string;/,
    );
    expect(types).toContain('"If-Match": string;');
    expect(types).toContain("body: Item;");
    expect(types).toMatch(/200: Item;\s+204: null;/);
  });

  it("keep the limits of the fields a client sends", async () => {
    const types = await generateApiTypes(
      description({
        ItemInput: {
          type: "object",
          properties: {
            code: {
              type: "string",
              minLength: 1,
              maxLength: 8,
              pattern: "^([A-Z]+)$",
            },
            note: { type: "string", minLength: 0, maxLength: 60 },
            count: { type: "integer", minimum: 0 },
          },
          required: ["code", "count"],
        },
        ItemModel: {
          type: "object",
          properties: { code: { type: "string", maxLength: 8 } },
        },
      }),
    );

    expect(types).toContain(
      'code: { required: true, minLength: 1, maxLength: 8, pattern: "^([A-Z]+)$" }',
    );
    expect(types).toContain("note: { required: false, maxLength: 60 }");
    expect(types).toContain("count: { required: true, minimum: 0 }");
    expect(types).not.toMatch(/ItemModel: \{\s+code: \{ required/);
  });

  // A construct the generator does not read stops it, instead of turning
  // into a type that accepts anything.
  it.each([
    [{ type: "string", format: "binary", $ref: "#/definitions/Other" }],
    [{ type: "tuple" }],
    [{ type: "array" }],
  ])("refuse %j", async (schema) => {
    await expect(
      generateApiTypes(description({ Odd: schema as JsonSchema })),
    ).rejects.toThrow();
  });
});
