import type webpushTypes from 'web-push';
import * as webpushNamespace from 'web-push';
import { connectDB } from '@/lib/db/connection';
import { PushSubscription } from '@/models/PushSubscription';

type WebPushModule = typeof webpushTypes;

function getWebPush(): WebPushModule {
  const ns = webpushNamespace as unknown as WebPushModule & { default?: WebPushModule };
  if (typeof ns?.setVapidDetails === 'function') {
    return ns;
  }
  if (typeof ns?.default?.setVapidDetails === 'function') {
    return ns.default;
  }
  throw new Error('web-push module did not expose setVapidDetails');
}

let configured = false;

function cleanEnv(val?: string): string {
  return (val ?? '').trim().replace(/^["']|["']$/g, '');
}

function normalizeSubject(raw: string): string {
  if (!raw) return 'mailto:noreply@splitpro.app';
  if (raw.startsWith('mailto:') || raw.startsWith('https://') || raw.startsWith('http://')) {
    return raw;
  }
  return `mailto:${raw}`;
}

function ensureVapidConfigured(): { ok: boolean; error?: string } {
  const publicKey = cleanEnv(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
  const privateKey = cleanEnv(process.env.VAPID_PRIVATE_KEY);
  const subject = normalizeSubject(cleanEnv(process.env.VAPID_SUBJECT));

  if (!publicKey || !privateKey) {
    return { ok: false, error: 'Missing NEXT_PUBLIC_VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY' };
  }

  if (!configured) {
    try {
      const wp = getWebPush();
      wp.setVapidDetails(subject, publicKey, privateKey);
      configured = true;
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid VAPID configuration',
      };
    }
  }
  return { ok: true };
}

export interface PushSendResult {
  sent: number;
  deviceCount: number;
  error?: string;
}

export async function sendPushToUserDetailed(
  userId: string,
  payload: { title: string; body: string; url?: string }
): Promise<PushSendResult> {
  const vapid = ensureVapidConfigured();
  if (!vapid.ok) {
    console.error('[Push] VAPID config error:', vapid.error);
    return { sent: 0, deviceCount: 0, error: vapid.error };
  }

  await connectDB();
  const subscriptions = await PushSubscription.find({ userId }).lean();
  if (subscriptions.length === 0) {
    return { sent: 0, deviceCount: 0, error: 'No push-subscribed devices found for this user' };
  }

  const wp = getWebPush();
  let sentCount = 0;
  let lastError: string | undefined;
  const body = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url ?? '/dashboard',
  });

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await wp.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.keys.p256dh,
              auth: sub.keys.auth,
            },
          },
          body
        );
        sentCount += 1;
      } catch (err) {
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? (err as { statusCode: number }).statusCode
            : 0;
        const msg = err instanceof Error ? err.message : 'Push delivery failed';
        lastError = statusCode ? `Push service returned ${statusCode}: ${msg}` : msg;
        console.error('[Push] Delivery failed for endpoint:', sub.endpoint, lastError);
        // Clean up expired or unsubscribed device endpoints
        if (statusCode === 404 || statusCode === 410) {
          await PushSubscription.deleteOne({ _id: sub._id });
        }
      }
    })
  );

  return {
    sent: sentCount,
    deviceCount: subscriptions.length,
    error: sentCount === 0 ? lastError : undefined,
  };
}

export async function sendPushToUser(
  userId: string,
  payload: { title: string; body: string; url?: string }
): Promise<number> {
  const res = await sendPushToUserDetailed(userId, payload);
  return res.sent;
}
