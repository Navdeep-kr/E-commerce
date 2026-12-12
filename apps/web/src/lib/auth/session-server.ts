import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@storefront-ops/db";
import {
  SESSION_COOKIE_NAME,
  encodeSessionToken,
  parseSessionTokenAsync,
  shouldUseSecureCookie,
  type UserSession,
} from "./session";
import {
  AuthorizationError,
  requirePermission,
  requireUser,
  type ActionType,
  type OpsModule,
} from "./guards";

/**
 * Read and verify the authenticated user session from Next.js request cookies.
 */
export async function getServerSession(): Promise<UserSession | null> {
  if (db.isPostgresConfigured()) {
    await db.hydrateFromPostgresAsync();
  }
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return parseSessionTokenAsync(token);
}

/**
 * Require a verified user session and optional RBAC module/action permission for an API handler.
 */
export async function requireApiSession(
  module?: OpsModule,
  action: ActionType = "view"
): Promise<{ session: UserSession } | { errorResponse: NextResponse }> {
  try {
    const rawSession = await getServerSession();
    const session = requireUser(rawSession);

    if (module) {
      requirePermission(session, module, action);
    }

    return { session };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return {
        errorResponse: NextResponse.json({ error: err.message }, { status: err.statusCode }),
      };
    }
    return {
      errorResponse: NextResponse.json({ error: "Authentication required" }, { status: 401 }),
    };
  }
}

/**
 * Attach a signed, httpOnly session cookie onto a NextResponse.
 */
export function attachSessionCookie(
  response: NextResponse,
  session: UserSession,
  request?: Request
): NextResponse {
  const token = encodeSessionToken(session);
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: shouldUseSecureCookie(request),
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7, // 7 days
  });
  return response;
}
