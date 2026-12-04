import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@storefront-ops/db';
import { EmailMessagingAdapter } from '@storefront-ops/integrations';

const forgotSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = forgotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Please enter a valid work email.' }, { status: 400 });
    }

    await db.hydrateFromPostgresAsync();
    const result = db.createPasswordResetToken(parsed.data.email);
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
    let devResetUrl: string | undefined;

    if (result) {
      await db.flushAsync();
      const resetUrl = `${appUrl}/reset-password?token=${result.rawToken}`;
      if (process.env.NODE_ENV !== 'production') {
        devResetUrl = resetUrl;
      }

      const mailer = new EmailMessagingAdapter(process.env.RESEND_API_KEY);
      await mailer.sendEmail({
        to: result.user.email,
        subject: 'Reset your Storefront Ops password',
        html: `<p>Hi ${result.user.full_name},</p><p>Click below to reset your password (expires in 1 hour):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
        text: `Reset your Storefront Ops password: ${resetUrl}`,
      });
    }

    // Always return uniform message to prevent account enumeration
    return NextResponse.json({
      success: true,
      message: 'If an account matches that email address, a password reset link has been sent.',
      ...(devResetUrl ? { devResetUrl } : {}),
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    return NextResponse.json({ error: 'Unable to process password reset request.' }, { status: 500 });
  }
}
