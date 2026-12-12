import { NextResponse } from "next/server";
import { RateLimiter, getClientIp } from "@/lib/auth/rate-limiter";

/**
 * Check request quota and return a standardized 429 response when exceeded.
 */
export async function enforceRateLimit(
  request: Request,
  bucket: string,
  maxRequests: number,
  windowSeconds: number,
  message = "Too many requests. Please try again later.",
  keySuffix?: string
): Promise<NextResponse | null> {
  const identity = keySuffix ?? getClientIp(request);
  const quota = await RateLimiter.consumeQuotaAsync(
    `${bucket}:${identity}`,
    maxRequests,
    windowSeconds
  );
  if (!quota.allowed) {
    return NextResponse.json(
      { error: message },
      { status: 429, headers: { "Retry-After": String(quota.retryAfterSeconds) } }
    );
  }
  return null;
}
