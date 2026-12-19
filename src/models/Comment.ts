import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface IComment extends Document {
  _id: mongoose.Types.ObjectId;
  entityType: 'expense' | 'group' | 'settlement';
  entityId: mongoose.Types.ObjectId;
  groupId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  parentCommentId?: mongoose.Types.ObjectId;
  content: string;
  mentions: mongoose.Types.ObjectId[];
  reactions: Array<{ emoji: string; userId: mongoose.Types.ObjectId }>;
  editedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const CommentSchema = new Schema<IComment>(
  {
    entityType: {
      type: String,
      enum: ['expense', 'group', 'settlement'],
      required: true,
    },
    entityId: { type: Schema.Types.ObjectId, required: true, index: true },
    groupId: { type: Schema.Types.ObjectId, ref: 'Group', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    parentCommentId: { type: Schema.Types.ObjectId, ref: 'Comment' },
    content: { type: String, required: true, trim: true, maxlength: 2000 },
    mentions: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    reactions: [
      {
        emoji: { type: String, required: true },
        userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      },
    ],
    editedAt: { type: Date },
  },
  { timestamps: true }
);

CommentSchema.index({ entityType: 1, entityId: 1, createdAt: 1 });

export const Comment: Model<IComment> =
  mongoose.models.Comment || mongoose.model<IComment>('Comment', CommentSchema);
