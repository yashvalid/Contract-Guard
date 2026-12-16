import { describe, it, expect } from "vitest";
import { diffContracts } from "../src/diff/engine.js";

describe("Diff Engine", () => {
  const baseSchema = {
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
    const newSchema = {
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

    const consumers = [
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
    const newSchema = {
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

    const consumers = [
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

  it("fails when a new required field is added to a request or event", () => {
    const eventSchemaV1 = {
      service: "payment-service",
      endpoint: "event:payment.processed",
      interactionType: "event",
      version: "1.0.0",
      fields: [{ name: "transactionId", type: "string", required: true }],
    };

    const eventSchemaV2 = {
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

    expect(result.verdict).toBe("fail");
    expect(result.changes[0].kind).toBe("required_added");
    expect(result.changes[0].severity).toBe("breaking");
  });

  it("passes when a new optional field is added", () => {
    const newSchema = {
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
    const newSchema = {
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
    const newSchema = {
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
          children: [{ name: "city", type: "string", required: true }], // zip removed!
        },
      ],
    };

    const consumers = [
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
    const newSchema = {
      ...baseSchema,
      version: "1.1.0",
      fields: [
        { name: "id", type: "string", required: true },
        { name: "email", type: "string", required: true },
        { name: "age", type: "string", required: false }, // number -> string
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

    const consumers = [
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
});
