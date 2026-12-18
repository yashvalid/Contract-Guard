import { describe, it, expect } from "vitest";
import {
  extractContractsFromOpenApi,
  parseSpecText,
  type OpenApiDocument,
} from "../src/extract/openapi.js";
import { diffContracts } from "../src/diff/engine.js";

describe("OpenAPI Contract Extractor", () => {
  const sampleOpenApiV1 = {
    openapi: "3.0.3",
    info: { title: "User Service", version: "1.0.0" },
    components: {
      schemas: {
        Address: {
          type: "object",
          required: ["city", "zip"],
          properties: {
            city: { type: "string" },
            zip: { type: "string" },
          },
        },
        User: {
          type: "object",
          required: ["id", "email"],
          properties: {
            id: { type: "string" },
            email: { type: "string" },
            age: { type: "integer", nullable: true },
            address: { $ref: "#/components/schemas/Address" },
            tags: { type: "array", items: { type: "string" } },
          },
        },
      },
    },
    paths: {
      "/users/{id}": {
        get: {
          responses: {
            "200": {
              description: "OK",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/User" },
                },
              },
            },
          },
        },
      },
      "/users": {
        post: {
          requestBody: {
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["email"],
                  properties: {
                    email: { type: "string" },
                    name: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            "201": {
              description: "Created",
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
  };

  it("extracts http_response and http_request contracts with resolved $refs", () => {
    const contracts = extractContractsFromOpenApi(sampleOpenApiV1);
    expect(contracts).toHaveLength(3);

    const getRes = contracts.find(
      (c) => c.endpoint === "GET /users/{id}" && c.interactionType === "http_response"
    )!;
    expect(getRes.service).toBe("user-service");
    expect(getRes.version).toBe("1.0.0");

    const ageField = getRes.fields.find((f) => f.name === "age");
    expect(ageField).toEqual({
      name: "age",
      type: "number",
      required: false,
      nullable: true,
    });

    const addrField = getRes.fields.find((f) => f.name === "address")!;
    expect(addrField.children!.map((c) => c.name)).toEqual(["city", "zip"]);

    const postReq = contracts.find(
      (c) => c.endpoint === "POST /users" && c.interactionType === "http_request"
    )!;
    expect(postReq.fields.find((f) => f.name === "email")!.required).toBe(true);
  });

  it("feeds directly into diffContracts to catch breaking changes", () => {
    const [v1] = extractContractsFromOpenApi(sampleOpenApiV1, {
      service: "user-service",
    });
    const v2Spec = structuredClone(sampleOpenApiV1);
    v2Spec.info.version = "2.0.0";
    delete (v2Spec.components.schemas.Address.properties as Record<string, unknown>).zip;

    const [v2] = extractContractsFromOpenApi(v2Spec, { service: "user-service" });

    const diff = diffContracts(v1, v2, [
      {
        consumerService: "shipping-service",
        producerService: "user-service",
        endpoint: "GET /users/{id}",
        interactionType: "http_response",
        fieldsUsed: ["address.zip"],
      },
    ]);

    expect(diff.verdict).toBe("fail");
    expect(diff.changes[0].path).toBe("address.zip");
    expect(diff.changes[0].affectedConsumers).toContain("shipping-service");
  });

  it("parses YAML OpenAPI 3.x specs cleanly", () => {
    const yamlSpec = `
openapi: 3.0.3
info:
  title: Billing API
  version: 1.2.0
paths:
  /invoices/{id}:
    get:
      responses:
        "200":
          description: OK
          content:
            application/json:
              schema:
                type: object
                required:
                  - id
                  - amount
                properties:
                  id:
                    type: string
                  amount:
                    type: integer
                  paid:
                    type: boolean
`;
    const doc = parseSpecText(yamlSpec) as OpenApiDocument;
    const contracts = extractContractsFromOpenApi(doc);
    expect(contracts).toHaveLength(1);
    expect(contracts[0].service).toBe("billing-api");
    expect(contracts[0].endpoint).toBe("GET /invoices/{id}");
    expect(contracts[0].fields.find((f) => f.name === "amount")).toEqual({
      name: "amount",
      type: "number",
      required: true,
    });
  });
});
