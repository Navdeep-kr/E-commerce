import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { db } from "../../../../../packages/db/src/index.ts";
import {
  requireUser,
  requireOrg,
  requirePermission,
  checkPermission,
  AuthorizationError,
} from "./guards.ts";
import {
  DEMO_USERS,
  encodeSessionToken,
  getAuthSecret,
  parseSessionToken,
  parseSessionTokenAsync,
  revokeSessionToken,
  revokeSessionTokenAsync,
  shouldUseSecureCookie,
  signOAuthState,
  verifyOAuthState,
  verifyOAuthStateAsync,
  verifySessionToken,
  type UserSession,
} from "./session.ts";
import { RateLimiter, getClientIp } from "./rate-limiter.ts";
import { validateServerEnv } from "../../env.ts";

describe("Auth Guards & Server RBAC Matrix (Step 4)", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "storefront-auth-guards-"));
  before(() => {
    db.retargetPath(path.join(tempDir, "auth-guards-db.json"));
  });
  after(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });
  it("throws 401 Unauthorized when session is missing", () => {
    assert.throws(
      () => requireUser(null),
      (err: unknown) => {
        const error = err as AuthorizationError;
        return error.statusCode === 401 && error.message.includes("Authentication required");
      }
    );
  });

  it("validates user membership against target organization slug", () => {
    const admin = DEMO_USERS.admin;
    // Matches org
    const user = requireOrg(admin, "acme-commerce");
    assert.equal(user.email, admin.email);

    // Mismatched org throws 403
    assert.throws(
      () => requireOrg(admin, "other-store"),
      (err: unknown) => {
        const error = err as AuthorizationError;
        return error.statusCode === 403 && error.message.includes("not a member");
      }
    );
  });

  it("proves Exit Check: Support role CANNOT open or mutate Finance", () => {
    const supportUser = DEMO_USERS.support;
    assert.equal(checkPermission(supportUser.role, "finance", "view"), false);
    assert.equal(checkPermission(supportUser.role, "finance", "edit"), false);

    assert.throws(
      () => requirePermission(supportUser, "finance", "view"),
      /Permission denied: Role 'support' is not authorized to 'view' on 'finance'/
    );
  });

  it("proves Exit Check: Fulfillment role CANNOT access Finance or Marketing", () => {
    const warehouseUser = DEMO_USERS.fulfillment;
    assert.equal(checkPermission(warehouseUser.role, "finance", "view"), false);
    assert.equal(checkPermission(warehouseUser.role, "marketing", "view"), false);

    // Can access orders and fulfillment
    assert.equal(checkPermission(warehouseUser.role, "orders", "view"), true);
    assert.equal(checkPermission(warehouseUser.role, "fulfillment", "view"), true);
  });

  it("proves Finance role has full access to finance module", () => {
    const financeUser = DEMO_USERS.finance;
    assert.equal(checkPermission(financeUser.role, "finance", "view"), true);
    assert.equal(checkPermission(financeUser.role, "finance", "approve"), true);
    // Read-only on orders
    assert.equal(checkPermission(financeUser.role, "orders", "view"), true);
    assert.equal(checkPermission(financeUser.role, "orders", "edit"), false);
  });

  it("enforces that Viewer is strictly read-only", () => {
    const viewer = DEMO_USERS.viewer;
    assert.equal(checkPermission(viewer.role, "orders", "view"), true);
    assert.equal(checkPermission(viewer.role, "orders", "create"), false);
    assert.equal(checkPermission(viewer.role, "inventory", "edit"), false);
    assert.equal(checkPermission(viewer.role, "finance", "view"), false);
  });

  it("enforces Owner/Admin has unrestricted access", () => {
    const admin = DEMO_USERS.admin;
    assert.equal(checkPermission(admin.role, "finance", "edit"), true);
    assert.equal(checkPermission(admin.role, "settings", "create"), true);
    assert.equal(checkPermission(admin.role, "integrations", "delete"), true);
  });

  it("locks out account after 5 consecutive failed login attempts", () => {
    const testKey = "test-lockout@example.com";
    RateLimiter.reset(testKey);

    // 4 failed attempts
    for (let i = 1; i <= 4; i++) {
      const res = RateLimiter.recordFailure(testKey);
      assert.equal(res.locked, false);
      assert.equal(res.remainingAttempts, 5 - i);
    }

    // 5th failed attempt triggers lockout
    const fifth = RateLimiter.recordFailure(testKey);
    assert.equal(fifth.locked, true);
    assert.equal(fifth.remainingAttempts, 0);

    // Next check verifies locked state
    const status = RateLimiter.isLocked(testKey);
    assert.equal(status.locked, true);
    assert.ok(status.remainingMinutes > 0);

    // Reset unlocks
    RateLimiter.reset(testKey);
    assert.equal(RateLimiter.isLocked(testKey).locked, false);
  });

  it("proves Exit Check: Cryptographic Session Token Signing & Tamper Resistance", () => {
    const viewerSession: UserSession = DEMO_USERS.viewer;

    // 1. Generate authentic signed token
    const signedToken = encodeSessionToken(viewerSession);
    assert.ok(signedToken.includes("."), "Signed token must contain a signature separator dot");

    // 2. Verified decoding
    const decoded = parseSessionToken(signedToken);
    assert.ok(decoded);
    assert.equal(decoded.userId, viewerSession.userId);
    assert.equal(decoded.role, "viewer");

    // 3. Reject tampered payload (privilege escalation attempt)
    const [payloadBase64, signature] = signedToken.split(".");
    const rawPayload = JSON.parse(Buffer.from(payloadBase64, "base64url").toString("utf8"));
    rawPayload.role = "owner_admin"; // Hostile escalation attempt
    const tamperedPayloadBase64 = Buffer.from(JSON.stringify(rawPayload)).toString("base64url");
    const tamperedToken = `${tamperedPayloadBase64}.${signature}`;

    const rejected = parseSessionToken(tamperedToken);
    assert.equal(rejected, null, "Tampered token must be rejected immediately");

    // 4. Reject corrupted or forged signature
    const badSigToken = `${payloadBase64}.invalid_forged_signature_hex_12345`;
    const rejectedSig = parseSessionToken(badSigToken);
    assert.equal(rejectedSig, null, "Forged signature must be rejected immediately");
  });

  it("sets Secure cookie attribute only for HTTPS requests", () => {
    const httpReq = new Request("http://localhost:3000/api/auth/login", { method: "POST" });
    assert.equal(shouldUseSecureCookie(httpReq), false);

    const lanHttpReq = new Request("http://192.168.1.74:3000/api/auth/login", { method: "POST" });
    assert.equal(shouldUseSecureCookie(lanHttpReq), false);

    const httpsReq = new Request("https://app.storefrontops.com/api/auth/login", {
      method: "POST",
    });
    assert.equal(shouldUseSecureCookie(httpsReq), true);

    const proxiedHttpsReq = new Request("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: { "x-forwarded-proto": "https, http" },
    });
    assert.equal(shouldUseSecureCookie(proxiedHttpsReq), true);
  });

  it("verifies signed tokens in Edge Web Crypto runtime and signs/verifies OAuth state", async () => {
    const token = encodeSessionToken(DEMO_USERS.admin);
    const verified = await verifySessionToken(token);
    assert.ok(verified);
    assert.equal(verified.email, DEMO_USERS.admin.email);

    const state = signOAuthState({ orgSlug: "acme-commerce", nonce: "abc123" });
    const decoded = verifyOAuthState<{ orgSlug: string; nonce: string }>(state);
    assert.equal(decoded?.orgSlug, "acme-commerce");
    assert.equal(decoded?.nonce, "abc123");
    assert.equal(verifyOAuthState(`${state}tampered`), null);

    // Reject expired session tokens and revoked jti tokens
    const expiredToken = encodeSessionToken({
      ...DEMO_USERS.viewer,
      exp: Math.floor(Date.now() / 1000) - 60,
    });
    assert.equal(parseSessionToken(expiredToken), null);
    assert.equal(await verifySessionToken(expiredToken), null);

    const activeToken = encodeSessionToken(DEMO_USERS.viewer);
    assert.ok(parseSessionToken(activeToken));
    revokeSessionToken(activeToken);
    assert.equal(parseSessionToken(activeToken), null);

    // Reject expired or replayed OAuth states
    const expiredState = signOAuthState({
      orgSlug: "acme-commerce",
      issuedAt: Date.now() - 20 * 60 * 1000,
    });
    assert.equal(verifyOAuthState(expiredState, { maxAgeMs: 10 * 60 * 1000 }), null);

    const singleUseState = signOAuthState({ orgSlug: "acme-commerce" });
    assert.ok(verifyOAuthState(singleUseState, { consumeNonce: true }));
    assert.equal(verifyOAuthState(singleUseState, { consumeNonce: true }), null);
  });

  it("enforces fail-closed AUTH_SECRET in production when unconfigured", () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevAuthSecret = process.env.AUTH_SECRET;
    const prevSessionSecret = process.env.SESSION_SECRET;
    const prevAllowFallback = process.env.ALLOW_INSECURE_DEV_SECRET;

    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      delete process.env.AUTH_SECRET;
      delete process.env.SESSION_SECRET;
      delete process.env.ALLOW_INSECURE_DEV_SECRET;

      assert.throws(() => getAuthSecret(), /AUTH_SECRET or SESSION_SECRET/);

      process.env.AUTH_SECRET = "prod-secret-key-at-least-32-chars-long";
      assert.equal(getAuthSecret(), "prod-secret-key-at-least-32-chars-long");
    } finally {
      if (prevNodeEnv === undefined) {
        delete (process.env as Record<string, string | undefined>).NODE_ENV;
      } else {
        (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
      }
      if (prevAuthSecret === undefined) delete process.env.AUTH_SECRET;
      else process.env.AUTH_SECRET = prevAuthSecret;
      if (prevSessionSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prevSessionSecret;
      if (prevAllowFallback === undefined) delete process.env.ALLOW_INSECURE_DEV_SECRET;
      else process.env.ALLOW_INSECURE_DEV_SECRET = prevAllowFallback;
    }
  });

  it("persists async token revocation, OAuth nonce consumption, and auth route quota throttling", async () => {
    const token = encodeSessionToken(DEMO_USERS.manager);
    assert.ok(await parseSessionTokenAsync(token));
    await revokeSessionTokenAsync(token);
    assert.equal(await parseSessionTokenAsync(token), null);

    const state = signOAuthState({ orgSlug: "acme-commerce" });
    assert.ok(await verifyOAuthStateAsync(state, { consumeNonce: true }));
    assert.equal(await verifyOAuthStateAsync(state, { consumeNonce: true }), null);

    const quotaKey = `signup:test-${Date.now()}`;
    RateLimiter.resetQuota(quotaKey);
    assert.equal((await RateLimiter.consumeQuotaAsync(quotaKey, 2, 60)).allowed, true);
    assert.equal((await RateLimiter.consumeQuotaAsync(quotaKey, 2, 60)).allowed, true);
    const blocked = await RateLimiter.consumeQuotaAsync(quotaKey, 2, 60);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSeconds >= 1);

    const req = new Request("http://localhost:3000/api/auth/signup", {
      headers: { "x-forwarded-for": "203.0.113.42, 10.0.0.1" },
    });
    assert.equal(getClientIp(req), "203.0.113.42");
  });

  it("checks Redis revocation at the Edge in verifySessionToken when Upstash is configured", async () => {
    const prevUrl = process.env.UPSTASH_REDIS_REST_URL;
    const prevToken = process.env.UPSTASH_REDIS_REST_TOKEN;
    const origFetch = globalThis.fetch;

    const revokedSet = new Set<string>();
    const token = encodeSessionToken(DEMO_USERS.support);
    const parsed = parseSessionToken(token);
    assert.ok(parsed?.jti);

    try {
      process.env.UPSTASH_REDIS_REST_URL = "https://mock-upstash.example.com";
      process.env.UPSTASH_REDIS_REST_TOKEN = "mock-token-123";
      globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body || "[]")) as Array<string | number>;
        if (body[0] === "GET") {
          const key = String(body[1] || "");
          return new Response(JSON.stringify({ result: revokedSet.has(key) ? "1" : null }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ result: "OK" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }) as typeof fetch;

      assert.ok(await verifySessionToken(token));
      revokedSet.add(`auth:revoked:${parsed.jti}`);
      assert.equal(await verifySessionToken(token), null);
    } finally {
      globalThis.fetch = origFetch;
      if (prevUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
      else process.env.UPSTASH_REDIS_REST_URL = prevUrl;
      if (prevToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
      else process.env.UPSTASH_REDIS_REST_TOKEN = prevToken;
    }
  });

  it("validates production secrets and Redis pair completeness in validateServerEnv", () => {
    const missingProdSecret = validateServerEnv({ NODE_ENV: "production" });
    assert.equal(missingProdSecret.valid, false);
    assert.ok(missingProdSecret.errors.some((e) => e.includes("AUTH_SECRET")));

    const incompleteRedis = validateServerEnv({
      NODE_ENV: "production",
      AUTH_SECRET: "strong-production-secret-32-chars",
      UPSTASH_REDIS_REST_URL: "https://redis.example.com",
    });
    assert.equal(incompleteRedis.valid, false);
    assert.ok(incompleteRedis.errors.some((e) => e.includes("UPSTASH_REDIS_REST_TOKEN")));

    const validProd = validateServerEnv({
      NODE_ENV: "production",
      AUTH_SECRET: "strong-production-secret-32-chars",
      UPSTASH_REDIS_REST_URL: "https://redis.example.com",
      UPSTASH_REDIS_REST_TOKEN: "redis-token-abc",
      DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/app",
    });
    assert.equal(validProd.valid, true);
    assert.equal(validProd.errors.length, 0);
  });
});
