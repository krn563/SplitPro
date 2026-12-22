import { z } from 'zod';
import { connectDB } from '@/lib/db/connection';
import { badRequest, handleApiError, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { PushSubscription } from '@/models/PushSubscription';
import { sendPushToUserDetailed } from '@/lib/push';

const subscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

export async function GET() {
  try {
    const { user } = await requireUser();
    await connectDB();
    const count = await PushSubscription.countDocuments({ userId: user._id });
    return ok({
      subscribed: count > 0,
      deviceCount: count,
      vapidPublicKey:
        process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim().replace(/^["']|["']$/g, '') || null,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user } = await requireUser();
    const body = await request.json();
    await connectDB();

    if (body?.test === true) {
      const result = await sendPushToUserDetailed(user._id.toString(), {
        title: 'SplitPro Push Active',
        body: 'You will now receive instant alerts for new expenses and settlements!',
        url: '/dashboard',
      });
      return ok(result);
    }

    const input = subscribeSchema.parse(body);

    await PushSubscription.findOneAndUpdate(
      { endpoint: input.endpoint },
      {
        $set: {
          userId: user._id,
          endpoint: input.endpoint,
          keys: input.keys,
          userAgent: request.headers.get('user-agent') ?? undefined,
        },
      },
      { upsert: true, new: true }
    );

    return ok({ subscribed: true });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const { user } = await requireUser();
    const body = await request.json().catch(() => ({}));
    await connectDB();

    if (typeof body?.endpoint === 'string' && body.endpoint) {
      await PushSubscription.deleteOne({ userId: user._id, endpoint: body.endpoint });
    } else if (body?.all === true) {
      await PushSubscription.deleteMany({ userId: user._id });
    } else {
      return badRequest('Provide endpoint or all: true');
    }

    return ok({ unsubscribed: true });
  } catch (err) {
    return handleApiError(err);
  }
}
