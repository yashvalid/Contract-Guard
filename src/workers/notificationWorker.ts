import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import dotenv from "dotenv";
import type { DeprecatedFieldEntry, DiffChange, DiffResult } from "../types.js";
import { assertSafeWebhookUrl } from "../security/webhook.js";

dotenv.config();

export const QUEUE_NAME = "contractguard-notifications";

export interface ConsumerAlertTarget {
  service: string;
  ownerTeam?: string | null;
  contactEmail?: string | null;
  slackWebhookUrl?: string | null;
  slackChannel?: string | null;
}

export interface NotificationJobData {
  diffResult: DiffResult;
  checkId?: string;
  dashboardUrl?: string;
  affectedConsumers: string[];
  consumerTargets?: ConsumerAlertTarget[];
  migrationSteps?: string[];
  triggeredBy?: string;
  webhookUrl?: string;
}

export interface SunsetReminderJobData {
  field: DeprecatedFieldEntry;
  consumerTargets?: ConsumerAlertTarget[];
  webhookUrl?: string;
  dashboardUrl?: string;
}

export type WorkerJobPayload = NotificationJobData | SunsetReminderJobData;

export interface NotificationRoute {
  webhookUrl?: string;
  consumers: ConsumerAlertTarget[];
  isFallback: boolean;
}

const redisUrl = process.env.REDIS_URL || "redis://localhost:6379";

let redisConnection: Redis | null = null;
let notificationQueue: Queue<WorkerJobPayload> | null = null;

function getRedisConnection(): Redis {
  if (!redisConnection) {
    redisConnection = new Redis(redisUrl, {
      maxRetriesPerRequest: null,
      lazyConnect: true,
    });
    redisConnection.on("error", (err: Error) => {
      console.warn("Redis connection warning:", err.message);
    });
  }
  return redisConnection;
}

export function getNotificationQueue(): Queue<WorkerJobPayload> {
  if (!notificationQueue) {
    const connection = getRedisConnection();
    notificationQueue = new Queue<WorkerJobPayload>(QUEUE_NAME, {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 1000,
        },
      },
    });
  }
  return notificationQueue;
}

export async function enqueueNotificationJob(data: NotificationJobData): Promise<void> {
  try {
    const queue = getNotificationQueue();
    await Promise.race([
      queue.add("breaking-change-alert", data),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Redis enqueue timed out after 2000ms")), 2000)
      ),
    ]);
    console.log(
      `Notification job enqueued for ${data.diffResult.service} [${data.diffResult.endpoint}]`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn("Failed to enqueue notification job (Redis may be offline):", message);
    await processNotification(data);
  }
}

export function resolveNotificationRoutes(
  data: NotificationJobData,
  fallbackEnvWebhook = process.env.SLACK_WEBHOOK_URL
): NotificationRoute[] {
  const workspaceWebhook = data.webhookUrl?.trim() || fallbackEnvWebhook?.trim() || undefined;
  const targets: ConsumerAlertTarget[] =
    data.consumerTargets && data.consumerTargets.length > 0
      ? data.consumerTargets
      : (data.affectedConsumers || []).map((service) => ({ service }));

  const groupedByWebhook = new Map<string, ConsumerAlertTarget[]>();
  const fallbackConsumers: ConsumerAlertTarget[] = [];

  for (const target of targets) {
    const teamWebhook = target.slackWebhookUrl?.trim();
    if (teamWebhook) {
      const existing = groupedByWebhook.get(teamWebhook) || [];
      existing.push(target);
      groupedByWebhook.set(teamWebhook, existing);
    } else {
      fallbackConsumers.push(target);
    }
  }

  const routes: NotificationRoute[] = [];
  for (const [webhookUrl, consumers] of groupedByWebhook.entries()) {
    routes.push({ webhookUrl, consumers, isFallback: false });
  }

  if (fallbackConsumers.length > 0 || routes.length === 0) {
    routes.push({
      webhookUrl: workspaceWebhook,
      consumers: fallbackConsumers,
      isFallback: true,
    });
  }

  return routes;
}

