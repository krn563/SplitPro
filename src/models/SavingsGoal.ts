import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type { CurrencyCode } from '@/types';

export interface ISavingsGoal extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  groupId?: mongoose.Types.ObjectId;
  name: string;
  targetAmountMinor: number;
  currentAmountMinor: number;
  currency: CurrencyCode;
  targetDate?: Date;
  status: 'active' | 'completed' | 'archived';
  createdAt: Date;
  updatedAt: Date;
}

const SavingsGoalSchema = new Schema<ISavingsGoal>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    groupId: { type: Schema.Types.ObjectId, ref: 'Group', index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    targetAmountMinor: { type: Number, required: true, min: 1 },
    currentAmountMinor: { type: Number, default: 0, min: 0 },
    currency: { type: String, default: 'INR' },
    targetDate: { type: Date },
    status: { type: String, enum: ['active', 'completed', 'archived'], default: 'active' },
  },
  { timestamps: true }
);

export const SavingsGoal: Model<ISavingsGoal> =
  mongoose.models.SavingsGoal || mongoose.model<ISavingsGoal>('SavingsGoal', SavingsGoalSchema);
