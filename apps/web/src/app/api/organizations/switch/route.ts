import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@storefront-ops/db';
import { SESSION_COOKIE_NAME, encodeSessionToken, isPlatformAdminEmail } from '@/lib/auth/session';
import { requireApiSession } from '@/lib/auth/session-server';

const switchSchema = z.object({
  targetOrgSlug: z.string().min(1),
  targetOrgName: z.string().optional(),
});

export async function POST(request: Request) {
  const auth = await requireApiSession();
  if ('errorResponse' in auth) return auth.errorResponse;
  const session = auth.session;

  try {
    const body = await request.json();
    const parsed = switchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid switch request' }, { status: 400 });
    }

    const { targetOrgSlug, targetOrgName } = parsed.data;
    const targetOrg = db.getOrganizationBySlug(targetOrgSlug);

    if (process.env.NODE_ENV === 'production') {
      if (!targetOrg) {
        return NextResponse.json({ error: 'Target workspace not found' }, { status: 404 });
      }
      const isMember = db
        .getUsersByOrganization(targetOrg.id)
        .some((u) => u.email.toLowerCase() === session.email.toLowerCase());
      if (!isMember && !isPlatformAdminEmail(session.email)) {
        return NextResponse.json(
          { error: 'Forbidden: You do not belong to the target organization' },
          { status: 403 }
        );
      }
    }

    const updatedSession = {
      ...session,
      organizationId: targetOrg?.id || session.organizationId,
      organizationSlug: targetOrg?.slug || targetOrgSlug,
      organizationName: targetOrg?.name || targetOrgName || targetOrgSlug,
    };

    const token = encodeSessionToken(updatedSession);
    const response = NextResponse.json({
      success: true,
      redirectUrl: `/${updatedSession.organizationSlug}/today`,
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (error) {
    console.error('Org switch error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