function formatConsumerTarget(target: ConsumerAlertTarget): string {
  const meta = [target.ownerTeam, target.slackChannel, target.contactEmail].filter(Boolean);
  return meta.length > 0 ? `${target.service} (${meta.join(" · ")})` : target.service;
}

function selectChangesForRoute(
  allBreaking: DiffChange[],
  route: NotificationRoute
): DiffChange[] {
  if (route.consumers.length === 0) return allBreaking;
  const names = new Set(route.consumers.map((c) => c.service));
  const scoped = allBreaking.filter(
    (c) =>
      c.affectedConsumers.some((name) => names.has(name)) ||
      (route.isFallback && c.affectedConsumers.length === 0)
  );
  return scoped.length > 0 ? scoped : allBreaking;
}

export function buildAlertPayload(
  data: NotificationJobData,
  route: NotificationRoute
): Record<string, unknown> {
  const { diffResult, triggeredBy } = data;
  const allBreaking = (diffResult.changes || []).filter((c) => c.severity === "breaking");
  const breakingChanges = selectChangesForRoute(allBreaking, route);
  const migrationSteps = data.migrationSteps || diffResult.migrationSteps || [];
  const checkId = data.checkId || diffResult.checkId;
  const baseDashboardUrl = (
    data.dashboardUrl ||
    process.env.DASHBOARD_URL ||
    process.env.FRONTEND_URL ||
    ""
  )
    .split(",")[0]
    .trim()
    .replace(/\/+$/, "");
  const checkLink = checkId && baseDashboardUrl ? `${baseDashboardUrl}/checks/${checkId}` : "";
  const consumerSummary =
    route.consumers.map(formatConsumerTarget).join(", ") ||
    data.affectedConsumers.join(", ") ||
    "None";

  const isDiscord = Boolean(
    route.webhookUrl && /discord(app)?\.com\/api\/webhooks/i.test(route.webhookUrl)
  );

  if (isDiscord) {
    const lines = [
      `**Breaking Change Alert: \`${diffResult.service}\`**`,
      `• **Endpoint:** \`${diffResult.endpoint}\` (\`${diffResult.fromVersion}\` -> \`${diffResult.toVersion}\`)`,
      `• **Triggered By:** ${triggeredBy || "CI Check"}`,
      `• **Affected Consumers:** ${consumerSummary}`,
      ...(checkLink ? [`• **Inspect Diff:** ${checkLink}`] : []),
      ...breakingChanges.map((c) => `• \`${c.path}\`: ${c.detail}`),
    ];
    if (migrationSteps.length > 0) {
      lines.push("**Suggested Migration (Expand & Contract):**");
      lines.push(...migrationSteps.map((s) => `• ${s}`));
    }
    return { content: lines.join("\n") };
  }

  const channels = Array.from(
    new Set(route.consumers.map((c) => c.slackChannel?.trim()).filter(Boolean))
  );
  const blocks: Record<string, unknown>[] = [
    {
      type: "header",
      text: {
        type: "plain_text",
        text: `Breaking Change Alert: ${diffResult.service}`,
        emoji: true,
      },
    },
    {
      type: "section",
      fields: [
        { type: "mrkdwn", text: `*Endpoint:* \`${diffResult.endpoint}\`` },
        {
          type: "mrkdwn",
          text: `*Version:* \`${diffResult.fromVersion}\` -> \`${diffResult.toVersion}\``,
        },
        {
          type: "mrkdwn",
          text: `*Triggered By:* ${triggeredBy || "CI/CD Check"}`,
        },
        {
          type: "mrkdwn",
          text: `*Affected Teams:* ${consumerSummary}`,
        },
      ],
    },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Breaking Fields:* \n${breakingChanges
          .map((c) => `• \`${c.path}\`: ${c.detail}`)
          .join("\n")}`,
      },
    },
  ];

  if (migrationSteps.length > 0) {
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*Suggested Migration (Expand & Contract):* \n${migrationSteps
          .map((s) => `• ${s}`)
          .join("\n")}`,
      },
    });
  }

  if (checkLink) {
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `<${checkLink}|Inspect diff in ContractGuard>`,
      },
    });
  }

  return {
    ...(channels.length === 1 ? { channel: channels[0] } : {}),
    text: `CONTRACT BREAKING CHANGE DETECTED in service ${diffResult.service}`,
    blocks,
  };
}

