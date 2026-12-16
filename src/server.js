import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import dotenv from "dotenv";
import { initDb } from "./db/index.js";
import { authRouter, authenticateUser } from "./routes/auth.js";
import { contractRouter } from "./routes/contracts.js";
import { githubOAuthCallbackRouter, githubRouter } from "./routes/github.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;

app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(cookieParser());
app.use(express.json());

// Public health check
app.get("/health", (req, res) => {
  res.json({ status: "ok", service: "contract-guard-registry", timestamp: new Date() });
});

// Authentication routes
app.use("/auth", authRouter);
app.use("/api/auth", authRouter);
app.use("/auth", githubOAuthCallbackRouter);
app.use("/api/auth", githubOAuthCallbackRouter);

// Authenticated Registry & GitHub API
app.use(authenticateUser);
app.use("/github", githubRouter);
app.use("/", contractRouter);

// Start server
async function start() {
  await initDb();
  app.listen(PORT, () => {
    console.log(`🚀 ContractGuard Registry API running on http://localhost:${PORT}`);
  });
}

const isMain = process.argv[1] && process.argv[1].endsWith("server.js");
if (isMain) {
  start();
}

export default app;
