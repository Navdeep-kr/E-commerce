import { requireApiSession } from "@/lib/auth/session-server";
import { db } from "@storefront-ops/db";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const markReadSchema = z.object({
  notificationId: z.string().optional(),
  markAll: z.boolean().optional(),
});

export async function GET(_req: NextRequest) {
  const auth = await requireApiSession();
  if ("errorResponse" in auth) return auth.errorResponse;
  const orgId = auth.session.organizationId;
  const slug = auth.session.organizationSlug;

  const notifications = db.getNotifications(orgId, slug);
  const unreadCount = notifications.filter((n) => !n.read).length;

  return NextResponse.json({
    notifications,
    unreadCount,
  });
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireApiSession();
    if ("errorResponse" in auth) return auth.errorResponse;
    const orgId = auth.session.organizationId;
    const slug = auth.session.organizationSlug;

    const json = await req.json();
    const parsed = markReadSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid input", details: parsed.error.issues },
        { status: 400 }
      );
    }

    db.markNotificationsRead(orgId, slug, parsed.data);
    await db.flushAsync();

    const notifications = db.getNotifications(orgId, slug);
    const unreadCount = notifications.filter((n) => !n.read).length;

    return NextResponse.json({
      success: true,
      notifications,
      unreadCount,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update notification state" },
      { status: 500 }
    );
  }
}
