import { diffContracts } from "../src/diff/engine.js";
import type { ConsumerUsage, ContractSchema } from "../src/types.js";

async function runDemo(): Promise<void> {
  console.log("==================================================");
  console.log("🛡️  CONTRACTGUARD - USAGE-AWARE DEMONSTRATION");
  console.log("==================================================\n");

  const schemaV100: ContractSchema = {
    service: "user-service",
    endpoint: "GET /users/:id",
    interactionType: "http_response",
    version: "1.0.0",
    fields: [
      { name: "id", type: "string", required: true },
      { name: "email", type: "string", required: true },
      { name: "name", type: "string", required: true },
      {
        name: "address",
        type: "object",
        required: true,
        children: [
          { name: "street", type: "string", required: true },
          { name: "city", type: "string", required: true },
          { name: "zip", type: "string", required: true },
        ],
      },
    ],
  };

  const activeConsumers: ConsumerUsage[] = [
    {
      consumerService: "order-service",
      producerService: "user-service",
      endpoint: "GET /users/:id",
      interactionType: "http_response",
      fieldsUsed: ["id", "email"],
    },
    {
      consumerService: "shipping-service",
      producerService: "user-service",
      endpoint: "GET /users/:id",
      interactionType: "http_response",
      fieldsUsed: ["id", "address.zip"],
    },
  ];

  console.log("📌 Registered Services:");
  console.log("   • Producer: user-service (endpoint: GET /users/:id)");
  console.log("   • Consumer #1: order-service (reads: id, email)");
  console.log("   • Consumer #2: shipping-service (reads: id, address.zip)\n");

  console.log("--------------------------------------------------");
  console.log("TEST 1: Evaluating Proposed PR #42 (v1.0.0 ➔ v1.1.0)");
  console.log("Proposed change: Add 'address.country' field to response.");

  const schemaV110: ContractSchema = {
    ...schemaV100,
    version: "1.1.0",
    fields: [
      { name: "id", type: "string", required: true },
      { name: "email", type: "string", required: true },
      { name: "name", type: "string", required: true },
      {
        name: "address",
        type: "object",
        required: true,
        children: [
          { name: "street", type: "string", required: true },
          { name: "city", type: "string", required: true },
          { name: "zip", type: "string", required: true },
          { name: "country", type: "string", required: false },
        ],
      },
    ],
  };

  const result1 = diffContracts(schemaV100, schemaV110, activeConsumers);
  console.log(`Verdict: ${result1.verdict === "pass" ? "✅ PASS" : "🛑 FAIL"}`);
  console.log("Changes:");
  result1.changes.forEach((c) => {
    console.log(`  [${c.severity.toUpperCase()}] Path: ${c.path} - ${c.detail}`);
  });

  console.log("\n--------------------------------------------------");
  console.log("TEST 2: Evaluating Proposed PR #88 (v1.1.0 ➔ v2.0.0-draft)");
  console.log("Proposed change: Remove 'address.zip' field from response.");

  const schemaV200: ContractSchema = {
    ...schemaV110,
    version: "2.0.0-draft",
    fields: [
      { name: "id", type: "string", required: true },
      { name: "email", type: "string", required: true },
      { name: "name", type: "string", required: true },
      {
        name: "address",
        type: "object",
        required: true,
        children: [
          { name: "street", type: "string", required: true },
          { name: "city", type: "string", required: true },
          { name: "country", type: "string", required: false },
        ],
      },
    ],
  };

  const result2 = diffContracts(schemaV110, schemaV200, activeConsumers);
  console.log(
    `Verdict: ${result2.verdict === "pass" ? "✅ PASS" : "🛑 FAIL (PR Blocked!)"}`
  );
  console.log("Changes:");
  result2.changes.forEach((c) => {
    console.log(`  [${c.severity.toUpperCase()}] Path: ${c.path}`);
    console.log(`     Detail: ${c.detail}`);
    if (c.affectedConsumers.length > 0) {
      console.log(
        `     🚨 Affected Consumer Services: ${c.affectedConsumers.join(", ")}`
      );
    }
  });

  console.log("\n==================================================");
  console.log("✅ Demonstration finished cleanly.");
}

void runDemo();
