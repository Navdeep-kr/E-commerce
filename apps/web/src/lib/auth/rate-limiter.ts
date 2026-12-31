/**
 * Storefront Ops Auth Rate Limiter & Lockout Mechanism
 * Supports distributed Upstash Redis REST when configured, with automatic
 * process-local Map fallback for zero-setup single-node and test runs.
 */

import { db } from "@storefront-ops/db";
import { isRedisEnabled, upstashCommand } from "./redis.ts";

interface AttemptRecord {
  count: number;
  lockedUntil: number | null;
  firstAttemptAt: number;
}

interface QuotaRecord {
  count: number;
  resetAtMs: number;
}

const ATTEMPT_STORE = new Map<string, AttemptRecord>();
const QUOTA_STORE = new Map<string, QuotaRecord>();
const MAX_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const WINDOW_DURATION_MS = 10 * 60 * 1000;
const LOCKOUT_SECONDS = 15 * 60;
const WINDOW_SECONDS = 10 * 60;
const MAX_QUOTA_KEYS = 10000;

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp || "local";
}

export class RateLimiter {
  static consumeQuota(
    key: string,
    maxRequests: number,
    windowSeconds: number
  ): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
    const now = Date.now();
    const existing = QUOTA_STORE.get(key);
    if (!existing || now >= existing.resetAtMs) {
      if (QUOTA_STORE.size >= MAX_QUOTA_KEYS) {
        const oldestKey = QUOTA_STORE.keys().next().value;
        if (oldestKey) QUOTA_STORE.delete(oldestKey);
      }
      QUOTA_STORE.set(key, { count: 1, resetAtMs: now + windowSeconds * 1000 });
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - 1),
        retryAfterSeconds: windowSeconds,
      };
    }

    existing.count += 1;
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000));
    if (existing.count > maxRequests) {
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - existing.count),
      retryAfterSeconds,
    };
  }

  static async consumeQuotaAsync(
    key: string,
    maxRequests: number,
    windowSeconds: number
  ): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
    if (!isRedisEnabled()) {
      const pgQuota = await db.consumePostgresQuotaAsync(
        `quota:${key}`,
        maxRequests,
        windowSeconds
      );
      if (pgQuota) return pgQuota;
      return this.consumeQuota(key, maxRequests, windowSeconds);
    }
    try {
      const redisKey = `auth:quota:${key}`;
      const count = Number(await upstashCommand(["INCR", redisKey]));
      if (count === 1) {
        await upstashCommand(["EXPIRE", redisKey, windowSeconds]);
      }
      const ttl = Number(await upstashCommand(["TTL", redisKey]));
      const retryAfterSeconds = ttl > 0 ? ttl : windowSeconds;
      if (count > maxRequests) {
        return { allowed: false, remaining: 0, retryAfterSeconds };
      }
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - count),
        retryAfterSeconds,
      };
    } catch {
      return this.consumeQuota(key, maxRequests, windowSeconds);
    }
  }

  static resetQuota(key: string): void {
    QUOTA_STORE.delete(key);
  }
  static isLocked(key: string): { locked: boolean; remainingMinutes: number } {
    const record = ATTEMPT_STORE.get(key);
    if (!record || !record.lockedUntil) {
      return { locked: false, remainingMinutes: 0 };
    }

    const now = Date.now();
    if (now < record.lockedUntil) {
      const remainingMs = record.lockedUntil - now;
      return { locked: true, remainingMinutes: Math.ceil(remainingMs / (60 * 1000)) };
    }

    ATTEMPT_STORE.delete(key);
    return { locked: false, remainingMinutes: 0 };
  }

  static recordFailure(key: string): {
    locked: boolean;
    remainingAttempts: number;
    remainingMinutes: number;
  } {
    const now = Date.now();
    let record = ATTEMPT_STORE.get(key);

    if (!record || now - record.firstAttemptAt > WINDOW_DURATION_MS) {
      record = { count: 1, lockedUntil: null, firstAttemptAt: now };
      ATTEMPT_STORE.set(key, record);
      return { locked: false, remainingAttempts: MAX_ATTEMPTS - 1, remainingMinutes: 0 };
    }

    record.count += 1;

    if (record.count >= MAX_ATTEMPTS) {
      record.lockedUntil = now + LOCKOUT_DURATION_MS;
      return { locked: true, remainingAttempts: 0, remainingMinutes: 15 };
    }

    return {
      locked: false,
      remainingAttempts: Math.max(0, MAX_ATTEMPTS - record.count),
      remainingMinutes: 0,
    };
  }

  static reset(key: string): void {
    ATTEMPT_STORE.delete(key);
  }

  static async isLockedAsync(key: string): Promise<{ locked: boolean; remainingMinutes: number }> {
    if (!isRedisEnabled()) {
      const pgLock = await db.checkPostgresLockAsync(`lock:${key}`);
      if (pgLock) return pgLock;
      return this.isLocked(key);
    }
    try {
      const ttlResult = await upstashCommand(["TTL", `auth:lock:${key}`]);
      const ttlSeconds = Number(ttlResult || 0);
      if (ttlSeconds > 0) {
        return { locked: true, remainingMinutes: Math.ceil(ttlSeconds / 60) };
      }
      return { locked: false, remainingMinutes: 0 };
    } catch {
      return this.isLocked(key);
    }
  }

  static async recordFailureAsync(key: string): Promise<{
    locked: boolean;
    remainingAttempts: number;
    remainingMinutes: number;
  }> {
    if (!isRedisEnabled()) {
      const pgFail = await db.recordPostgresLockFailureAsync(
        `lock:${key}`,
        MAX_ATTEMPTS,
        WINDOW_SECONDS,
        LOCKOUT_SECONDS
      );
      if (pgFail) return pgFail;
      return this.recordFailure(key);
    }
    try {
      const count = Number(await upstashCommand(["INCR", `auth:fail:${key}`]));
      if (count === 1) {
        await upstashCommand(["EXPIRE", `auth:fail:${key}`, WINDOW_SECONDS]);
      }
      if (count >= MAX_ATTEMPTS) {
        await upstashCommand(["SET", `auth:lock:${key}`, "1", "EX", LOCKOUT_SECONDS]);
        return { locked: true, remainingAttempts: 0, remainingMinutes: 15 };
      }
      return {
        locked: false,
        remainingAttempts: Math.max(0, MAX_ATTEMPTS - count),
        remainingMinutes: 0,
      };
    } catch {
      return this.recordFailure(key);
    }
  }

  static async resetAsync(key: string): Promise<void> {
    this.reset(key);
    if (!isRedisEnabled()) {
      await db.resetPostgresLockAsync(`lock:${key}`);
      return;
    }
    try {
      await upstashCommand(["DEL", `auth:fail:${key}`, `auth:lock:${key}`]);
    } catch {
      // Fall back silently after local reset
    }
  }
}
