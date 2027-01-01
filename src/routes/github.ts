import { Router } from "express";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import {
  saveGitHubConnection,
  getGitHubToken,
  clearGitHubConnection,
  findOrCreateGitHubUser,
} from "../auth/service.js";
import { COOKIE_NAME, COOKIE_OPTIONS } from "./auth.js";
import {
  registerService,
  publishContract,
  getLatestContract,
  getConsumerUsageForProducer,
  recordCheck,
  type ContractRecord,
} from "../registry/service.js";
import { diffContracts } from "../diff/engine.js";
import {
  extractContractsFromOpenApi,
  parseSpecText,
  type OpenApiDocument,
} from "../extract/openapi.js";
import type { ContractSchema, DiffResult, InteractionType, SchemaField } from "../types.js";

const SPEC_CANDIDATE_PATHS = [
  "contracts.json",
  "openapi.yaml",
  "openapi.yml",
  "openapi.json",
  "swagger.yaml",
  "swagger.yml",
  "swagger.json",
  "docs/openapi.yaml",
  "docs/openapi.yml",
  "docs/openapi.json",
  "api/openapi.yaml",
  "api/openapi.json",
  "spec/openapi.yaml",
  "spec/openapi.json",
];

interface HttpError extends Error {
  status?: number;
}

interface GitHubUser {
  login: string;
  name?: string | null;
  email?: string | null;
  avatar_url?: string | null;
}

interface GitHubEmail {
  email: string;
  primary: boolean;
  verified: boolean;
}

interface GitHubRepo {
  id: number;
  name: string;
  full_name: string;
  owner?: { login?: string };
  html_url: string;
  description: string | null;
  private: boolean;
  default_branch: string;
  updated_at: string;
}

interface OAuthStatePayload {
  purpose?: string;
  mode?: string;
  userId?: string;
  nonce?: string;
}

const OAUTH_NONCE_COOKIE = "cg_oauth_nonce";
const OAUTH_STATE_PURPOSE = "github_oauth_state";
const OAUTH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  maxAge: 10 * 60 * 1000,
  path: "/",
};

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function getOAuthConfig() {
  const clientId = process.env.GITHUB_CLIENT_ID || "";
  const clientSecret = process.env.GITHUB_CLIENT_SECRET || "";
  const frontendUrl = process.env.FRONTEND_URL || "http://localhost:3000";
  const callbackUrl =
    process.env.GITHUB_CALLBACK_URL || "http://localhost:4000/auth/github/callback";
  const stateSecret =
    process.env.JWT_SECRET ||
    (process.env.NODE_ENV === "production"
      ? (() => {
          throw new Error("JWT_SECRET environment variable must be set in production");
        })()
      : "contractguard_dev_jwt_secret");
  return {
    clientId,
    clientSecret,
    frontendUrl,
    callbackUrl,
    stateSecret,
    configured: Boolean(clientId && clientSecret),
  };
}

async function fetchGitHubJson<T>(url: string, token: string): Promise<T> {
  const res = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "User-Agent": "ContractGuard",
    },
  });
  if (!res.ok) {
    const errText = await res.text();
    const err: HttpError = new Error(`GitHub API error (${res.status}): ${errText}`);
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as T;
}

export const githubOAuthCallbackRouter = Router();

// Public: Start GitHub OAuth sign-in / sign-up
githubOAuthCallbackRouter.get("/github", (_req, res) => {
  const { clientId, callbackUrl, stateSecret, frontendUrl, configured } = getOAuthConfig();

  if (!configured) {
    res.redirect(`${frontendUrl}?github_error=not_configured`);
    return;
  }

  const nonce = crypto.randomBytes(16).toString("hex");
  const state = jwt.sign(
    { purpose: OAUTH_STATE_PURPOSE, mode: "login", nonce },
    stateSecret,
    { expiresIn: "10m" }
  );
  res.cookie(OAUTH_NONCE_COOKIE, nonce, OAUTH_COOKIE_OPTIONS);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callbackUrl,
    scope: "repo read:user user:email",
    state,
  });

  res.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
});

