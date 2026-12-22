import { AppError } from '@/lib/api/response';

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
}

function parseFromAddress(raw?: string): { name: string; email: string } {
  const trimmed = raw?.trim();
  if (!trimmed || trimmed === 'noreply@splitpro.app') {
    return { name: 'SplitPro', email: 'onboarding@resend.dev' };
  }
  const match = trimmed.match(/^(.+?)\s*<([^>]+)>$/);
  if (match) {
    return { name: match[1].trim(), email: match[2].trim() };
  }
  return { name: 'SplitPro', email: trimmed };
}

export async function sendEmail(input: SendEmailInput): Promise<{ delivered: boolean }> {
  const provider = (process.env.EMAIL_PROVIDER ?? 'console').trim().toLowerCase();
  const apiKey = process.env.EMAIL_API_KEY?.trim();
  const rawFrom = process.env.EMAIL_FROM?.trim();
  const from =
    !rawFrom || rawFrom === 'noreply@splitpro.app'
      ? 'SplitPro <onboarding@resend.dev>'
      : rawFrom;

  if (provider === 'brevo') {
    if (!apiKey) {
      throw new AppError(
        'EMAIL_API_KEY is not configured in environment variables',
        500,
        'EMAIL_CONFIG_ERROR'
      );
    }

    const sender = parseFromAddress(rawFrom);
    if (sender.email === 'onboarding@resend.dev') {
      throw new AppError(
        'Set EMAIL_FROM to your verified Brevo sender email (e.g. SplitPro <karangorai563@gmail.com>)',
        500,
        'EMAIL_CONFIG_ERROR'
      );
    }

    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender,
        to: [{ email: input.to }],
        subject: input.subject,
        htmlContent: input.html,
        textContent: input.text,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('[SplitPro Brevo Error]', res.status, errText);
      let detail = 'Failed to send email via Brevo';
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
