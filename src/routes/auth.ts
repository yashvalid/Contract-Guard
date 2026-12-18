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

export const authRouter = Router();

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
authRouter.post("/register", async (req, res) => {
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
authRouter.post("/login", async (req, res) => {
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
    const { alertWebhookUrl, consumerTtlDays } = (req.body || {}) as {
      alertWebhookUrl?: string;
      consumerTtlDays?: number | string;
    };
    if (alertWebhookUrl && typeof alertWebhookUrl === "string" && alertWebhookUrl.trim()) {
      try {
        const parsed = new URL(alertWebhookUrl.trim());
        if (!["http:", "https:"].includes(parsed.protocol)) {
          res.status(400).json({ error: "Webhook URL must use http or https" });
          return;
        }
      } catch {
        res.status(400).json({ error: "Invalid webhook URL" });
        return;
      }
    }
    const updatedUser = await updateWorkspaceSettings(req.user!.id, {
      alertWebhookUrl: alertWebhookUrl ?? req.user!.alertWebhookUrl,
      consumerTtlDays: consumerTtlDays ?? req.user!.consumerTtlDays,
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
      let user = await getUserByApiKey(apiKey);
      if (!user && process.env.NODE_ENV !== "production") {
        // Fallback for default env API_KEY in local/dev environments only
        const expectedLegacyKey = process.env.API_KEY || "cg_secret_key_123";
        if (apiKey === expectedLegacyKey) {
          user = await getUserByApiKey("cg_secret_key_123");
        }
      }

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
