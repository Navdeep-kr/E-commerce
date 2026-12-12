import nodeCrypto from "node:crypto";
import { db } from "@storefront-ops/db";
import { isRedisEnabled, upstashCommand } from "./redis.ts";
import {
  DEMO_USERS,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  getAuthSecret,
  isDemoModeEnabled,
  isPlatformAdminEmail,
  isSessionExpired,
  shouldUseSecureCookie,
  verifySessionToken,
  type UserSession,
} from "./session-edge.ts";

export {
  DEMO_USERS,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  getAuthSecret,
  isDemoModeEnabled,
  isPlatformAdminEmail,
  isSessionExpired,
  shouldUseSecureCookie,
  verifySessionToken,
  type UserSession,
};

const REVOKED_JTIS = new Set<string>();
const CONSUMED_OAUTH_NONCES = new Set<string>();
const MAX_TRACKED_TOKENS = 10000;

function trackBounded(set: Set<string>, value: string): void {
  set.add(value);
  if (set.size > MAX_TRACKED_TOKENS) {
    const oldest = set.values().next().value;
    if (oldest) set.delete(oldest);
  }
}

/**
 * Revoke a signed session token by its jti so subsequent API calls reject it.
 */
export function revokeSessionToken(token: string | undefined): void {
  const session = parseSessionToken(token);
  if (session?.jti) {
    trackBounded(REVOKED_JTIS, session.jti);
    const expiresAtMs =
      typeof session.exp === "number"
        ? session.exp * 1000
        : Date.now() + SESSION_TTL_SECONDS * 1000;
    db.revokeTokenJti(session.jti, expiresAtMs);
  }
}

/**
 * Multi-instance async token revocation persisting to DB snapshot, Postgres, and Upstash Redis.
 */
export async function revokeSessionTokenAsync(token: string | undefined): Promise<void> {
  const session = parseSessionToken(token);
  if (!session?.jti) return;
  trackBounded(REVOKED_JTIS, session.jti);
  const expiresAtMs =
    typeof session.exp === "number" ? session.exp * 1000 : Date.now() + SESSION_TTL_SECONDS * 1000;
  await db.revokeTokenJtiAsync(session.jti, expiresAtMs);
  if (isRedisEnabled()) {
    const ttlSeconds = Math.max(1, Math.ceil((expiresAtMs - Date.now()) / 1000));
    await upstashCommand(["SET", `auth:revoked:${session.jti}`, "1", "EX", ttlSeconds]).catch(
      () => null
    );
  }
}

/**
 * Multi-instance async session verification checking Redis and Postgres revocation stores.
 */
export async function parseSessionTokenAsync(
  token: string | undefined
): Promise<UserSession | null> {
  const session = parseSessionToken(token);
  if (!session) return null;
  if (session.jti) {
    if (isRedisEnabled()) {
      try {
        const revoked = await upstashCommand(["GET", `auth:revoked:${session.jti}`]);
        if (revoked) {
          trackBounded(REVOKED_JTIS, session.jti);
          return null;
        }
      } catch {
        // Fall through to Postgres/file check
      }
    }
    if (await db.isTokenJtiRevokedAsync(session.jti)) {
      trackBounded(REVOKED_JTIS, session.jti);
      return null;
    }
  }
  return session;
}

/**
 * Encode session token with cryptographic HMAC-SHA256 signature, unique jti, and exp claim.
 */
