import { AppError } from '@/lib/api/response';

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export async function sendEmail(input: SendEmailInput): Promise<{ delivered: boolean }> {
  const provider = (process.env.EMAIL_PROVIDER ?? 'console').trim().toLowerCase();
  const apiKey = process.env.EMAIL_API_KEY?.trim();
  const rawFrom = process.env.EMAIL_FROM?.trim();
  const from =
    !rawFrom || rawFrom === 'noreply@splitpro.app'
      ? 'SplitPro <onboarding@resend.dev>'
      : rawFrom;

  if (provider === 'resend') {
    if (!apiKey) {
      throw new AppError(
        'EMAIL_API_KEY is not configured in environment variables',
        500,
        'EMAIL_CONFIG_ERROR'
      );
    }

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: input.subject,
        html: input.html,
        text: input.text,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('[SplitPro Email Error]', res.status, errText);
      let detail = 'Failed to send email via Resend';
      try {
        const parsed = JSON.parse(errText) as { message?: string };
        if (parsed?.message) detail = `Email provider error: ${parsed.message}`;
      } catch {
        // Keep default message
      }
      throw new AppError(detail, 502, 'EMAIL_DELIVERY_FAILED');
    }

    return { delivered: true };
  }

  // Console fallback for local development or unconfigured email provider
  console.info(
    `[SplitPro Email (${provider})] To: ${input.to} | Subject: ${input.subject}\n${input.text}`
  );
  return { delivered: false };
}
