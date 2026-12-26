import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import type { ContractSchema, DiffResult, ServiceOwnership } from "../src/types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface CheckRunItem {
  contract: ContractSchema;
  diffResult: DiffResult;
}

function formatConsumerOwner(
  consumerName: string,
  ownerMap: Map<string, ServiceOwnership>
): string {
  const owner = ownerMap.get(consumerName);
  if (!owner) return `\`${consumerName}\``;
  const meta = [owner.ownerTeam, owner.slackChannel, owner.contactEmail].filter(Boolean);
  return meta.length > 0
    ? `\`${consumerName}\` (${meta.join(" · ")})`
    : `\`${consumerName}\``;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function runCiCheck(): Promise<void> {
  const shouldPublish =
    process.argv.includes("--publish") || process.env.PUBLISH_ON_PASS === "true";

  console.log(
    `ContractGuard CI Schema Check running${shouldPublish ? " (with --publish)" : ""}...\n`
  );

  const registryUrl = process.env.REGISTRY_URL || "http://localhost:4000";
  const apiKey = process.env.API_KEY || "";
  const contractsPath =
    process.env.CONTRACTS_FILE || path.join(__dirname, "../contracts.json");

  if (!apiKey) {
    console.error("API_KEY environment variable is required.");
    process.exit(1);
  }

  if (!fs.existsSync(contractsPath)) {
    console.error(`Contracts definition file not found at: ${contractsPath}`);
    process.exit(1);
  }

  let contractsToTest: ContractSchema[] = [];
  try {
    const parsed = JSON.parse(fs.readFileSync(contractsPath, "utf-8")) as
      | ContractSchema
      | ContractSchema[];
    contractsToTest = Array.isArray(parsed) ? parsed : [parsed];
  } catch (err) {
    console.error(`Invalid JSON in contracts file: ${errorMessage(err)}`);
    process.exit(1);
  }

  console.log(`Found ${contractsToTest.length} contract definition(s) to evaluate.`);
  let hasFailures = false;
  const results: CheckRunItem[] = [];

  const triggeredBy = process.env.GITHUB_SHA
    ? `${process.env.GITHUB_REF_NAME || process.env.GITHUB_REF || "CI"} (${process.env.GITHUB_SHA.slice(0, 7)})`
    : "Local CLI";
  const defaultEnvironment = process.env.CONTRACT_ENV || undefined;

  for (const contract of contractsToTest) {
    const environment = contract.environment || defaultEnvironment;
    console.log(`\n--------------------------------------------------`);
    console.log(
      `Checking Service: ${contract.service} | Endpoint: ${contract.endpoint} (${contract.interactionType || "http_response"} v${contract.version}${environment ? ` [${environment}]` : ""})`
    );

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
          ...(contract.rootType ? { rootType: contract.rootType } : {}),
          ...(environment ? { environment } : {}),
          newVersion: contract.version,
          fields: contract.fields,
          triggeredBy,
        }),
      });

      if (!response.ok) {
        const errText = await response.text();
        console.error(
          `Registry check request failed (HTTP ${response.status}): ${errText}`
        );
        hasFailures = true;
        continue;
      }

      const diffResult = (await response.json()) as DiffResult;
      results.push({ contract, diffResult });

      if (diffResult.verdict === "fail") {
        hasFailures = true;
        console.log(`Status: VERDICT: FAIL (Breaking changes detected)`);
      } else {
        console.log(`Status: VERDICT: PASS`);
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
                : "NON-BREAKING";

          console.log(`  [${badge}] ${change.path}`);
          console.log(`     Detail: ${change.detail}`);
          if (change.affectedConsumers && change.affectedConsumers.length > 0) {
            const ownerMap = new Map(
              (diffResult.affectedConsumerDetails || []).map((d) => [d.service, d])
            );
            const formatted = change.affectedConsumers.map((name) => {
              const owner = ownerMap.get(name);
              const meta = [owner?.ownerTeam, owner?.slackChannel, owner?.contactEmail].filter(
                Boolean
              );
              return meta.length > 0 ? `${name} (${meta.join(" · ")})` : name;
            });
            console.log(`     Affected Consumers: ${formatted.join(", ")}`);
          }
        }
      }
      if (diffResult.staleConsumers && diffResult.staleConsumers.length > 0) {
        console.warn(`Stale Telemetry Warning:`);
        for (const stale of diffResult.staleConsumers) {
          console.warn(
            `  - ${stale.consumerService} last reported ${stale.daysSinceLastReport}d ago (threshold: ${stale.thresholdDays}d)`
          );
        }
      }
      if (diffResult.migrationSteps && diffResult.migrationSteps.length > 0) {
        console.log(`Suggested Migration Steps (Expand & Contract):`);
        for (const step of diffResult.migrationSteps) {
          console.log(`  - ${step}`);
        }
      }
    } catch (err) {
      console.error(`Failed to communicate with registry: ${errorMessage(err)}`);
      hasFailures = true;
    }
  }

  await postPullRequestComment(results, hasFailures);

  if (hasFailures) {
    console.error(`\nCI Check FAILED. One or more contracts contain breaking changes.`);
    process.exit(1);
  }

  if (shouldPublish) {
    console.log(`\nPublishing ${contractsToTest.length} verified contract(s) to registry...`);
    for (const contract of contractsToTest) {
      const res = await fetch(`${registryUrl}/contracts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
        },
        body: JSON.stringify({
          service: contract.service,
          endpoint: contract.endpoint,
          interactionType: contract.interactionType || "http_response",
          ...(contract.rootType ? { rootType: contract.rootType } : {}),
          ...(contract.environment || defaultEnvironment
            ? { environment: contract.environment || defaultEnvironment }
            : {}),
          version: contract.version,
          fields: contract.fields,
        }),
      });

      if (!res.ok) {
        const errText = await res.text();
        console.error(
          `Failed to publish ${contract.service} ${contract.endpoint} (HTTP ${res.status}): ${errText}`
        );
        process.exit(1);
      }
      console.log(
        `  Published ${contract.service} ${contract.endpoint} v${contract.version}`
      );
    }
  }

  console.log(`\nAll contract checks PASSED cleanly.`);
  process.exit(0);
}

export const PR_COMMENT_MARKER = "<!-- contractguard-pr-comment -->";

export function formatPullRequestComment(
  results: CheckRunItem[],
  hasFailures: boolean,
  dashboardUrl = process.env.DASHBOARD_URL || ""
): string {
  const cleanDashboardUrl = dashboardUrl.trim().replace(/\/+$/, "");
  const lines = [
    PR_COMMENT_MARKER,
    `## ContractGuard Check: ${hasFailures ? "FAIL (Breaking Changes)" : "PASS"}`,
    "",
    "| Service | Endpoint | Version | Verdict | Breaking Details |",
    "| :--- | :--- | :--- | :---: | :--- |",
  ];

  const allMigrationSteps: string[] = [];
  const allStaleWarnings: string[] = [];

  for (const { contract, diffResult } of results) {
    const ownerMap = new Map(
      (diffResult.affectedConsumerDetails || []).map((d) => [d.service, d])
    );
    const breaking = (diffResult.changes || []).filter((c) => c.severity === "breaking");
    const detail =
      breaking.length > 0
        ? breaking
            .map((c) => {
              const consumers = c.affectedConsumers?.length
                ? `: ${c.affectedConsumers.map((name) => formatConsumerOwner(name, ownerMap)).join(", ")}`
                : "";
              return `\`${c.path}\` (${c.kind}${consumers})`;
            })
            .join("<br>")
        : "No breaking changes";

    const verdictLabel =
      cleanDashboardUrl && diffResult.checkId
        ? `[**${diffResult.verdict.toUpperCase()}**](${cleanDashboardUrl}/checks/${diffResult.checkId})`
        : `**${diffResult.verdict.toUpperCase()}**`;

    lines.push(
      `| \`${contract.service}\` | \`${contract.endpoint}\` | \`${diffResult.fromVersion || "none"} -> ${contract.version}\` | ${verdictLabel} | ${detail} |`
    );

    for (const step of diffResult.migrationSteps || []) {
      if (!allMigrationSteps.includes(step)) {
        allMigrationSteps.push(step);
      }
    }
    for (const stale of diffResult.staleConsumers || []) {
      const msg = `\`${stale.consumerService}\` on \`${stale.endpoint}\` last reported ${stale.daysSinceLastReport}d ago (threshold: ${stale.thresholdDays}d)`;
      if (!allStaleWarnings.includes(msg)) {
        allStaleWarnings.push(msg);
      }
    }
  }

  if (allStaleWarnings.length > 0) {
    lines.push("", "### Stale Telemetry Warnings");
    for (const warning of allStaleWarnings) {
      lines.push(`- ⚠️ ${warning}`);
    }
  }

  if (allMigrationSteps.length > 0) {
    lines.push("", "### Suggested Migration Steps (Expand & Contract)");
    for (const step of allMigrationSteps) {
      lines.push(`- ${step}`);
    }
  }

  return lines.join("\n");
}

export async function postPullRequestComment(
  results: CheckRunItem[],
  hasFailures: boolean
): Promise<void> {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  const refMatch = (process.env.GITHUB_REF || "").match(/^refs\/pull\/(\d+)\//);
  const prNumber = process.env.GITHUB_PR_NUMBER || (refMatch ? refMatch[1] : null);

  if (!token || !repo || !prNumber || results.length === 0) return;

  const body = formatPullRequestComment(results, hasFailures);
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    "User-Agent": "ContractGuard-CI",
  };

  try {
    let existingCommentId: number | null = null;
    const listRes = await fetch(
      `https://api.github.com/repos/${repo}/issues/${prNumber}/comments?per_page=100`,
      { headers }
    );
    if (listRes.ok) {
      const comments = (await listRes.json()) as Array<{ id: number; body?: string }>;
      const existing = comments.find((c) => c.body?.includes(PR_COMMENT_MARKER));
      if (existing) existingCommentId = existing.id;
    }

    const url = existingCommentId
      ? `https://api.github.com/repos/${repo}/issues/comments/${existingCommentId}`
      : `https://api.github.com/repos/${repo}/issues/${prNumber}/comments`;
    const method = existingCommentId ? "PATCH" : "POST";

    const res = await fetch(url, {
      method,
      headers,
      body: JSON.stringify({ body }),
    });
    if (res.ok) {
      console.log(
        `${existingCommentId ? "Updated" : "Posted"} ContractGuard summary comment on PR #${prNumber}.`
      );
    } else {
      console.warn(`Could not post PR comment (HTTP ${res.status}).`);
    }
  } catch (err) {
    console.warn(`Could not post PR comment: ${errorMessage(err)}`);
  }
}

const isMain = Boolean(process.argv[1]) && /check-contracts\.(ts|js)$/.test(process.argv[1]);
if (isMain) {
  void runCiCheck();
}
