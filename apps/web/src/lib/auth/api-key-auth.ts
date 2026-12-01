import { NextResponse } from 'next/server';
import { ApiKeyService, type ApiKeyRecord, type ApiScope } from '@storefront-ops/core';
import { db } from '@storefront-ops/db';

/**
 * Authenticate an inbound Public REST API v1 request against persisted, non-revoked API keys.
 */
export function authenticatePublicApiKey(request: Request, requiredScope: ApiScope) {
  const authHeader = request.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return {
      authenticated: false as const,
      response: NextResponse.json(
        { error: 'Missing or malformed Authorization header. Expected: "Bearer sf_live_..."' },
        { status: 401 }
      ),
    };
  }

  const rawKey = authHeader.replace('Bearer ', '').trim();
  const stored = db.authenticateApiKey(rawKey);
  if (!stored) {
    return {
      authenticated: false as const,
      response: NextResponse.json(
        { error: 'Invalid or revoked API key.' },
        { status: 401 }
      ),
    };
  }

  const record: ApiKeyRecord = {
    id: stored.id,
    name: stored.name,
    keyPrefix: stored.key_prefix,
    hashedKey: stored.hashed_key,
    preview: stored.preview,
    scopes: stored.scopes as ApiScope[],
    rateLimitPerMin: stored.rate_limit_per_min,
    createdAtIso: stored.created_at,
    lastUsedAtIso: stored.last_used_at,
  };

  const verify = ApiKeyService.verifyKey(rawKey, record, requiredScope);
  if (!verify.authorized) {
    return {
      authenticated: false as const,
      response: NextResponse.json({ error: verify.error }, { status: 403 }),
    };
  }

  const rateLimit = ApiKeyService.checkRateLimit(record.id, record.rateLimitPerMin);
  if (!rateLimit.allowed) {
    return {
      authenticated: false as const,
      response: NextResponse.json(
        { error: 'Rate limit exceeded. Too many requests.' },
        {
          status: 429,
          headers: {
            'X-RateLimit-Limit': String(rateLimit.limit),
            'X-RateLimit-Remaining': '0',
            'X-RateLimit-Reset': String(rateLimit.resetUnixSeconds),
          },
        }
      ),
    };
  }

  return {
    authenticated: true as const,
    organizationId: stored.organization_id,
    keyRecord: record,
    rateLimit,
  };
}
