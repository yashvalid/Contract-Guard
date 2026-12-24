import { describe, it, expect } from "vitest";
import { analyzeUnusedFields } from "../src/diff/unused.js";
import {
  fromJsonSchema,
  fromOpenApi,
  toTypeScript,
  toZod,
} from "../src/schema/converters.js";
import type { ConsumerUsage, ContractSchema } from "../src/types.js";

describe("Unused Field Detection", () => {
  it("flags leaf fields with zero active consumers as safe to remove", () => {
    const contracts: ContractSchema[] = [
      {
        service: "user-service",
        endpoint: "GET /users/:id",
        interactionType: "http_response",
        version: "1.0.0",
        fields: [
          { name: "id", type: "string", required: true },
          { name: "email", type: "string", required: true },
          { name: "legacyCode", type: "string", required: false },
          {
            name: "address",
            type: "object",
            required: true,
            children: [
              { name: "city", type: "string", required: true },
              { name: "zip", type: "string", required: true },
            ],
          },
        ],
      },
    ];

    const consumers: ConsumerUsage[] = [
      {
        consumerService: "order-service",
        producerService: "user-service",
        endpoint: "GET /users/:id",
        fieldsUsed: ["id", "address.zip"],
      },
    ];

    const report = analyzeUnusedFields(contracts, consumers);

    expect(report.summary.totalFields).toBe(5);
    expect(report.summary.usedFields).toBe(2);
    expect(report.summary.unusedFields).toBe(3);
    expect(report.summary.unusedPercent).toBe(60);

    const byPath = Object.fromEntries(report.endpoints[0].fields.map((f) => [f.path, f]));
    expect(byPath["id"].safeToRemove).toBe(false);
    expect(byPath["id"].activeConsumers).toEqual(["order-service"]);
    expect(byPath["legacyCode"].safeToRemove).toBe(true);
    expect(byPath["address.zip"].safeToRemove).toBe(false);
    expect(byPath["address.city"].safeToRemove).toBe(true);
  });
});

describe("Schema Converters", () => {
  it("converts JSON Schema with nested objects, arrays, and nullables", () => {
    const jsonSchema = {
      type: "object",
      required: ["id", "tags"],
      properties: {
        id: { type: "string" },
        score: { type: ["integer", "null"] },
        tags: { type: "array", items: { type: "string" } },
        meta: {
          type: "object",
          required: ["source"],
          properties: {
            source: { type: "string" },
          },
        },
      },
    };

    const fields = fromJsonSchema(jsonSchema);
    expect(fields).toEqual([
      { name: "id", type: "string", required: true },
      { name: "score", type: "number", required: false, nullable: true },
      {
        name: "tags",
        type: "array",
        required: true,
        items: { name: "items", type: "string", required: true },
      },
      {
        name: "meta",
        type: "object",
        required: false,
        children: [{ name: "source", type: "string", required: true }],
      },
    ]);
  });

  it("extracts contracts from OpenAPI 3.0 with $ref resolution", () => {
    const spec = {
      openapi: "3.0.3",
      info: { title: "User Service", version: "2.1.0" },
      paths: {
        "/users/{id}": {
          get: {
            responses: {
              "200": {
                content: {
                  "application/json": {
                    schema: { $ref: "#/components/schemas/User" },
                  },
                },
              },
            },
          },
        },
      },
      components: {
        schemas: {
          User: {
            type: "object",
            required: ["id"],
            properties: {
              id: { type: "string" },
              nickname: { type: "string", nullable: true },
            },
          },
        },
      },
    };

    const contracts = fromOpenApi(spec);
    expect(contracts).toHaveLength(1);
    expect(contracts[0]).toMatchObject({
      service: "user-service",
      endpoint: "GET /users/{id}",
      interactionType: "http_response",
      version: "2.1.0",
    });
    expect(contracts[0].fields).toEqual([
      { name: "id", type: "string", required: true },
      { name: "nickname", type: "string", required: false, nullable: true },
    ]);
  });

  it("exports TypeScript interfaces and Zod schemas", () => {
    const contract: ContractSchema = {
      service: "user-service",
      endpoint: "GET /users/:id",
      version: "1.0.0",
      fields: [
        { name: "id", type: "string", required: true },
        { name: "age", type: "number", required: false, nullable: true },
      ],
    };

    const ts = toTypeScript(contract);
    expect(ts).toContain("export interface UserServiceGetUsersId");
    expect(ts).toContain("id: string;");
    expect(ts).toContain("age?: number | null;");

    const zod = toZod(contract);
    expect(zod).toContain("export const UserServiceGetUsersIdSchema = z.object({");
    expect(zod).toContain("id: z.string(),");
    expect(zod).toContain("age: z.number().nullable().optional(),");
  });

  it("preserves enum and format from JSON Schema and emits union/z.enum in TS and Zod", () => {
    const fields = fromJsonSchema({
      type: "object",
      required: ["status", "createdAt"],
      properties: {
        status: { type: "string", enum: ["pending", "paid"] },
        createdAt: { type: "string", format: "date-time" },
      },
    });

    expect(fields).toEqual([
      { name: "status", type: "string", required: true, enum: ["pending", "paid"] },
      { name: "createdAt", type: "string", required: true, format: "date-time" },
    ]);

    const contract: ContractSchema = {
      service: "order-service",
      endpoint: "GET /orders/:id",
      version: "1.0.0",
      fields,
    };
    expect(toTypeScript(contract)).toContain('status: "pending" | "paid";');
    expect(toZod(contract)).toContain('status: z.enum(["pending", "paid"]),');
  });

  it("extracts oneOf/anyOf unionTypes and emits TS/Zod unions", () => {
    const fields = fromJsonSchema({
      type: "object",
      required: ["identifier"],
      properties: {
        identifier: {
          oneOf: [{ type: "string" }, { type: "number" }],
        },
      },
    });

    expect(fields).toEqual([
      {
        name: "identifier",
        type: "string",
        required: true,
        unionTypes: ["string", "number"],
      },
    ]);

    const contract: ContractSchema = {
      service: "auth-service",
      endpoint: "GET /accounts/:id",
      version: "1.0.0",
      fields,
    };
    expect(toTypeScript(contract)).toContain("identifier: string | number;");
    expect(toZod(contract)).toContain("identifier: z.union([z.string(), z.number()]),");
  });
});
