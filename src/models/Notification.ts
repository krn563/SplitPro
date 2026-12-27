import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface INotification extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  type:
    | 'expense_created'
    | 'expense_edited'
    | 'expense_deleted'
    | 'group_invitation'
    | 'invitation_accepted'
    | 'member_added'
    | 'settlement_suggested'
    | 'partial_payment'
    | 'payment_confirmed'
    | 'payment_disputed'
    | 'combined_settlement'
    | 'expense_settled'
    | 'budget_exceeded'
    | 'recurring_reminder'
    | 'comment_mention'
    | 'friend_request'
    | 'friend_accepted'
    | 'direct_expense_request'
    | 'direct_expense_accepted'
    | 'payment_reminder';
  title: string;
  message: string;
  entityType?: string;
  entityId?: mongoose.Types.ObjectId;
  groupId?: mongoose.Types.ObjectId;
  readAt?: Date;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    entityType: { type: String },
    entityId: { type: Schema.Types.ObjectId },
    groupId: { type: Schema.Types.ObjectId, ref: 'Group' },
    readAt: { type: Date },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

NotificationSchema.index({ userId: 1, createdAt: -1 });
NotificationSchema.index({ userId: 1, readAt: 1, createdAt: -1 });
// Automatically delete read notifications 3 days (259,200s) after readAt; unread notifications have no readAt and are kept
NotificationSchema.index({ readAt: 1 }, { expireAfterSeconds: 259200 });

export const Notification: Model<INotification> =
  mongoose.models.Notification ||
  mongoose.model<INotification>('Notification', NotificationSchema);
