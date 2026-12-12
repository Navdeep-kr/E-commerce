import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@storefront-ops/db";
import { SESSION_COOKIE_NAME, revokeSessionTokenAsync } from "@/lib/auth/session";

export async function POST() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  await revokeSessionTokenAsync(token);
  await db.flushAsync();

  const response = NextResponse.json({ success: true, redirectUrl: "/login" });
  response.cookies.delete(SESSION_COOKIE_NAME);
  return response;
}
