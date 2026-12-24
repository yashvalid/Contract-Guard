import { describe, it, expect } from "vitest";
import { diffContracts } from "../src/diff/engine.js";
import type { ConsumerUsage, ContractSchema } from "../src/types.js";

describe("Diff Engine", () => {
  const baseSchema: ContractSchema = {
    service: "user-service",
    endpoint: "GET /users/:id",
    interactionType: "http_response",
    version: "1.0.0",
    fields: [
      { name: "id", type: "string", required: true },
      { name: "email", type: "string", required: true },
      { name: "age", type: "number", required: false, nullable: true },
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
  };

  it("fails when a removed field is read by a consumer", () => {
    const newSchema: ContractSchema = {
      ...baseSchema,
      version: "1.1.0",
      fields: [
        { name: "id", type: "string", required: true },
        { name: "age", type: "number", required: false, nullable: true },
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
    };

    const consumers: ConsumerUsage[] = [
      {
        consumerService: "order-service",
        producerService: "user-service",
        endpoint: "GET /users/:id",
        interactionType: "http_response",
        fieldsUsed: ["id", "email"],
      },
    ];

    const result = diffContracts(baseSchema, newSchema, consumers);

    expect(result.verdict).toBe("fail");
    expect(result.changes).toHaveLength(1);
    expect(result.changes[0].kind).toBe("field_removed");
    expect(result.changes[0].severity).toBe("breaking");
    expect(result.changes[0].affectedConsumers).toContain("order-service");
  });

  it("passes when a removed field is NOT read by any consumer", () => {
    const newSchema: ContractSchema = {
      ...baseSchema,
      version: "1.1.0",
      fields: [
        { name: "id", type: "string", required: true },
        { name: "email", type: "string", required: true },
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
    };

    const consumers: ConsumerUsage[] = [
      {
        consumerService: "order-service",
        producerService: "user-service",
        endpoint: "GET /users/:id",
        interactionType: "http_response",
        fieldsUsed: ["id", "email"],
      },
    ];

    const result = diffContracts(baseSchema, newSchema, consumers);

    expect(result.verdict).toBe("pass");
    expect(result.changes).toHaveLength(1);
    expect(result.changes[0].kind).toBe("field_removed");
    expect(result.changes[0].severity).toBe("non_breaking");
  });

  it("fails when a new required field is added to an http_request", () => {
    const reqSchemaV1: ContractSchema = {
      service: "payment-service",
      endpoint: "POST /payments",
      interactionType: "http_request",
      version: "1.0.0",
      fields: [{ name: "transactionId", type: "string", required: true }],
    };

    const reqSchemaV2: ContractSchema = {
      service: "payment-service",
      endpoint: "POST /payments",
      interactionType: "http_request",
      version: "2.0.0",
      fields: [
        { name: "transactionId", type: "string", required: true },
        { name: "currency", type: "string", required: true },
      ],
    };

    const result = diffContracts(reqSchemaV1, reqSchemaV2, []);

    expect(result.verdict).toBe("fail");
    expect(result.changes[0].kind).toBe("required_added");
    expect(result.changes[0].severity).toBe("breaking");
  });

  it("passes when a new required field is added to an emitted event (additive)", () => {
    const eventSchemaV1: ContractSchema = {
      service: "payment-service",
      endpoint: "event:payment.processed",
      interactionType: "event",
      version: "1.0.0",
      fields: [{ name: "transactionId", type: "string", required: true }],
    };

    const eventSchemaV2: ContractSchema = {
      service: "payment-service",
      endpoint: "event:payment.processed",
      interactionType: "event",
      version: "2.0.0",
      fields: [
        { name: "transactionId", type: "string", required: true },
        { name: "currency", type: "string", required: true },
      ],
    };

    const result = diffContracts(eventSchemaV1, eventSchemaV2, []);
    expect(result.verdict).toBe("pass");
    expect(result.changes[0].severity).toBe("additive");
  });

  it("passes when a new optional field is added", () => {
    const newSchema: ContractSchema = {
      ...baseSchema,
      version: "1.1.0",
      fields: [
        ...baseSchema.fields,
        { name: "phoneNumber", type: "string", required: false },
      ],
    };

    const result = diffContracts(baseSchema, newSchema, []);

    expect(result.verdict).toBe("pass");
    expect(result.changes[0].severity).toBe("additive");
  });

  it("passes when a new required field is added to a response (additive)", () => {
    const newSchema: ContractSchema = {
      ...baseSchema,
      version: "1.1.0",
      fields: [
        ...baseSchema.fields,
        { name: "avatarUrl", type: "string", required: true },
      ],
    };

    const result = diffContracts(baseSchema, newSchema, []);

    expect(result.verdict).toBe("pass");
    expect(result.changes[0].severity).toBe("additive");
  });

  it("fails when a nested object field is removed and consumer reads nested path", () => {
    const newSchema: ContractSchema = {
      ...baseSchema,
      version: "1.1.0",
      fields: [
        { name: "id", type: "string", required: true },
        { name: "email", type: "string", required: true },
        { name: "age", type: "number", required: false, nullable: true },
        {
          name: "address",
          type: "object",
          required: true,
          children: [{ name: "city", type: "string", required: true }],
        },
      ],
    };

    const consumers: ConsumerUsage[] = [
      {
        consumerService: "shipping-service",
        producerService: "user-service",
        endpoint: "GET /users/:id",
        interactionType: "http_response",
        fieldsUsed: ["address.zip"],
      },
    ];

    const result = diffContracts(baseSchema, newSchema, consumers);

    expect(result.verdict).toBe("fail");
    expect(result.changes[0].path).toBe("address.zip");
    expect(result.changes[0].severity).toBe("breaking");
    expect(result.changes[0].affectedConsumers).toContain("shipping-service");
  });

  it("passes when field type changes on a field with no active consumers", () => {
    const newSchema: ContractSchema = {
      ...baseSchema,
      version: "1.1.0",
      fields: [
        { name: "id", type: "string", required: true },
        { name: "email", type: "string", required: true },
        { name: "age", type: "string", required: false },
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
    };

    const consumers: ConsumerUsage[] = [
      {
        consumerService: "notification-service",
        producerService: "user-service",
        endpoint: "GET /users/:id",
        interactionType: "http_response",
        fieldsUsed: ["email"],
      },
    ];

    const result = diffContracts(baseSchema, newSchema, consumers);

    expect(result.verdict).toBe("pass");
    expect(result.changes[0].kind).toBe("type_changed");
    expect(result.changes[0].severity).toBe("non_breaking");
  });

  it("fails when a response field read by a consumer becomes optional or nullable", () => {
    const newSchema: ContractSchema = {
      ...baseSchema,
      version: "1.1.0",
      fields: [
        { name: "id", type: "string", required: false },
        { name: "email", type: "string", required: true, nullable: true },
        { name: "age", type: "number", required: false, nullable: true },
        baseSchema.fields[3],
      ],
    };

    const consumers: ConsumerUsage[] = [
      {
        consumerService: "order-service",
        producerService: "user-service",
        endpoint: "GET /users/:id",
        interactionType: "http_response",
        fieldsUsed: ["id", "email"],
      },
    ];

    const result = diffContracts(baseSchema, newSchema, consumers);
    expect(result.verdict).toBe("fail");
    expect(result.changes.map((c) => c.kind)).toEqual([
      "required_removed",
      "nullable_added",
    ]);
    expect(result.changes.every((c) => c.severity === "breaking")).toBe(true);
  });

  it("matches numeric array index paths from SDK against schema items", () => {
    const ordersV1: ContractSchema = {
      service: "order-service",
      endpoint: "GET /orders",
      interactionType: "http_response",
      version: "1.0.0",
      fields: [
        {
          name: "orders",
          type: "array",
          required: true,
          items: {
            name: "items",
            type: "object",
            required: true,
            children: [
              { name: "id", type: "string", required: true },
              { name: "price", type: "number", required: true },
            ],
          },
        },
      ],
    };

    const ordersV2: ContractSchema = {
      ...ordersV1,
      version: "2.0.0",
      fields: [
        {
          name: "orders",
          type: "array",
          required: true,
          items: {
            name: "items",
            type: "object",
            required: true,
            children: [{ name: "id", type: "string", required: true }],
          },
        },
      ],
    };

    const consumers: ConsumerUsage[] = [
      {
        consumerService: "billing-service",
        producerService: "order-service",
        endpoint: "GET /orders",
        interactionType: "http_response",
        fieldsUsed: ["orders.0.price"],
      },
    ];

    const result = diffContracts(ordersV1, ordersV2, consumers);
    expect(result.verdict).toBe("fail");
    expect(result.changes[0].affectedConsumers).toContain("billing-service");
  });

  it("does not false-positive when consumer recorded parent traversal alongside a sibling leaf", () => {
    const newSchema: ContractSchema = {
      ...baseSchema,
      version: "1.1.0",
      fields: [
        { name: "id", type: "string", required: true },
        { name: "email", type: "string", required: true },
        { name: "age", type: "number", required: false, nullable: true },
        {
          name: "address",
          type: "object",
          required: true,
          children: [{ name: "city", type: "string", required: true }],
        },
      ],
    };

    const consumers: ConsumerUsage[] = [
      {
        consumerService: "profile-service",
        producerService: "user-service",
        endpoint: "GET /users/:id",
        interactionType: "http_response",
        fieldsUsed: ["address", "address.city"],
      },
    ];

    const result = diffContracts(baseSchema, newSchema, consumers);
    expect(result.verdict).toBe("pass");
    expect(result.changes[0].severity).toBe("non_breaking");
  });

  it("matches consumer usage across OpenAPI brace, Express colon, and methodless endpoint formats", () => {
    const openApiV1: ContractSchema = {
      ...baseSchema,
      endpoint: "GET /users/{id}",
    };
    const openApiV2: ContractSchema = {
      ...openApiV1,
      version: "2.0.0",
      fields: baseSchema.fields.filter((f) => f.name !== "email"),
    };

    const consumers: ConsumerUsage[] = [
      {
        consumerService: "express-consumer",
        producerService: "user-service",
        endpoint: "GET /users/:id",
        interactionType: "http_response",
        fieldsUsed: ["email"],
      },
      {
        consumerService: "methodless-consumer",
        producerService: "user-service",
        endpoint: "/users/:userId",
        interactionType: "http_response",
        fieldsUsed: ["email"],
      },
      {
        consumerService: "wrong-method-consumer",
        producerService: "user-service",
        endpoint: "POST /users/:id",
        interactionType: "http_response",
        fieldsUsed: ["email"],
      },
    ];

    const result = diffContracts(openApiV1, openApiV2, consumers);
    expect(result.verdict).toBe("fail");
    expect(result.changes[0].affectedConsumers.sort()).toEqual([
      "express-consumer",
      "methodless-consumer",
    ]);
  });

  it("detects direction-aware enum and format breaking changes", () => {
    const reqV1: ContractSchema = {
      service: "order-service",
      endpoint: "POST /orders",
      interactionType: "http_request",
      version: "1.0.0",
      fields: [
        { name: "status", type: "string", required: true, enum: ["pending", "paid"] },
      ],
    };
    const reqV2: ContractSchema = {
      ...reqV1,
      version: "2.0.0",
      fields: [{ name: "status", type: "string", required: true, enum: ["paid"] }],
    };

    const reqDiff = diffContracts(reqV1, reqV2, []);
    expect(reqDiff.verdict).toBe("fail");
    expect(reqDiff.changes[0].kind).toBe("enum_value_removed");
    expect(reqDiff.changes[0].severity).toBe("breaking");

    const resV1: ContractSchema = {
      service: "order-service",
      endpoint: "GET /orders/:id",
      interactionType: "http_response",
      version: "1.0.0",
      fields: [
        { name: "status", type: "string", required: true, enum: ["pending", "paid"] },
        { name: "createdAt", type: "string", required: true, format: "date-time" },
      ],
    };
    const resV2: ContractSchema = {
      ...resV1,
      version: "2.0.0",
      fields: [
        { name: "status", type: "string", required: true, enum: ["pending", "paid", "refunded"] },
        { name: "createdAt", type: "string", required: true, format: "date" },
      ],
    };

    const consumers: ConsumerUsage[] = [
      {
        consumerService: "billing-service",
        producerService: "order-service",
        endpoint: "GET /orders/:id",
        interactionType: "http_response",
        fieldsUsed: ["status", "createdAt"],
      },
    ];

    const resDiff = diffContracts(resV1, resV2, consumers);
    expect(resDiff.verdict).toBe("fail");
    expect(resDiff.changes.map((c) => c.kind).sort()).toEqual([
      "enum_value_added",
      "format_changed",
    ]);
    expect(resDiff.changes.every((c) => c.severity === "breaking")).toBe(true);
  });

  it("detects unionTypes changes and top-level rootType changes (object vs array)", () => {
    const v1: ContractSchema = {
      service: "catalog-service",
      endpoint: "GET /items",
      interactionType: "http_response",
      rootType: "object",
      version: "1.0.0",
      fields: [{ name: "code", type: "string", required: true }],
    };
    const v2: ContractSchema = {
      ...v1,
      rootType: "array",
      version: "2.0.0",
      fields: [
        { name: "code", type: "string", unionTypes: ["string", "number"], required: true },
      ],
    };

    const consumers: ConsumerUsage[] = [
      {
        consumerService: "storefront",
        producerService: "catalog-service",
        endpoint: "GET /items",
        interactionType: "http_response",
        fieldsUsed: ["code"],
      },
    ];

    const diff = diffContracts(v1, v2, consumers);
    expect(diff.verdict).toBe("fail");
    expect(diff.changes.map((c) => c.kind).sort()).toEqual([
      "root_type_changed",
      "union_type_added",
    ]);
    expect(diff.changes.every((c) => c.severity === "breaking")).toBe(true);
  });
});
