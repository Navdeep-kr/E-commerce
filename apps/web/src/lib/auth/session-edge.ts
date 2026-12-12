import type { UserRole } from "@storefront-ops/db";
import { isRedisEnabled, upstashCommand } from "./redis.ts";

export interface UserSession {
  userId: string;
  email: string;
  fullName: string;
  role: UserRole;
  organizationId: string;
  organizationSlug: string;
  organizationName: string;
  exp?: number;
  jti?: string;
}

export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export function isSessionExpired(session: Pick<UserSession, "exp">): boolean {
  return typeof session.exp === "number" && Math.floor(Date.now() / 1000) >= session.exp;
}

export const DEMO_USERS: Record<string, UserSession> = {
  admin: {
    userId: "30000000-0000-0000-0000-000000000001",
    email: "admin@acmecommerce.com",
    fullName: "Alex Mercer",
    role: "owner_admin",
    organizationId: "00000000-0000-0000-0000-000000000001",
    organizationSlug: "acme-commerce",
    organizationName: "Acme Commerce Labs",
  },
  manager: {
    userId: "30000000-0000-0000-0000-000000000002",
    email: "manager@acmecommerce.com",
    fullName: "Morgan Blake",
    role: "manager",
    organizationId: "00000000-0000-0000-0000-000000000001",
    organizationSlug: "acme-commerce",
    organizationName: "Acme Commerce Labs",
  },
  fulfillment: {
    userId: "30000000-0000-0000-0000-000000000003",
    email: "warehouse@acmecommerce.com",
    fullName: "Sam Rivera",
    role: "fulfillment",
    organizationId: "00000000-0000-0000-0000-000000000001",
    organizationSlug: "acme-commerce",
    organizationName: "Acme Commerce Labs",
  },
  purchasing: {
    userId: "30000000-0000-0000-0000-000000000004",
    email: "purchasing@acmecommerce.com",
    fullName: "Dana Vance",
    role: "purchasing",
    organizationId: "00000000-0000-0000-0000-000000000001",
    organizationSlug: "acme-commerce",
    organizationName: "Acme Commerce Labs",
  },
  marketing: {
    userId: "30000000-0000-0000-0000-000000000005",
    email: "marketing@acmecommerce.com",
    fullName: "Riley Hayes",
    role: "marketing",
    organizationId: "00000000-0000-0000-0000-000000000001",
    organizationSlug: "acme-commerce",
    organizationName: "Acme Commerce Labs",
  },
  support: {
    userId: "30000000-0000-0000-0000-000000000006",
    email: "support@acmecommerce.com",
    fullName: "Taylor Chen",
    role: "support",
    organizationId: "00000000-0000-0000-0000-000000000001",
    organizationSlug: "acme-commerce",
    organizationName: "Acme Commerce Labs",
  },
  finance: {
    userId: "30000000-0000-0000-0000-000000000007",
    email: "finance@acmecommerce.com",
    fullName: "Jordan Bell",
    role: "finance",
    organizationId: "00000000-0000-0000-0000-000000000001",
    organizationSlug: "acme-commerce",
    organizationName: "Acme Commerce Labs",
  },
  viewer: {
    userId: "30000000-0000-0000-0000-000000000008",
    email: "viewer@acmecommerce.com",
    fullName: "Chris Evans",
    role: "viewer",
    organizationId: "00000000-0000-0000-0000-000000000001",
    organizationSlug: "acme-commerce",
    organizationName: "Acme Commerce Labs",
  },
};

export const SESSION_COOKIE_NAME = "storefront_session";

const DEV_FALLBACK_SECRET = "storefront-ops-dev-only-salt-key-928173618471";
let warnedMissingSecret = false;

export function getAuthSecret(): string {
  const configured = process.env.AUTH_SECRET || process.env.SESSION_SECRET;
  if (configured && configured.length >= 16) {
    return configured;
  }
  const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";
  const allowDevFallback = process.env.ALLOW_INSECURE_DEV_SECRET === "true";
  if (process.env.NODE_ENV === "production" && !isBuildPhase && !allowDevFallback) {
    throw new Error(
      "[SECURITY] AUTH_SECRET or SESSION_SECRET (>= 16 chars) must be configured in production."
    );
  }
  if (process.env.NODE_ENV === "production" && !warnedMissingSecret) {
    warnedMissingSecret = true;
    console.error(
      "[SECURITY WARNING] AUTH_SECRET or SESSION_SECRET is not configured in production. Set a strong 32+ char secret in your deployment environment."
    );
  }
  return DEV_FALLBACK_SECRET;
}

export function isDemoModeEnabled(): boolean {
  return (
    process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_ENABLE_DEMO_LOGIN === "true"
  );
}

export function isPlatformAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const clean = email.toLowerCase().trim();
  const configuredAdmins = (process.env.PLATFORM_ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (configuredAdmins.includes(clean)) {
    return true;
  }
  return process.env.NODE_ENV !== "production" && clean === "admin@acmecommerce.com";
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeBase64ToUtf8(input: string, isBase64Url: boolean): string {
  const normalized = isBase64Url ? input.replace(/-/g, "+").replace(/_/g, "/") : input;
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

async function computeWebCryptoHmac(payload: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return bytesToBase64Url(new Uint8Array(signature));
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

/**
 * Universal async verification compatible with Next.js Edge Runtime (middleware).
 */
export async function verifySessionToken(token: string | undefined): Promise<UserSession | null> {
  if (!token) return null;
  try {
    if (process.env.NODE_ENV !== "production" && DEMO_USERS[token]) {
      return DEMO_USERS[token];
    }

    const parts = token.split(".");
    if (parts.length === 2) {
      const [payloadBase64, signature] = parts;
      const expectedSignature = await computeWebCryptoHmac(payloadBase64, getAuthSecret());

      if (!constantTimeEqual(signature, expectedSignature)) {
        return null;
      }

      const decoded = JSON.parse(decodeBase64ToUtf8(payloadBase64, true)) as UserSession;
      if (isSessionExpired(decoded)) {
        return null;
      }
      if (decoded.jti && isRedisEnabled()) {
        try {
          const revoked = await upstashCommand(["GET", `auth:revoked:${decoded.jti}`]);
          if (revoked) {
            return null;
          }
        } catch {
          // Allow API layer DB check if Edge Redis lookup experiences transient outage
        }
      }
      return decoded;
    }

    if (process.env.NODE_ENV !== "production") {
      const decoded = JSON.parse(decodeBase64ToUtf8(token, false));
      return decoded as UserSession;
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Determine whether a session cookie should set the Secure attribute based on request protocol.
 */
export function shouldUseSecureCookie(request?: Request): boolean {
  if (process.env.FORCE_INSECURE_COOKIES === "true") {
    return false;
  }
  if (request) {
    const forwardedProto = request.headers.get("x-forwarded-proto");
    if (forwardedProto) {
      const primaryProto = forwardedProto.split(",")[0]?.trim().toLowerCase();
      return primaryProto === "https";
    }
    try {
      return new URL(request.url).protocol === "https:";
    } catch {
      return process.env.NODE_ENV === "production";
    }
  }
  return process.env.NODE_ENV === "production";
}
