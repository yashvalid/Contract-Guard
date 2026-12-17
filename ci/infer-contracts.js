import fs from "fs";
import path from "path";
import { inferFieldsFromPayload } from "../src/extract/infer.js";

function readFlag(args, flag, fallback) {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf-8");
}

async function main() {
  const args = process.argv.slice(2);
  const inputPath = readFlag(args, "--input", null);
  const outputPath = readFlag(args, "--out", null);
  const service = readFlag(args, "--service", process.env.SERVICE_NAME || "my-service");
  const endpoint = readFlag(args, "--endpoint", "GET /resource");
  const version = readFlag(args, "--version", "1.0.0");
  const interactionType = readFlag(args, "--type", "http_response");

  const rawText = inputPath
    ? fs.readFileSync(path.resolve(inputPath), "utf-8")
    : await readStdin();

  if (!rawText.trim()) {
    console.error("Provide a JSON payload via --input <file.json> or stdin.");
    process.exit(1);
  }

  const payload = JSON.parse(rawText);
  const fields = inferFieldsFromPayload(payload);

  const contract = [
    {
      service,
      endpoint,
      interactionType,
      version,
      fields,
    },
  ];

  const output = JSON.stringify(contract, null, 2) + "\n";
  if (outputPath) {
    fs.writeFileSync(path.resolve(outputPath), output, "utf-8");
    console.log(`Inferred ${fields.length} field(s) -> ${outputPath}`);
  } else {
    process.stdout.write(output);
  }
}

main();
