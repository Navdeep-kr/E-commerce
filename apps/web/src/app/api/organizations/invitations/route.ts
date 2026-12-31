import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@storefront-ops/db";
import { EmailMessagingAdapter } from "@storefront-ops/integrations";
import { requireApiSession } from "@/lib/auth/session-server";

const inviteSchema = z.object({
  email: z.string().email("Please provide a valid work email"),
  role: z.enum([
    "owner_admin",
    "manager",
    "fulfillment",
    "purchasing",
    "marketing",
    "support",
    "finance",
    "viewer",
  ]),
});

export async function GET() {
  const auth = await requireApiSession("settings", "view");
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;

  const members = db.getUsersByOrganization(orgId).map((u) => ({
    id: u.id,
    name: u.full_name,
    email: u.email,
    role: u.role,
    status: u.is_active ? "Active" : "Disabled",
    createdAt: u.created_at,
  }));

  const invitations = db.getInvitations(orgId).map((i) => ({
    id: i.id,
    email: i.email,
    role: i.role,
    status: i.status,
    invitedBy: i.invited_by_email,
    expiresAt: i.expires_at,
    createdAt: i.created_at,
  }));

  return NextResponse.json({ members, invitations });
}

export async function POST(request: Request) {
  const auth = await requireApiSession("settings", "create");
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = await request.json();
    const parsed = inviteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid invitation payload", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const { invitation, rawToken } = db.createInvitation({
      organizationId: auth.session.organizationId,
      email: parsed.data.email,
      role: parsed.data.role,
      invitedByEmail: auth.session.email,
    });
    await db.flushAsync();

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const inviteUrl = `${appUrl}/invite?token=${rawToken}`;

    const hasEmailProvider = Boolean(
      process.env.RESEND_API_KEY && !process.env.RESEND_API_KEY.startsWith("mock")
    );
    if (hasEmailProvider) {
      const mailer = new EmailMessagingAdapter(process.env.RESEND_API_KEY);
      await mailer.sendEmail({
        to: invitation.email,
        subject: `You've been invited to ${invitation.organization_name} on Storefront Ops`,
        html: `<p>You were invited by ${auth.session.fullName} as <strong>${invitation.role}</strong>.</p><p><a href="${inviteUrl}">Accept Invitation</a></p>`,
        text: `Accept invitation to ${invitation.organization_name}: ${inviteUrl}`,
      });
    }

    return NextResponse.json({
      success: true,
      emailDispatched: hasEmailProvider,
      inviteUrl: !hasEmailProvider || process.env.NODE_ENV !== "production" ? inviteUrl : undefined,
      invitation: {
        id: invitation.id,
        email: invitation.email,
        role: invitation.role,
        status: invitation.status,
        expiresAt: invitation.expires_at,
        ...(process.env.NODE_ENV !== "production" ? { devInviteUrl: inviteUrl } : {}),
      },
    });
  } catch (error: unknown) {
    const err = error as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: err.message || "Error creating invitation" },
      { status: err.statusCode || 400 }
    );
  }
}

export async function DELETE(request: Request) {
  const auth = await requireApiSession("settings", "delete");
  if ("errorResponse" in auth) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing invitation id" }, { status: 400 });
  }

  const revoked = db.revokeInvitation(auth.session.organizationId, id);
  if (!revoked) {
    return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
  }
  return NextResponse.json({ success: true });
}
