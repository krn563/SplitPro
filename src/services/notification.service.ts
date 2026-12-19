import mongoose from 'mongoose';
import { Notification, type INotification } from '@/models/Notification';
import { Activity } from '@/models/Activity';
import { AuditLog } from '@/models/AuditLog';

export async function createNotification(input: {
  userId: string | mongoose.Types.ObjectId;
  type: INotification['type'];
  title: string;
  message: string;
  entityType?: string;
  entityId?: string | mongoose.Types.ObjectId;
  groupId?: string | mongoose.Types.ObjectId;
}) {
  return Notification.create({
    userId: input.userId,
    type: input.type,
    title: input.title,
    message: input.message,
    entityType: input.entityType,
    entityId: input.entityId,
    groupId: input.groupId,
  });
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
