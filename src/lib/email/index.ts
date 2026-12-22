export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export async function sendEmail(input: SendEmailInput): Promise<{ delivered: boolean }> {
  const provider = (process.env.EMAIL_PROVIDER ?? 'console').toLowerCase();
  const apiKey = process.env.EMAIL_API_KEY;
  const from = process.env.EMAIL_FROM ?? 'SplitPro <noreply@splitpro.app>';

  if (provider === 'resend' && apiKey) {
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
      const errBody = await res.text();
      console.error('[SplitPro Email Error]', res.status, errBody);
      throw new Error('Failed to send email via Resend');
    }

    return { delivered: true };
  }

  // Console fallback for local development or unconfigured email provider
  console.info(
    `[SplitPro Email (${provider})] To: ${input.to} | Subject: ${input.subject}\n${input.text}`
  );
  return { delivered: false };
}
