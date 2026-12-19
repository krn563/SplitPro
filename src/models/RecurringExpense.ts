import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type { CurrencyCode, SplitType } from '@/types';

export interface IRecurringExpense extends Document {
  _id: mongoose.Types.ObjectId;
  createdBy: mongoose.Types.ObjectId;
  groupId?: mongoose.Types.ObjectId;
  scope: 'group' | 'personal';
  template: {
    title: string;
    description?: string;
    amountMinor: number;
    currency: CurrencyCode;
    categoryName: string;
    splitType: SplitType;
    payerAllocations: Array<{ userId: mongoose.Types.ObjectId; amountMinor: number }>;
    participantAllocations: Array<{
      userId: mongoose.Types.ObjectId;
      amountMinor: number;
      percentage?: number;
      shares?: number;
    }>;
  };
  recurrenceRule: {
    frequency: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'custom';
    interval: number;
    startDate: Date;
    endDate?: Date;
  };
  nextOccurrence: Date;
  lastOccurrence?: Date;
  status: 'active' | 'paused' | 'cancelled' | 'completed';
  createdAt: Date;
  updatedAt: Date;
}

const RecurringExpenseSchema = new Schema<IRecurringExpense>(
  {
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    groupId: { type: Schema.Types.ObjectId, ref: 'Group', index: true },
    scope: { type: String, enum: ['group', 'personal'], default: 'group' },
    template: {
      title: { type: String, required: true, trim: true },
      description: { type: String },
      amountMinor: { type: Number, required: true, min: 1 },
      currency: { type: String, required: true, default: 'INR' },
      categoryName: { type: String, default: 'Subscriptions' },
      splitType: { type: String, default: 'equal' },
      payerAllocations: [
        {
          userId: { type: Schema.Types.ObjectId, ref: 'User' },
          amountMinor: { type: Number },
        },
      ],
      participantAllocations: [
        {
          userId: { type: Schema.Types.ObjectId, ref: 'User' },
          amountMinor: { type: Number },
          percentage: { type: Number },
          shares: { type: Number },
        },
      ],
    },
    recurrenceRule: {
      frequency: {
        type: String,
        enum: ['daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'custom'],
        required: true,
      },
      interval: { type: Number, default: 1, min: 1 },
      startDate: { type: Date, required: true },
      endDate: { type: Date },
    },
    nextOccurrence: { type: Date, required: true, index: true },
    lastOccurrence: { type: Date },
    status: {
      type: String,
      enum: ['active', 'paused', 'cancelled', 'completed'],
      default: 'active',
      index: true,
    },
  },
  { timestamps: true }
);

export const RecurringExpense: Model<IRecurringExpense> =
  mongoose.models.RecurringExpense ||
  mongoose.model<IRecurringExpense>('RecurringExpense', RecurringExpenseSchema);