export async function processNotification(data: NotificationJobData): Promise<void> {
  const routes = resolveNotificationRoutes(data);
  const deliveries = await Promise.allSettled(
    routes.map(async (route) => {
      const payload = buildAlertPayload(data, route);
      if (route.webhookUrl) {
        const safeUrl = await assertSafeWebhookUrl(route.webhookUrl, {
          resolveDns: process.env.NODE_ENV !== "test",
        });
        const response = await fetch(safeUrl.toString(), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          redirect: "error",
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) {
          throw new Error(`Webhook responded with HTTP ${response.status}`);
        }
        console.log(
          `Alert notification sent for ${data.diffResult.service} (${route.consumers.map((c) => c.service).join(", ") || "workspace"})`
        );
      } else {
        console.log(
          `[WEBHOOK STUB] Affected Teams: [${route.consumers.map(formatConsumerTarget).join(", ") || data.affectedConsumers.join(", ")}]`
        );
        console.log(JSON.stringify(payload, null, 2));
      }
    })
  );

  const failures = deliveries.filter(
    (result): result is PromiseRejectedResult => result.status === "rejected"
  );
  if (failures.length > 0) {
    const messages = failures.map((f) =>
      f.reason instanceof Error ? f.reason.message : String(f.reason)
    );
    console.error("Failed to send one or more alert notifications:", messages.join("; "));
    throw new Error(`Failed to send ${failures.length} notification(s): ${messages.join("; ")}`);
  }
}

export function buildSunsetReminderPayload(
  data: SunsetReminderJobData,
  route: NotificationRoute
): Record<string, unknown> {
  const { field } = data;
  const consumerSummary =
    route.consumers.map(formatConsumerTarget).join(", ") ||
    field.remainingConsumers.join(", ") ||
    "None";
  const timing =
    field.daysUntilSunset === null
      ? "Scheduled for removal"
      : field.daysUntilSunset < 0
        ? `Overdue by ${Math.abs(field.daysUntilSunset)}d (sunset: ${field.sunsetDate})`
        : field.daysUntilSunset === 0
          ? `Sunsetting today (${field.sunsetDate})`
          : `Sunset in ${field.daysUntilSunset}d (${field.sunsetDate})`;
  const replacementText = field.replacementField
    ? `Migrate to \`${field.replacementField}\``
    : "Stop reading this field before sunset";
  const baseDashboardUrl = (
    data.dashboardUrl ||
    process.env.DASHBOARD_URL ||
    process.env.FRONTEND_URL ||
    ""
  )
    .split(",")[0]
    .trim()
    .replace(/\/+$/, "");
  const insightsLink = baseDashboardUrl ? `${baseDashboardUrl}/insights` : "";

  const isDiscord = Boolean(
    route.webhookUrl && /discord(app)?\.com\/api\/webhooks/i.test(route.webhookUrl)
  );

  if (isDiscord) {
    const lines = [
      `**Deprecation Sunset Reminder: \`${field.service}\` (\`${field.path}\`)**`,
      `• **Endpoint:** \`${field.endpoint}\` (v${field.version})`,
      `• **Schedule:** ${timing}`,
      `• **Action:** ${replacementText}`,
      `• **Remaining Consumers:** ${consumerSummary}`,
      ...(insightsLink ? [`• **Migration Tracker:** ${insightsLink}`] : []),
    ];
    return { content: lines.join("\n") };
  }

  const channels = Array.from(
    new Set(route.consumers.map((c) => c.slackChannel?.trim()).filter(Boolean))
  );
  const blocks: Record<string, unknown>[] = [
    {
      type: "header",
      text: {
        type: "plain_text",
        text: `Sunset Reminder: ${field.service} · ${field.path}`,
        emoji: true,
      },
    },
    {
      type: "section",
      fields: [
        { type: "mrkdwn", text: `*Endpoint:* \`${field.endpoint}\`` },
        { type: "mrkdwn", text: `*Sunset:* ${timing}` },
        { type: "mrkdwn", text: `*Migration Action:* ${replacementText}` },
        { type: "mrkdwn", text: `*Remaining Consumers:* ${consumerSummary}` },
      ],
    },
  ];
  if (insightsLink) {
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: `<${insightsLink}|View deprecation tracker in ContractGuard>` },
    });
  }

  return {
    ...(channels.length === 1 ? { channel: channels[0] } : {}),
    text: `DEPRECATION SUNSET REMINDER for ${field.service}.${field.path} (${timing})`,
    blocks,
  };
}

