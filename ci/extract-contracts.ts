import fs from "fs";
import path from "path";
import {
  extractContractsFromOpenApi,
  parseSpecText,
  type OpenApiDocument,
} from "../src/extract/openapi.js";

function main(): void {
  const args = process.argv.slice(2);
  const inputPath = args[0] || process.env.OPENAPI_FILE || "openapi.json";
  const outputPath = args[1] || process.env.CONTRACTS_FILE || "contracts.json";
  const serviceFlagIdx = args.indexOf("--service");
  const versionFlagIdx = args.indexOf("--version");

  const service =
    serviceFlagIdx !== -1 ? args[serviceFlagIdx + 1] : process.env.SERVICE_NAME;
  const version =
    versionFlagIdx !== -1 ? args[versionFlagIdx + 1] : process.env.CONTRACT_VERSION;

  const resolvedIn = path.resolve(inputPath);
  if (!fs.existsSync(resolvedIn)) {
    console.error(`OpenAPI file not found: ${resolvedIn}`);
    process.exit(1);
  }

  const doc = parseSpecText(fs.readFileSync(resolvedIn, "utf-8")) as OpenApiDocument;
  const contracts = extractContractsFromOpenApi(doc, { service, version });

  const resolvedOut = path.resolve(outputPath);
  fs.writeFileSync(resolvedOut, JSON.stringify(contracts, null, 2) + "\n", "utf-8");
  console.log(
    `Extracted ${contracts.length} contract(s) from ${inputPath} -> ${outputPath}`
  );
}

main();
