export function apiKeyAuth(req, res, next) {
  const apiKey = req.headers["x-api-key"];
  const expectedKey = process.env.API_KEY || "cg_secret_key_123";

  // Allow unauthenticated GET requests for public dashboard reading if no header provided
  if (req.method === "GET" && !apiKey) {
    return next();
  }

  if (!apiKey || apiKey !== expectedKey) {
    res.status(401).json({ error: "Unauthorized: Invalid or missing x-api-key header" });
    return;
  }

  next();
}
