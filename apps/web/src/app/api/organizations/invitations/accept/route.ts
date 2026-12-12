import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@storefront-ops/db";
import { attachSessionCookie } from "@/lib/auth/session-server";
import { enforceRateLimit } from "@/lib/auth/rate-limit-response";
import type { UserSession } from "@/lib/auth/session";

const acceptSchema = z.object({
  token: z.string().min(10),
  fullName: z.string().min(2, "Full name is required"),
  password: z.string().min(8, "Password must be at least 8 characters long"),
});

export async function GET(request: Request) {
  const limited = await enforceRateLimit(
    request,
    "invite-lookup",
    20,
    15 * 60,
    "Too many invitation verification attempts. Please try again later."
  );
  if (limited) return limited;

  await db.hydrateFromPostgresAsync();
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token") || "";
  const inv = db.getInvitationByToken(token);
  if (!inv) {
    return NextResponse.json(
      { valid: false, error: "Invitation link is invalid or expired." },
      { status: 404 }
    );
  }
  return NextResponse.json({
    valid: true,
    invitation: {
      email: inv.email,
      role: inv.role,
      organizationName: inv.organization_name,
      organizationSlug: inv.organization_slug,
      expiresAt: inv.expires_at,
    },
  });
}

export async function POST(request: Request) {
  try {
    const limited = await enforceRateLimit(
      request,
      "invite-accept",
      10,
      15 * 60,
      "Too many invitation acceptance attempts. Please try again later."
    );
    if (limited) return limited;

    const body = await request.json();
    const parsed = acceptSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid acceptance payload" },
        { status: 400 }
      );
    }

    await db.hydrateFromPostgresAsync();
    const { user, invitation } = db.acceptInvitation(
      parsed.data.token,
      parsed.data.fullName,
      parsed.data.password
    );
    await db.flushAsync();

    const session: UserSession = {
      userId: user.id,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
      organizationId: invitation.organization_id,
      organizationSlug: invitation.organization_slug,
      organizationName: invitation.organization_name,
    };

    const response = NextResponse.json({
      success: true,
      user: session,
      redirectUrl: `/${invitation.organization_slug}/today`,
    });

    return attachSessionCookie(response, session, request);
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unable to accept invitation." },
      { status: 400 }
    );
  }
}
