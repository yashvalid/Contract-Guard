import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import dotenv from "dotenv";
import type { DiffResult } from "../types.js";
import { assertSafeWebhookUrl } from "../security/webhook.js";

dotenv.config();

export const QUEUE_NAME = "contractguard-notifications";

export interface NotificationJobData {
  diffResult: DiffResult;
  affectedConsumers: string[];
  triggeredBy?: string;
  webhookUrl?: string;
}

const redisUrl = process.env.REDIS_URL || "redis://localhost:6379";

let redisConnection: Redis | null = null;
let notificationQueue: Queue<NotificationJobData> | null = null;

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

export function getNotificationQueue(): Queue<NotificationJobData> {
  if (!notificationQueue) {
    const connection = getRedisConnection();
    notificationQueue = new Queue<NotificationJobData>(QUEUE_NAME, {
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

export async function processNotification(data: NotificationJobData): Promise<void> {
  const { diffResult, affectedConsumers, triggeredBy } = data;
  const webhookUrl = data.webhookUrl || process.env.SLACK_WEBHOOK_URL;

  const breakingChanges = (diffResult.changes || []).filter(
    (c) => c.severity === "breaking"
  );
  const isDiscord = Boolean(
    webhookUrl && /discord(app)?\.com\/api\/webhooks/i.test(webhookUrl)
  );

  const payload = isDiscord
    ? {
        content: [
          `**Breaking Change Alert: \`${diffResult.service}\`**`,
          `• **Endpoint:** \`${diffResult.endpoint}\` (\`${diffResult.fromVersion}\` -> \`${diffResult.toVersion}\`)`,
          `• **Triggered By:** ${triggeredBy || "CI Check"}`,
          `• **Affected Consumers:** ${affectedConsumers.join(", ") || "None"}`,
          ...breakingChanges.map((c) => `• \`${c.path}\`: ${c.detail}`),
        ].join("\n"),
      }
    : {
        text: `CONTRACT BREAKING CHANGE DETECTED in service ${diffResult.service}`,
        blocks: [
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
                text: `*Affected Teams:* ${affectedConsumers.join(", ") || "None"}`,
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
        ],
      };

  if (webhookUrl) {
    try {
      const safeUrl = await assertSafeWebhookUrl(webhookUrl);
      const response = await fetch(safeUrl.toString(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        throw new Error(`Webhook responded with HTTP ${response.status}`);
      }
      console.log(`Alert notification sent for ${diffResult.service}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`Failed to send alert notification:`, message);
      throw err;
    }
  } else {
    console.log(`[WEBHOOK STUB] Affected Teams: [${affectedConsumers.join(", ")}]`);
    console.log(JSON.stringify(payload, null, 2));
  }
}

const isMain =
  Boolean(process.argv[1]) && /notificationWorker\.(ts|js)$/.test(process.argv[1]);
if (isMain) {
  console.log("Starting BullMQ Notification Worker...");
  const connection = getRedisConnection();
  const worker = new Worker<NotificationJobData>(
    QUEUE_NAME,
    async (job) => {
      console.log(`Processing notification job #${job.id}...`);
      await processNotification(job.data);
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
