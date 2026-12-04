import crypto from "crypto";

function getSecret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET is not configured");
  return s;
}

function b64uEncode(buf: Buffer | string): string {
  return Buffer.from(buf).toString("base64url");
}

function b64uDecode(s: string): Buffer {
  return Buffer.from(s, "base64url");
}

export type MobileJwtPayload = {
  uid: string;
  role: string;
  iat: number;
  exp: number;
};

const THIRTY_DAYS_SEC = 30 * 24 * 60 * 60;

/** Signs an HS256 JWT for mobile API authentication. */
export function signMobileJwt(uid: string, role: string, ttlSec = THIRTY_DAYS_SEC): { token: string; expiresIn: number } {
  const now = Math.floor(Date.now() / 1000);
  const header = b64uEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64uEncode(JSON.stringify({ uid, role, iat: now, exp: now + ttlSec }));
  const signingInput = `${header}.${payload}`;
  const sig = crypto.createHmac("sha256", getSecret()).update(signingInput).digest("base64url");
  return { token: `${signingInput}.${sig}`, expiresIn: ttlSec };
}

/** Verifies an HS256 mobile JWT; returns null if invalid or expired. */
export function verifyMobileJwt(token: string): MobileJwtPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [header, payload, sig] = parts;
    const expected = crypto.createHmac("sha256", getSecret()).update(`${header}.${payload}`).digest();
    const actual = b64uDecode(sig);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;
    const parsed = JSON.parse(b64uDecode(payload).toString("utf8")) as MobileJwtPayload;
    if (!parsed.uid || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

type Jwk = crypto.webcrypto.JsonWebKey & { kid?: string };
const jwksCache = new Map<string, { keys: Jwk[]; fetchedAt: number }>();

async function fetchJwks(uri: string, forceRefresh = false): Promise<Jwk[]> {
  const cached = jwksCache.get(uri);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < 3_600_000) return cached.keys;
  const res = await fetch(uri);
  if (!res.ok) throw new Error(`Failed to fetch JWKS (${res.status})`);
  const json = (await res.json()) as { keys?: Jwk[] };
  const keys = json.keys ?? [];
  jwksCache.set(uri, { keys, fetchedAt: Date.now() });
  return keys;
}

export type VerifiedOidcProfile = {
  email: string;
  name: string | null;
};

/** Verifies an RS256 OIDC ID token from Microsoft Entra ID or Google against provider JWKS. */
export async function verifyOidcIdToken(
  provider: "microsoft-entra-id" | "google",
  idToken: string,
): Promise<VerifiedOidcProfile> {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("Invalid ID token format.");
  const [rawHeader, rawPayload, rawSig] = parts;
  const header = JSON.parse(b64uDecode(rawHeader).toString("utf8")) as { alg?: string; kid?: string };
  const payload = JSON.parse(b64uDecode(rawPayload).toString("utf8")) as Record<string, unknown>;

  if (header.alg !== "RS256" || !header.kid) throw new Error("Unsupported ID token algorithm.");
  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp < now - 60) throw new Error("ID token has expired.");
  if (typeof payload.nbf === "number" && payload.nbf > now + 60) throw new Error("ID token is not active yet.");

  let jwksUri: string;
  if (provider === "microsoft-entra-id") {
    const clientId = process.env.AUTH_MICROSOFT_ENTRA_ID_ID;
    if (!clientId || payload.aud !== clientId) throw new Error("Invalid token audience.");
    const iss = String(payload.iss ?? "");
    const tid = String(payload.tid ?? "");
    if (!iss.startsWith("https://login.microsoftonline.com/") || !tid) throw new Error("Invalid Microsoft token issuer.");
    const configuredIssuer = process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER ?? "";
    const tenantMatch = configuredIssuer.match(/microsoftonline\.com\/([^/]+)\/v2\.0/i);
    const configuredTenant = tenantMatch?.[1]?.toLowerCase();
    if (configuredTenant && !["common", "organizations", "consumers"].includes(configuredTenant) && tid.toLowerCase() !== configuredTenant) {
      throw new Error("Token tenant does not match configured organization.");
    }
    jwksUri = `https://login.microsoftonline.com/${encodeURIComponent(tid)}/discovery/v2.0/keys`;
  } else {
    const clientId = process.env.AUTH_GOOGLE_ID;
    if (!clientId || payload.aud !== clientId) throw new Error("Invalid Google token audience.");
    const iss = String(payload.iss ?? "");
    if (iss !== "https://accounts.google.com" && iss !== "accounts.google.com") throw new Error("Invalid Google token issuer.");
    jwksUri = "https://www.googleapis.com/oauth2/v3/certs";
  }

  let keys = await fetchJwks(jwksUri);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    keys = await fetchJwks(jwksUri, true);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) throw new Error("Signing key not found.");

  const pubKey = crypto.createPublicKey({ key: jwk, format: "jwk" });
  const ok = crypto.verify("RSA-SHA256", Buffer.from(`${rawHeader}.${rawPayload}`), pubKey, b64uDecode(rawSig));
  if (!ok) throw new Error("Invalid ID token signature.");

  const email = String(payload.email ?? payload.preferred_username ?? payload.upn ?? "").trim();
  if (!email) throw new Error("ID token does not contain an email address.");
  const name = typeof payload.name === "string" && payload.name.trim() ? payload.name.trim() : null;
  return { email, name };
}
