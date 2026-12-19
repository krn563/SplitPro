import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type { CurrencyCode } from '@/types';

export interface IBudget extends Document {
  _id: mongoose.Types.ObjectId;
  userId?: mongoose.Types.ObjectId;
  groupId?: mongoose.Types.ObjectId;
  scope: 'personal' | 'group' | 'category' | 'trip' | 'event';
  name: string;
  amountMinor: number;
  currency: CurrencyCode;
  categoryId?: mongoose.Types.ObjectId;
  categoryName?: string;
  startDate: Date;
  endDate: Date;
  period: 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'custom';
  alertThresholds: number[];
  createdAt: Date;
  updatedAt: Date;
}

const BudgetSchema = new Schema<IBudget>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    groupId: { type: Schema.Types.ObjectId, ref: 'Group', index: true },
    scope: {
      type: String,
      enum: ['personal', 'group', 'category', 'trip', 'event'],
      required: true,
      default: 'personal',
    },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    amountMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, required: true, default: 'INR' },
    categoryId: { type: Schema.Types.ObjectId, ref: 'Category' },
    categoryName: { type: String },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    period: {
      type: String,
      enum: ['weekly', 'monthly', 'quarterly', 'yearly', 'custom'],
      default: 'monthly',
    },
    alertThresholds: { type: [Number], default: [75, 90, 100] },
  },
  { timestamps: true }
);

export const Budget: Model<IBudget> =
  mongoose.models.Budget || mongoose.model<IBudget>('Budget', BudgetSchema);
