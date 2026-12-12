import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@storefront-ops/db";
import { enforceRateLimit } from "@/lib/auth/rate-limit-response";

const resetSchema = z.object({
  token: z.string().min(10, "Reset token is missing or invalid"),
  newPassword: z.string().min(8, "New password must be at least 8 characters long"),
});

export async function POST(request: Request) {
  try {
    const limited = await enforceRateLimit(
      request,
      "reset-ip",
      10,
      15 * 60,
      "Too many password reset attempts. Please try again later."
    );
    if (limited) return limited;

    const body = await request.json();
    const parsed = resetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid password reset payload" },
        { status: 400 }
      );
    }

    await db.hydrateFromPostgresAsync();
    const outcome = db.resetPasswordWithToken(parsed.data.token, parsed.data.newPassword);
    if (!outcome.success) {
      return NextResponse.json({ error: outcome.error }, { status: 400 });
    }
    await db.flushAsync();

    return NextResponse.json({
      success: true,
      message: "Password updated successfully. You can now sign in with your new password.",
    });
  } catch (err) {
    console.error("Reset password error:", err);
    return NextResponse.json({ error: "Failed to reset password." }, { status: 500 });
  }
}
