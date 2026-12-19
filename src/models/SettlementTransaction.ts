import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type {
  CurrencyCode,
  PaymentMethod,
  SettlementTransactionStatus,
} from '@/types';

export interface ITransactionAllocation {
  expenseId: mongoose.Types.ObjectId;
  amountMinor: number;
  allocationStatus: 'partial' | 'full';
  previousOutstandingAmountMinor: number;
  remainingOutstandingAmountMinor: number;
}

export interface ISettlementTransaction extends Document {
  _id: mongoose.Types.ObjectId;
  groupId: mongoose.Types.ObjectId;
  payerId: mongoose.Types.ObjectId;
  recipientId: mongoose.Types.ObjectId;
  totalAmountMinor: number;
  currency: CurrencyCode;
  paymentDate: Date;
  paymentMethod: PaymentMethod;
  paymentReference?: string;
  notes?: string;
  receiptId?: mongoose.Types.ObjectId;
  transactionType: 'single' | 'partial' | 'combined' | 'group_settlement';
  status: SettlementTransactionStatus;
  allocations: ITransactionAllocation[];
  idempotencyKey?: string;
  createdBy: mongoose.Types.ObjectId;
  confirmedBy?: mongoose.Types.ObjectId;
  confirmedAt?: Date;
  cancelledBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  cancellationReason?: string;
  disputeReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const SettlementTransactionSchema = new Schema<ISettlementTransaction>(
  {
    groupId: { type: Schema.Types.ObjectId, ref: 'Group', required: true, index: true },
    payerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    totalAmountMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, required: true, default: 'INR' },
    paymentDate: { type: Date, required: true, default: Date.now, index: true },
    paymentMethod: {
      type: String,
      enum: ['cash', 'bank_transfer', 'upi', 'other'],
      default: 'upi',
    },
    paymentReference: { type: String, trim: true, maxlength: 150 },
    notes: { type: String, trim: true, maxlength: 1000 },
    receiptId: { type: Schema.Types.ObjectId, ref: 'Receipt' },
    transactionType: {
      type: String,
      enum: ['single', 'partial', 'combined', 'group_settlement'],
      required: true,
      default: 'single',
    },
    status: {
      type: String,
      enum: [
        'suggested',
        'pending',
        'partially_paid',
        'paid',
        'confirmed',
        'cancelled',
        'disputed',
      ],
      default: 'pending',
      index: true,
    },
    allocations: [
      {
        expenseId: { type: Schema.Types.ObjectId, ref: 'Expense', required: true },
        amountMinor: { type: Number, required: true, min: 0 },
        allocationStatus: { type: String, enum: ['partial', 'full'], required: true },
        previousOutstandingAmountMinor: { type: Number, required: true, min: 0 },
        remainingOutstandingAmountMinor: { type: Number, required: true, min: 0 },
      },
    ],
    idempotencyKey: { type: String, unique: true, sparse: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    confirmedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    confirmedAt: { type: Date },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    cancelledAt: { type: Date },
    cancellationReason: { type: String },
    disputeReason: { type: String },
  },
  { timestamps: true }
);

SettlementTransactionSchema.index({ groupId: 1, status: 1, paymentDate: -1 });
SettlementTransactionSchema.index({ 'allocations.expenseId': 1 });

export const SettlementTransaction: Model<ISettlementTransaction> =
  mongoose.models.SettlementTransaction ||
  mongoose.model<ISettlementTransaction>('SettlementTransaction', SettlementTransactionSchema);
