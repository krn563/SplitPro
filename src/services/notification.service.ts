import mongoose from 'mongoose';
import { Notification, type INotification } from '@/models/Notification';
import { Activity } from '@/models/Activity';
import { AuditLog } from '@/models/AuditLog';
import { sendPushToUserDetailed, type PushSendResult } from '@/lib/push';
import { emitRealtimeEvent } from '@/lib/realtime/bus';

function resolveNotificationUrl(input: {
  type: INotification['type'];
  entityType?: string;
  entityId?: string | mongoose.Types.ObjectId;
  groupId?: string | mongoose.Types.ObjectId;
}): string {
  switch (input.type) {
    case 'group_invitation':
      return '/groups';
    case 'friend_request':
    case 'direct_expense_request':
      return '/friends';
    case 'friend_accepted':
    case 'direct_expense_accepted':
      return input.entityId ? `/friends/${input.entityId.toString()}` : '/friends';
    case 'expense_created':
    case 'expense_edited':
    case 'comment_mention':
      if (input.entityType === 'expense' && input.entityId) {
        return `/expenses/${input.entityId.toString()}`;
      }
      return input.groupId ? `/groups/${input.groupId.toString()}` : '/expenses';
    case 'partial_payment':
    case 'combined_settlement':
    case 'payment_confirmed':
    case 'payment_disputed':
    case 'settlement_suggested':
    case 'expense_settled':
      return input.groupId ? `/groups/${input.groupId.toString()}?tab=settlements` : '/settlements';
    case 'member_added':
    case 'invitation_accepted':
    case 'expense_deleted':
      return input.groupId ? `/groups/${input.groupId.toString()}` : '/groups';
    case 'budget_exceeded':
      return '/budgets';
    case 'recurring_reminder':
      return '/recurring';
    case 'payment_reminder':
      if (input.entityType === 'friendship' && input.entityId) {
        return `/friends/${input.entityId.toString()}`;
      }
      if (input.entityType === 'expense' && input.entityId) {
        return `/expenses/${input.entityId.toString()}`;
      }
      return input.groupId ? `/groups/${input.groupId.toString()}` : '/friends';
    default:
      return '/dashboard';
  }
}

export async function createNotificationWithStatus(input: {
  userId: string | mongoose.Types.ObjectId;
  type: INotification['type'];
  title: string;
  message: string;
  entityType?: string;
  entityId?: string | mongoose.Types.ObjectId;
  groupId?: string | mongoose.Types.ObjectId;
}): Promise<{ notification: INotification; push: PushSendResult }> {
  const notif = await Notification.create({
    userId: input.userId,
    type: input.type,
    title: input.title,
    message: input.message,
    entityType: input.entityType,
    entityId: input.entityId,
    groupId: input.groupId,
  });

  // Emit real-time SSE sync event
  emitRealtimeEvent([input.userId.toString()], {
    type: input.type,
    groupId: input.groupId?.toString(),
    entityId: input.entityId?.toString(),
  });

  // Await Web Push delivery so serverless functions (e.g., Netlify) don't terminate before it sends
  let push: PushSendResult = { sent: 0, deviceCount: 0 };
  try {
    push = await sendPushToUserDetailed(input.userId.toString(), {
      title: input.title,
      body: input.message,
      url: resolveNotificationUrl(input),
    });
  } catch (err) {
    push = {
      sent: 0,
      deviceCount: 0,
      error: err instanceof Error ? err.message : 'Push delivery failed',
    };
  }

  return { notification: notif, push };
}

export async function createNotification(input: {
  userId: string | mongoose.Types.ObjectId;
  type: INotification['type'];
  title: string;
  message: string;
  entityType?: string;
  entityId?: string | mongoose.Types.ObjectId;
  groupId?: string | mongoose.Types.ObjectId;
}) {
  const { notification } = await createNotificationWithStatus(input);
  return notification;
}

export async function logActivity(input: {
  actorId: string | mongoose.Types.ObjectId;
  groupId?: string | mongoose.Types.ObjectId;
  entityType: 'group' | 'member' | 'expense' | 'settlement' | 'budget' | 'comment';
  entityId: string | mongoose.Types.ObjectId;
  action: string;
  summary: string;
  metadata?: Record<string, unknown>;
}) {
  return Activity.create(input);
}

export async function logAudit(input: {
  actorId: string | mongoose.Types.ObjectId;
  action: string;
  entityType: string;
  entityId: string | mongoose.Types.ObjectId;
  groupId?: string | mongoose.Types.ObjectId;
  changes?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}) {
  return AuditLog.create({
    ...input,
    timestamp: new Date(),
  });
}
