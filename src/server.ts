import express, { Router, type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { initDb, pool } from "./db/index.js";
import { authRouter, authenticateUser } from "./routes/auth.js";
import { contractRouter } from "./routes/contracts.js";
import { githubOAuthCallbackRouter, githubRouter } from "./routes/github.js";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 4000;
const isProd = process.env.NODE_ENV === "production";

app.disable("x-powered-by");
app.set("trust proxy", 1);

const allowedOrigins = (
  process.env.CORS_ORIGIN ||
  process.env.FRONTEND_URL ||
  (isProd ? "" : "http://localhost:3000,http://127.0.0.1:3000")
)
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} is not allowed by CORS`));
      }
    },
    credentials: true,
  })
);

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

app.use(cookieParser());
app.use(express.json({ limit: "2mb" }));

// Public health check
app.get(["/health", "/api/health"], async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({
      status: "ok",
      service: "contract-guard-registry",
      database: "ok",
      timestamp: new Date(),
    });
  } catch {
    res.status(503).json({
      status: "error",
      service: "contract-guard-registry",
      database: "unreachable",
      timestamp: new Date(),
    });
  }
});

// Authentication routes
app.use("/auth", authRouter);
app.use("/api/auth", authRouter);
app.use("/auth", githubOAuthCallbackRouter);
app.use("/api/auth", githubOAuthCallbackRouter);

// Serve built dashboard assets when present (e.g. production container)
const dashboardDistCandidates = [
  path.resolve(__dirname, "../../dashboard/dist"),
  path.resolve(__dirname, "../dashboard/dist"),
];
const dashboardDist = dashboardDistCandidates.find((dir) =>
  fs.existsSync(path.join(dir, "index.html"))
);
if (dashboardDist) {
  app.use(express.static(dashboardDist));
  // Serve SPA index.html for browser navigations to dashboard deep links
  app.get(
    [
      "/overview",
      "/services",
      "/services/:name",
      "/contracts",
      "/contracts/:name",
      "/checks",
      "/checks/:id",
      "/insights",
      "/graph",
    ],
    (req, res, next) => {
      if (
        !req.headers["x-api-key"] &&
        !req.headers.authorization &&
        req.accepts("html")
      ) {
        res.sendFile(path.join(dashboardDist, "index.html"));
        return;
      }
      next();
    }
  );
}

// Authenticated Registry & GitHub API (mounted at both /api/* for dashboard and /* for SDK/CI)
const authenticatedApi = Router();
authenticatedApi.use(authenticateUser);
authenticatedApi.use("/github", githubRouter);
authenticatedApi.use("/", contractRouter);

app.use("/api", authenticatedApi);
app.use("/", authenticatedApi);

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (err.message.includes("not allowed by CORS")) {
    res.status(403).json({ error: "Origin not allowed" });
    return;
  }
  console.error("Unhandled server error:", err);
  res.status(500).json({ error: "Internal server error" });
});

// Start server
async function start(): Promise<void> {
  await initDb();
  const server = app.listen(PORT, () => {
    console.log(`🚀 ContractGuard Registry API running on http://localhost:${PORT}`);
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await pool.end().catch(() => {});
      process.exit(0);
    });
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

const isMain = Boolean(process.argv[1]) && /server\.(ts|js)$/.test(process.argv[1]);
if (isMain) {
  start().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}

export default app;
