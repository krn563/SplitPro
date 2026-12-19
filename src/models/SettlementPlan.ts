import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type { CurrencyCode } from '@/types';

export interface ISettlementPlan extends Document {
  _id: mongoose.Types.ObjectId;
  groupId: mongoose.Types.ObjectId;
  generatedAt: Date;
  currency: CurrencyCode;
  balanceSnapshot: Array<{
    userId: mongoose.Types.ObjectId;
    netBalanceMinor: number;
  }>;
  proposedTransactions: Array<{
    fromUserId: mongoose.Types.ObjectId;
    toUserId: mongoose.Types.ObjectId;
    amountMinor: number;
  }>;
  status: 'active' | 'superseded' | 'completed';
  generatedBy: mongoose.Types.ObjectId;
}

const SettlementPlanSchema = new Schema<ISettlementPlan>(
  {
    groupId: { type: Schema.Types.ObjectId, ref: 'Group', required: true, index: true },
    generatedAt: { type: Date, default: Date.now },
    currency: { type: String, required: true, default: 'INR' },
    balanceSnapshot: [
      {
        userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        netBalanceMinor: { type: Number, required: true },
      },
    ],
    proposedTransactions: [
      {
        fromUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        toUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        amountMinor: { type: Number, required: true, min: 1 },
      },
    ],
    status: {
      type: String,
      enum: ['active', 'superseded', 'completed'],
      default: 'active',
    },
    generatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

export const SettlementPlan: Model<ISettlementPlan> =
  mongoose.models.SettlementPlan ||
  mongoose.model<ISettlementPlan>('SettlementPlan', SettlementPlanSchema);