// Public callback: GitHub redirects here with ?code=...&state=...
githubOAuthCallbackRouter.get("/github/callback", async (req, res) => {
  const { code, state, error } = req.query;
  const { clientId, clientSecret, frontendUrl, callbackUrl, stateSecret, configured } =
    getOAuthConfig();

  const expectedNonce = req.cookies?.[OAUTH_NONCE_COOKIE] as string | undefined;
  res.clearCookie(OAUTH_NONCE_COOKIE, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });

  if (error) {
    res.redirect(`${frontendUrl}?github_error=${encodeURIComponent(String(error))}`);
    return;
  }

  if (!configured || !code || !state) {
    res.redirect(`${frontendUrl}?github_error=missing_oauth_params`);
    return;
  }

  let decodedState: OAuthStatePayload;
  try {
    decodedState = jwt.verify(String(state), stateSecret) as OAuthStatePayload;
  } catch {
    res.redirect(`${frontendUrl}?github_error=invalid_state`);
    return;
  }

  if (
    decodedState.purpose !== OAUTH_STATE_PURPOSE ||
    !decodedState.nonce ||
    !expectedNonce ||
    decodedState.nonce !== expectedNonce
  ) {
    res.redirect(`${frontendUrl}?github_error=invalid_state`);
    return;
  }

  try {
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code: String(code),
        redirect_uri: callbackUrl,
      }),
    });

    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };
    if (!tokenData.access_token) {
      res.redirect(
        `${frontendUrl}?github_error=${encodeURIComponent(
          tokenData.error_description || tokenData.error || "token_exchange_failed"
        )}`
      );
      return;
    }

    const ghUser = await fetchGitHubJson<GitHubUser>(
      "https://api.github.com/user",
      tokenData.access_token
    );

    if (decodedState.mode === "login") {
      let primaryEmail: string | null = null;
      let emailVerified = false;
      try {
        const emails = await fetchGitHubJson<GitHubEmail[]>(
          "https://api.github.com/user/emails",
          tokenData.access_token
        );
        if (Array.isArray(emails)) {
          const verified =
            emails.find((e) => e.primary && e.verified) ||
            emails.find((e) => e.verified);
          if (verified?.email) {
            primaryEmail = verified.email;
            emailVerified = true;
          }
        }
      } catch {
        // Fall back to noreply GitHub email
      }

      const { token } = await findOrCreateGitHubUser({
        username: ghUser.login,
        name: ghUser.name,
        email: primaryEmail,
        emailVerified,
        avatarUrl: ghUser.avatar_url,
        accessToken: tokenData.access_token,
      });

      res.cookie(COOKIE_NAME, token, COOKIE_OPTIONS);
      res.redirect(`${frontendUrl}?github=signed_in`);
      return;
    }

    if (!decodedState.userId) {
      res.redirect(`${frontendUrl}?github_error=invalid_state`);
      return;
    }

    await saveGitHubConnection(decodedState.userId, {
      accessToken: tokenData.access_token,
      username: ghUser.login,
      avatarUrl: ghUser.avatar_url,
    });

    res.redirect(`${frontendUrl}?github=connected`);
  } catch (err) {
    console.error("GitHub OAuth callback error:", err);
    res.redirect(`${frontendUrl}?github_error=oauth_failed`);
  }
});

export const githubRouter = Router();

// Initiate OAuth (authenticated user)
githubRouter.get("/connect", (req, res) => {
  const { clientId, callbackUrl, stateSecret, frontendUrl, configured } = getOAuthConfig();

  if (!configured) {
    if (req.headers.accept?.includes("application/json")) {
      res.status(501).json({
        error:
          "GitHub OAuth is not configured on the server (set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET).",
      });
      return;
    }
    res.redirect(`${frontendUrl}?github_error=not_configured`);
    return;
  }

  const nonce = crypto.randomBytes(16).toString("hex");
  const state = jwt.sign(
    { purpose: OAUTH_STATE_PURPOSE, userId: req.user!.id, nonce },
    stateSecret,
    { expiresIn: "10m" }
  );
  res.cookie(OAUTH_NONCE_COOKIE, nonce, OAUTH_COOKIE_OPTIONS);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callbackUrl,
    scope: "repo read:user",
    state,
  });

  res.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
});

