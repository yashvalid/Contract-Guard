import fs from "fs";
import path from "path";
import { inferFieldsFromPayload } from "../src/extract/infer.js";

function readFlag(args: string[], flag: string, fallback: string): string;
function readFlag(args: string[], flag: string, fallback: null): string | null;
function readFlag(args: string[], flag: string, fallback: string | null): string | null {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  return Buffer.concat(chunks).toString("utf-8");
}

async function main(): Promise<void> {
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

  const payload: unknown = JSON.parse(rawText);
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

void main();