export async function processSunsetReminder(data: SunsetReminderJobData): Promise<void> {
  const routeInput: NotificationJobData = {
    diffResult: {
      service: data.field.service,
      endpoint: data.field.endpoint,
      fromVersion: data.field.version,
      toVersion: data.field.version,
      changes: [],
      verdict: "pass",
    },
    affectedConsumers: data.field.remainingConsumers,
    consumerTargets: data.consumerTargets,
    webhookUrl: data.webhookUrl,
  };
  const routes = resolveNotificationRoutes(routeInput);
  const deliveries = await Promise.allSettled(
    routes.map(async (route) => {
      const payload = buildSunsetReminderPayload(data, route);
      if (route.webhookUrl) {
        const safeUrl = await assertSafeWebhookUrl(route.webhookUrl, {
          resolveDns: process.env.NODE_ENV !== "test",
        });
        const response = await fetch(safeUrl.toString(), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) {
          throw new Error(`Webhook responded with HTTP ${response.status}`);
        }
        console.log(
          `Sunset reminder sent for ${data.field.service}.${data.field.path} (${route.consumers.map((c) => c.service).join(", ") || "workspace"})`
        );
      } else {
        console.log(
          `[SUNSET REMINDER STUB] ${data.field.service}.${data.field.path} -> [${route.consumers.map(formatConsumerTarget).join(", ") || data.field.remainingConsumers.join(", ")}]`
        );
      }
    })
  );

  const failures = deliveries.filter(
    (result): result is PromiseRejectedResult => result.status === "rejected"
  );
  if (failures.length > 0) {
    const messages = failures.map((f) =>
      f.reason instanceof Error ? f.reason.message : String(f.reason)
    );
    throw new Error(`Failed to send ${failures.length} sunset reminder(s): ${messages.join("; ")}`);
  }
}

export async function enqueueSunsetReminderJob(data: SunsetReminderJobData): Promise<void> {
  try {
    const queue = getNotificationQueue();
    await Promise.race([
      queue.add("sunset-reminder", data),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Redis enqueue timed out after 2000ms")), 2000)
      ),
    ]);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn("Failed to enqueue sunset reminder (Redis may be offline):", message);
    await processSunsetReminder(data);
  }
}

const isMain =
  Boolean(process.argv[1]) && /notificationWorker\.(ts|js)$/.test(process.argv[1]);
if (isMain) {
  console.log("Starting BullMQ Notification Worker...");
  const connection = getRedisConnection();
  const worker = new Worker<WorkerJobPayload>(
    QUEUE_NAME,
    async (job) => {
      console.log(`Processing notification job #${job.id} (${job.name})...`);
      if (job.name === "sunset-reminder") {
        await processSunsetReminder(job.data as SunsetReminderJobData);
      } else {
        await processNotification(job.data as NotificationJobData);
      }
    },
    { connection }
  );

  worker.on("completed", (job) => {
    console.log(`Job #${job.id} completed successfully.`);
  });

  worker.on("failed", (job, err) => {
    console.error(`Job #${job?.id} failed: ${err.message}`);
  });
}
