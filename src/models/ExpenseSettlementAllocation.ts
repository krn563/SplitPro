import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface IExpenseSettlementAllocation extends Document {
  _id: mongoose.Types.ObjectId;
  expenseId: mongoose.Types.ObjectId;
  settlementTransactionId: mongoose.Types.ObjectId;
  groupId: mongoose.Types.ObjectId;
  payerId: mongoose.Types.ObjectId;
  recipientId: mongoose.Types.ObjectId;
  amountMinor: number;
  status: 'pending' | 'confirmed' | 'cancelled' | 'disputed';
  createdAt: Date;
}

const ExpenseSettlementAllocationSchema = new Schema<IExpenseSettlementAllocation>(
  {
    expenseId: { type: Schema.Types.ObjectId, ref: 'Expense', required: true, index: true },
    settlementTransactionId: {
      type: Schema.Types.ObjectId,
      ref: 'SettlementTransaction',
      required: true,
      index: true,
    },
    groupId: { type: Schema.Types.ObjectId, ref: 'Group', required: true, index: true },
    payerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    amountMinor: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'cancelled', 'disputed'],
      default: 'pending',
      index: true,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

ExpenseSettlementAllocationSchema.index({ expenseId: 1, status: 1 });

export const ExpenseSettlementAllocation: Model<IExpenseSettlementAllocation> =
  mongoose.models.ExpenseSettlementAllocation ||
  mongoose.model<IExpenseSettlementAllocation>(
    'ExpenseSettlementAllocation',
    ExpenseSettlementAllocationSchema
  );
