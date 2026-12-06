import { createRemoteJWKSet, errors, jwtVerify } from "jose";

const issuer = process.env.COGNITO_ISSUER;
const clientId = process.env.COGNITO_CLIENT_ID;
const adminGroup = process.env.COGNITO_ADMIN_GROUP || "Admins";
const jwks = issuer ? createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`)) : null;

export async function requireAdmin(req, res, next) {
  if (!issuer || !clientId || !jwks) {
    return res.status(503).json({ error: "Admin authentication is not configured." });
  }

  const authorization = req.headers.authorization;
  if (!authorization?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Sign in with an administrator account." });
  }

  try {
    const { payload } = await jwtVerify(authorization.slice(7), jwks, { issuer });
    const groups = payload["cognito:groups"];
    if (
      payload.token_use !== "access" ||
      payload.client_id !== clientId ||
      !Array.isArray(groups) ||
      !groups.includes(adminGroup)
    ) {
      return res.status(403).json({ error: "Administrator access is required." });
    }
    next();
  } catch (error) {
    if (error instanceof errors.JWKSTimeout) {
      return res.status(503).json({ error: "The identity provider could not be reached. Please try again." });
    }
    if (error instanceof errors.JOSEError) {
      return res.status(401).json({ error: "Your session is invalid or has expired." });
    }
    next(error);
  }
}
