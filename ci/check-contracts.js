import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runCiCheck() {
  console.log("ContractGuard CI Schema Check running...\n");

  const registryUrl = process.env.REGISTRY_URL || "http://localhost:4000";
  const apiKey = process.env.API_KEY || "cg_secret_key_123";
  const contractsPath = process.env.CONTRACTS_FILE || path.join(__dirname, "../contracts.json");

  if (!fs.existsSync(contractsPath)) {
    console.error(`Contracts definition file not found at: ${contractsPath}`);
    process.exit(1);
  }

  const fileContent = fs.readFileSync(contractsPath, "utf-8");
  let contractsToTest = [];

  try {
    const parsed = JSON.parse(fileContent);
    contractsToTest = Array.isArray(parsed) ? parsed : [parsed];
  } catch (err) {
    console.error(`Invalid JSON in contracts file: ${err.message}`);
    process.exit(1);
  }

  console.log(`Found ${contractsToTest.length} contract definition(s) to evaluate.`);
  let hasFailures = false;

  for (const contract of contractsToTest) {
    console.log(`\n--------------------------------------------------`);
    console.log(`Checking Service: ${contract.service} | Endpoint: ${contract.endpoint} (v${contract.version})`);

    try {
      const response = await fetch(`${registryUrl}/check`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
        },
        body: JSON.stringify({
          service: contract.service,
          endpoint: contract.endpoint,
          interactionType: contract.interactionType,
          newVersion: contract.version,
          fields: contract.fields,
          triggeredBy: process.env.GITHUB_SHA ? `PR #${process.env.GITHUB_REF || "CI"}` : "Local CLI",
        }),
      });

      if (!response.ok) {
        const errText = await response.text();
        console.error(`Registry check request failed (HTTP ${response.status}): ${errText}`);
        hasFailures = true;
        continue;
      }

      const diffResult = await response.json();

      if (diffResult.verdict === "fail") {
        hasFailures = true;
        console.log(`Status: VERDICT: FAIL (Breaking changes detected)`);
      } else {
        console.log(`Status: ✅ VERDICT: PASS`);
      }

      if (!diffResult.changes || diffResult.changes.length === 0) {
        console.log(`No schema changes detected.`);
      } else {
        console.log(`Changes detected:`);
        for (const change of diffResult.changes) {
          const badge =
            change.severity === "breaking"
              ? "BREAKING"
              : change.severity === "additive"
                ? "ADDITIVE"
                : "ℹNON-BREAKING";

          console.log(`  [${badge}] ${change.path}`);
          console.log(`     Detail: ${change.detail}`);
          if (change.affectedConsumers && change.affectedConsumers.length > 0) {
            console.log(`     Affected Consumers: ${change.affectedConsumers.join(", ")}`);
          }
        }
      }
    } catch (err) {
      console.error(`Failed to communicate with registry: ${err.message}`);
      hasFailures = true;
    }
  }

  if (hasFailures) {
    console.error(`CI Check FAILED. One or more contracts contain breaking changes.`);
    process.exit(1);
  } else {
    console.log(`All contract checks PASSED cleanly.`);
    process.exit(0);
  }
}

runCiCheck();
