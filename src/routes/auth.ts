import { Router, type CookieOptions, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import {
  registerUser,
  loginUser,
  getUserById,
  getUserByApiKey,
  regenerateApiKey,
  verifyToken,
  updateChecklistProgress,
  updateWorkspaceSettings,
} from "../auth/service.js";
import { assertSafeWebhookUrl } from "../security/webhook.js";

export const authRouter = Router();

export function createRateLimiter(
  maxRequests = 20,
  windowMs = 15 * 60 * 1000,
  errorMsg = "Too many requests. Please try again later."
) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction): void => {
    if (process.env.NODE_ENV === "test") {
      next();
      return;
    }
    const key = req.user?.id || req.ip || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) {
        if (now >= v.resetAt) buckets.delete(k);
      }
    }
    const bucket = buckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > maxRequests) {
      const retryAfterSec = Math.ceil((bucket.resetAt - now) / 1000);
      res.setHeader("Retry-After", String(retryAfterSec));
      res.status(429).json({ error: errorMsg });
      return;
    }
    next();
  };
}

const authRateLimit = (maxRequests = 20, windowMs = 15 * 60 * 1000) =>
  createRateLimiter(
    maxRequests,
    windowMs,
    "Too many authentication attempts. Please try again later."
  );

export const COOKIE_NAME = "token";
export const COOKIE_OPTIONS: CookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  path: "/",
};

const registerSchema = z.object({
  name: z.string().min(1, "Name is required"),
  email: z.string().email("Valid email is required"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

const loginSchema = z.object({
  email: z.string().email("Valid email is required"),
  password: z.string().min(1, "Password is required"),
});

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// POST /auth/register
authRouter.post("/register", authRateLimit(10, 15 * 60 * 1000), async (req, res) => {
  try {
    const parse = registerSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({ error: "Validation error", details: parse.error.format() });
      return;
    }
    const result = await registerUser(parse.data);
    res.cookie(COOKIE_NAME, result.token, COOKIE_OPTIONS);
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: errorMessage(err) });
  }
});

// POST /auth/login
authRouter.post("/login", authRateLimit(20, 15 * 60 * 1000), async (req, res) => {
  try {
    const parse = loginSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({ error: "Validation error", details: parse.error.format() });
      return;
    }
    const result = await loginUser(parse.data);
    res.cookie(COOKIE_NAME, result.token, COOKIE_OPTIONS);
    res.json(result);
  } catch (err) {
    res.status(401).json({ error: errorMessage(err) });
  }
});

// POST /auth/logout
authRouter.post("/logout", (_req, res) => {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
  res.json({ message: "Logged out successfully" });
});

// GET /auth/me
authRouter.get("/me", authenticateUser, async (req, res) => {
  res.json({ user: req.user });
});

// POST /auth/regenerate-api-key
authRouter.post("/regenerate-api-key", authenticateUser, async (req, res) => {
  try {
    const newApiKey = await regenerateApiKey(req.user!.id);
    res.json({ apiKey: newApiKey });
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// PUT /auth/settings
authRouter.put("/settings", authenticateUser, async (req, res) => {
  try {
    const { alertWebhookUrl, consumerTtlDays, staleTelemetryDays } = (req.body || {}) as {
      alertWebhookUrl?: string;
      consumerTtlDays?: number | string;
      staleTelemetryDays?: number | string;
    };
    if (alertWebhookUrl && typeof alertWebhookUrl === "string" && alertWebhookUrl.trim()) {
      try {
        await assertSafeWebhookUrl(alertWebhookUrl, {
          resolveDns: process.env.NODE_ENV !== "test",
        });
      } catch (err) {
        res.status(400).json({ error: errorMessage(err) });
        return;
      }
    }
    const updatedUser = await updateWorkspaceSettings(req.user!.id, {
      alertWebhookUrl: alertWebhookUrl ?? req.user!.alertWebhookUrl,
      consumerTtlDays: consumerTtlDays ?? req.user!.consumerTtlDays,
      staleTelemetryDays: staleTelemetryDays ?? req.user!.staleTelemetryDays,
    });
    res.json({ user: updatedUser });
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// GET /auth/checklist
authRouter.get("/checklist", authenticateUser, async (req, res) => {
  try {
    const user = await getUserById(req.user!.id);
    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }
    res.json({
      checklistProgress: user.checklistProgress || {},
      checklistCompleted: Boolean(user.checklistCompleted),
    });
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// PUT /auth/checklist
authRouter.put("/checklist", authenticateUser, async (req, res) => {
  try {
    const { items, completed } = (req.body || {}) as {
      items?: Record<string, boolean>;
      completed?: boolean;
    };
    const updatedUser = await updateChecklistProgress(req.user!.id, {
      items: typeof items === "object" && items !== null ? items : {},
      completed: Boolean(completed),
    });
    res.json({
      success: true,
      user: updatedUser,
      checklistProgress: updatedUser.checklistProgress,
      checklistCompleted: updatedUser.checklistCompleted,
    });
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// POST /auth/checklist/reset
authRouter.post("/checklist/reset", authenticateUser, async (req, res) => {
  try {
    await updateChecklistProgress(req.user!.id, {
      items: {},
      completed: false,
    });
    res.json({
      success: true,
      checklistProgress: {},
      checklistCompleted: false,
    });
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

/**
 * Authentication Middleware:
 * Supports httpOnly Cookie, Bearer JWT Token, OR x-api-key Header
 */
export async function authenticateUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    // 1. Check httpOnly cookie
    const cookieToken = req.cookies?.[COOKIE_NAME] as string | undefined;
    if (cookieToken) {
      const decoded = verifyToken(cookieToken);
      if (decoded && decoded.userId) {
        const user = await getUserById(decoded.userId);
        if (user) {
          req.user = user;
          return next();
        }
      }
    }

    // 2. Check Bearer JWT Token in Authorization header
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.substring(7).trim();
      const decoded = verifyToken(token);
      if (decoded && decoded.userId) {
        const user = await getUserById(decoded.userId);
        if (user) {
          req.user = user;
          return next();
        }
      }
    }

    // 3. Check x-api-key header (for CI/CD pipelines and SDK)
    const rawApiKey = req.headers["x-api-key"];
    const apiKey = Array.isArray(rawApiKey) ? rawApiKey[0] : rawApiKey;
    if (apiKey) {
      const user = await getUserByApiKey(apiKey);
      if (user) {
        req.user = user;
        return next();
      }
    }

    res.status(401).json({
      error: "Unauthorized: Please log in or provide authentication credentials.",
    });
  } catch (err) {
    console.error("Auth middleware error:", err);
    res.status(500).json({ error: "Internal server error during authentication" });
  }
}