export function encodeSessionToken(session: UserSession): string {
  const enriched: UserSession = {
    ...session,
    jti: session.jti || nodeCrypto.randomUUID(),
    exp: session.exp ?? Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const payloadBase64 = Buffer.from(JSON.stringify(enriched), "utf8").toString("base64url");
  const signature = nodeCrypto
    .createHmac("sha256", getAuthSecret())
    .update(payloadBase64)
    .digest("base64url");
  return `${payloadBase64}.${signature}`;
}

/**
 * Decode session token and verify cryptographic HMAC-SHA256 signature, expiry, and revocation.
 */
export function parseSessionToken(token: string | undefined): UserSession | null {
  if (!token) return null;
  try {
    if (process.env.NODE_ENV !== "production" && DEMO_USERS[token]) {
      return DEMO_USERS[token];
    }

    const parts = token.split(".");
    if (parts.length === 2) {
      const [payloadBase64, signature] = parts;
      const expectedSignature = nodeCrypto
        .createHmac("sha256", getAuthSecret())
        .update(payloadBase64)
        .digest("base64url");

      if (!expectedSignature || signature.length !== expectedSignature.length) {
        return null;
      }

      if (!nodeCrypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature))) {
        return null;
      }

      const decoded = JSON.parse(
        Buffer.from(payloadBase64, "base64url").toString("utf8")
      ) as UserSession;
      if (isSessionExpired(decoded)) {
        return null;
      }
      if (decoded.jti && (REVOKED_JTIS.has(decoded.jti) || db.isTokenJtiRevoked(decoded.jti))) {
        return null;
      }
      return decoded;
    }

    if (process.env.NODE_ENV !== "production") {
      const decoded = JSON.parse(Buffer.from(token, "base64").toString("utf8")) as UserSession;
      if (isSessionExpired(decoded)) {
        return null;
      }
      return decoded;
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Sign an OAuth state payload with HMAC-SHA256, issuedAt timestamp, and nonce.
 */
export function signOAuthState(payload: Record<string, unknown>): string {
  const enriched = {
    nonce: nodeCrypto.randomBytes(16).toString("hex"),
    issuedAt: Date.now(),
    ...payload,
  };
  const payloadBase64 = Buffer.from(JSON.stringify(enriched), "utf8").toString("base64url");
  const signature = nodeCrypto
    .createHmac("sha256", getAuthSecret())
    .update(`oauth:${payloadBase64}`)
    .digest("base64url");
  return `${payloadBase64}.${signature}`;
}

export interface VerifyOAuthStateOptions {
  maxAgeMs?: number;
  consumeNonce?: boolean;
}

/**
 * Verify a signed OAuth state token, enforce TTL, and optionally reject replayed nonces.
 */
export function verifyOAuthState<T = Record<string, unknown>>(
  state: string | null,
  options: VerifyOAuthStateOptions = {}
): T | null {
  if (!state) return null;
  const maxAgeMs = options.maxAgeMs ?? 10 * 60 * 1000;
  try {
    const parts = state.split(".");
    if (parts.length !== 2) return null;
    const [payloadBase64, signature] = parts;
    const expectedSignature = nodeCrypto
      .createHmac("sha256", getAuthSecret())
      .update(`oauth:${payloadBase64}`)
      .digest("base64url");

    if (!expectedSignature || signature.length !== expectedSignature.length) {
      return null;
    }
    if (!nodeCrypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature))) {
      return null;
    }

    const decoded = JSON.parse(Buffer.from(payloadBase64, "base64url").toString("utf8")) as Record<
      string,
      unknown
    >;
    if (typeof decoded.issuedAt === "number" && Date.now() - decoded.issuedAt > maxAgeMs) {
      return null;
    }
    if (options.consumeNonce && typeof decoded.nonce === "string") {
      if (CONSUMED_OAUTH_NONCES.has(decoded.nonce)) {
        return null;
      }
      const expiresAtMs =
        typeof decoded.issuedAt === "number" ? decoded.issuedAt + maxAgeMs : Date.now() + maxAgeMs;
      if (!db.consumeOAuthNonce(decoded.nonce, expiresAtMs)) {
        return null;
      }
      trackBounded(CONSUMED_OAUTH_NONCES, decoded.nonce);
    }

    return decoded as T;
  } catch {
    return null;
  }
}

/**
 * Multi-instance async OAuth state verification with Postgres and Redis replay checks.
 */
export async function verifyOAuthStateAsync<T = Record<string, unknown>>(
  state: string | null,
  options: VerifyOAuthStateOptions = {}
): Promise<T | null> {
  const verified = verifyOAuthState<T>(state, { ...options, consumeNonce: false });
  if (!verified) return null;
  const record = verified as Record<string, unknown>;
  if (options.consumeNonce && typeof record.nonce === "string") {
    const maxAgeMs = options.maxAgeMs ?? 10 * 60 * 1000;
    const expiresAtMs =
      typeof record.issuedAt === "number" ? record.issuedAt + maxAgeMs : Date.now() + maxAgeMs;
    if (isRedisEnabled()) {
      try {
        const ttlSeconds = Math.max(1, Math.ceil((expiresAtMs - Date.now()) / 1000));
        const res = await upstashCommand([
          "SET",
          `auth:oauth_nonce:${record.nonce}`,
          "1",
          "NX",
          "EX",
          ttlSeconds,
        ]);
        if (res !== "OK") {
          trackBounded(CONSUMED_OAUTH_NONCES, record.nonce);
          return null;
        }
      } catch {
        // Fall through to Postgres/file check
      }
    }
    if (CONSUMED_OAUTH_NONCES.has(record.nonce)) {
      return null;
    }
    if (!(await db.consumeOAuthNonceAsync(record.nonce, expiresAtMs))) {
      trackBounded(CONSUMED_OAUTH_NONCES, record.nonce);
      return null;
    }
    trackBounded(CONSUMED_OAUTH_NONCES, record.nonce);
  }
  return verified;
}
