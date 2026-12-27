import { connectDB } from '@/lib/db/connection';
import { requireUser } from '@/lib/auth/middleware';
import { subscribeUserEvents } from '@/lib/realtime/bus';
import { Notification } from '@/models/Notification';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { user } = await requireUser();
    const userId = user._id.toString();
    await connectDB();

    let lastSeenAt = new Date();
    let closed = false;
    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      start(controller) {
        const send = (eventName: string, data: unknown) => {
          if (closed) return;
          try {
            controller.enqueue(
              encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`)
            );
          } catch {
            // Stream closed
          }
        };

        send('connected', { ok: true, timestamp: Date.now() });

        // 1. Instant in-process push (0ms on persistent Node server / local dev)
        const unsubscribe = subscribeUserEvents(userId, (payload) => {
          lastSeenAt = new Date(payload.timestamp);
          send('sync', payload);
        });

        // 2. Serverless-compatible DB check every 4s for cross-instance updates (e.g. Netlify)
        const pollTimer = setInterval(async () => {
          if (closed) return;
          try {
            await connectDB();
            const newer = await Notification.findOne({
              userId: user._id,
              createdAt: { $gt: lastSeenAt },
            })
              .sort({ createdAt: -1 })
              .select('type groupId entityId createdAt')
              .lean();

            if (newer) {
              lastSeenAt = new Date(newer.createdAt);
              send('sync', {
                type: newer.type,
                groupId: newer.groupId?.toString(),
                entityId: newer.entityId?.toString(),
                timestamp: lastSeenAt.getTime(),
              });
            } else if (!closed) {
              // Keep-alive heartbeat
              controller.enqueue(encoder.encode(': ping\n\n'));
            }
          } catch {
            // Ignore transient poll errors
          }
        }, 4000);

        const cleanup = () => {
          if (closed) return;
          closed = true;
          unsubscribe();
          clearInterval(pollTimer);
          try {
            controller.close();
          } catch {
            // Already closed
          }
        };

        request.signal.addEventListener('abort', cleanup);
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  } catch {
    return new Response('Unauthorized', { status: 401 });
  }
}