// Connection status
githubRouter.get("/status", async (req, res) => {
  try {
    const { configured } = getOAuthConfig();
    const gh = await getGitHubToken(req.user!.id);
    res.json({
      configured,
      connected: Boolean(gh?.accessToken),
      username: gh?.username || null,
    });
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// Disconnect GitHub
githubRouter.post("/disconnect", async (req, res) => {
  try {
    await clearGitHubConnection(req.user!.id);
    res.json({ disconnected: true });
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});

// List user's GitHub repositories
githubRouter.get("/repos", async (req, res) => {
  try {
    const gh = await getGitHubToken(req.user!.id);
    if (!gh?.accessToken) {
      res.status(400).json({ error: "GitHub account not connected" });
      return;
    }

    const repos = await fetchGitHubJson<GitHubRepo[]>(
      "https://api.github.com/user/repos?sort=updated&per_page=50&affiliation=owner,collaborator,organization_member",
      gh.accessToken
    );

    res.json(
      repos.map((r) => ({
        id: r.id,
        name: r.name,
        fullName: r.full_name,
        owner: r.owner?.login,
        htmlUrl: r.html_url,
        description: r.description,
        private: Boolean(r.private),
        defaultBranch: r.default_branch,
        updatedAt: r.updated_at,
      }))
    );
  } catch (err) {
    const status = (err as HttpError).status === 401 ? 401 : 500;
    res.status(status).json({ error: errorMessage(err) });
  }
});

// Import a GitHub repo as a service and auto-scan for contracts.json / OpenAPI specs
githubRouter.post("/repos/scan", async (req, res) => {
  try {
    const {
      owner,
      repo,
      serviceName,
      branch,
      specPath,
      mode = "publish",
    } = (req.body || {}) as {
      owner?: string;
      repo?: string;
      serviceName?: string;
      branch?: string;
      specPath?: string;
      mode?: string;
    };
    if (!owner || !repo) {
      res.status(400).json({ error: "owner and repo are required" });
      return;
    }

    const gh = await getGitHubToken(req.user!.id);
    if (!gh?.accessToken) {
      res.status(400).json({ error: "GitHub account not connected" });
      return;
    }

    const targetService = (serviceName || repo).trim();
    const repoUrl = `https://github.com/${owner}/${repo}`;
    const service = await registerService(req.user!.id, targetService, repoUrl);

    let specFile: string | null = null;
    let parsedDoc: unknown = null;
    const candidates =
      specPath && specPath.trim()
        ? [specPath.trim().replace(/^\/+/, "")]
        : SPEC_CANDIDATE_PATHS;

    for (const candidate of candidates) {
      const refQuery = branch ? `?ref=${encodeURIComponent(branch)}` : "";
      const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${candidate}${refQuery}`;
      try {
        const fileMeta = await fetchGitHubJson<{ content?: string }>(url, gh.accessToken);
        if (fileMeta?.content) {
          const decoded = Buffer.from(fileMeta.content, "base64").toString("utf-8");
          parsedDoc = parseSpecText(decoded);
          specFile = candidate;
          break;
        }
      } catch (err) {
        if ((err as HttpError).status !== 404) {
          console.warn(
            `Skipping ${candidate} in ${owner}/${repo}:`,
            errorMessage(err)
          );
        }
      }
    }

    if (!parsedDoc) {
      res.status(200).json({
        service,
        specFile: null,
        importedCount: 0,
        checks: [],
        message: `Service "${targetService}" imported. No contracts.json or OpenAPI (JSON/YAML) spec found.`,
      });
      return;
    }

    let extracted: ContractSchema[] = [];
    const openApiCandidate = parsedDoc as OpenApiDocument;
    if (
      !Array.isArray(parsedDoc) &&
      openApiCandidate.paths &&
      (openApiCandidate.openapi || openApiCandidate.swagger)
    ) {
      extracted = extractContractsFromOpenApi(openApiCandidate, {
        service: targetService,
      });
    } else {
      const rawList = (Array.isArray(parsedDoc) ? parsedDoc : [parsedDoc]) as Partial<
        ContractSchema
      >[];
      extracted = rawList.map((c) => ({
        service: c.service || targetService,
        endpoint: c.endpoint || "",
        interactionType: (c.interactionType || "http_response") as InteractionType,
        version: c.version || "1.0.0",
        fields: (c.fields || []) as SchemaField[],
      }));
    }

    const consumers = await getConsumerUsageForProducer(req.user!.id, targetService);
    const checks: DiffResult[] = [];
    const published: ContractRecord[] = [];

    for (const contract of extracted) {
      if (!contract.endpoint || !Array.isArray(contract.fields)) continue;

      const oldSchema = await getLatestContract(
        req.user!.id,
        contract.service,
        contract.endpoint,
        contract.interactionType
      );

      if (oldSchema || mode === "check") {
        const diffResult = diffContracts(oldSchema, contract, consumers);
        await recordCheck(
          req.user!.id,
          contract.service,
          contract.endpoint,
          oldSchema?.version || null,
          contract.version,
          diffResult.verdict,
          diffResult,
          `GitHub Scan (${owner}/${repo}:${specFile})`
        );
        checks.push(diffResult);
      }

      if (mode !== "check") {
        const saved = await publishContract(
          req.user!.id,
          contract.service,
          contract.endpoint,
          contract.interactionType || "http_response",
          contract.version,
          contract.fields
        );
        published.push(saved);
      }
    }

    res.status(200).json({
      service,
      specFile,
      importedCount: published.length,
      checkedCount: checks.length,
      checks,
      message: `Imported ${targetService} from ${owner}/${repo} (${specFile}: ${extracted.length} contract(s)).`,
    });
  } catch (err) {
    res.status(500).json({ error: errorMessage(err) });
  }
});
