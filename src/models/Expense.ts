import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type { CurrencyCode, ExpenseSettlementStatus, SplitType } from '@/types';

export interface IExpensePayerAllocation {
  userId: mongoose.Types.ObjectId;
  amountMinor: number;
}

export interface IExpenseParticipantAllocation {
  userId: mongoose.Types.ObjectId;
  amountMinor: number;
  settledAmountMinor: number;
  percentage?: number;
  shares?: number;
}

export interface IExpenseItem {
  name: string;
  quantity: number;
  unitPriceMinor: number;
  taxMinor: number;
  discountMinor: number;
  assignedUserIds: mongoose.Types.ObjectId[];
}

export interface IExpenseHistoryEntry {
  editedBy: mongoose.Types.ObjectId;
  editedAt: Date;
  reason?: string;
  previousTitle?: string;
  updatedTitle?: string;
  previousAmountMinor: number;
  updatedAmountMinor: number;
  previousPayerAllocations: IExpensePayerAllocation[];
  updatedPayerAllocations: IExpensePayerAllocation[];
  previousParticipantAllocations: Array<{ userId: mongoose.Types.ObjectId; amountMinor: number }>;
  updatedParticipantAllocations: Array<{ userId: mongoose.Types.ObjectId; amountMinor: number }>;
}

export interface IExpense extends Document {
  _id: mongoose.Types.ObjectId;
  title: string;
  description?: string;
  notes?: string;
  groupId: mongoose.Types.ObjectId;
  createdBy: mongoose.Types.ObjectId;
  expenseDate: Date;
  totalAmountMinor: number;
  currency: CurrencyCode;
  groupCurrencyAmountMinor?: number;
  exchangeRateUsed?: number;
  categoryId?: mongoose.Types.ObjectId;
  categoryName: string;
  tags: string[];
  splitType: SplitType;
  payerAllocations: IExpensePayerAllocation[];
  participantAllocations: IExpenseParticipantAllocation[];
  items: IExpenseItem[];
  taxMinor: number;
  tipMinor: number;
  discountMinor: number;
  receiptReferences: mongoose.Types.ObjectId[];
  recurrenceId?: mongoose.Types.ObjectId;
  settledAmountMinor: number;
  settlementStatus: ExpenseSettlementStatus;
  history: IExpenseHistoryEntry[];
  approvalStatus: 'approved' | 'pending_acceptance' | 'declined';
  pendingRecipientId?: mongoose.Types.ObjectId;
  status: 'active' | 'deleted';
  deletedAt?: Date;
  deletedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ExpenseSchema = new Schema<IExpense>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 1000 },
    notes: { type: String, trim: true, maxlength: 2000 },
    groupId: { type: Schema.Types.ObjectId, ref: 'Group', required: true, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    expenseDate: { type: Date, required: true, default: Date.now, index: true },
    totalAmountMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, required: true, default: 'INR' },
    groupCurrencyAmountMinor: { type: Number },
    exchangeRateUsed: { type: Number },
    categoryId: { type: Schema.Types.ObjectId, ref: 'Category' },
    categoryName: { type: String, default: 'Miscellaneous', index: true },
    tags: [{ type: String, trim: true }],
    splitType: {
      type: String,
      enum: ['equal', 'unequal', 'percentage', 'shares', 'exact', 'itemized', 'custom'],
      required: true,
      default: 'equal',
    },
    payerAllocations: [
      {
        userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        amountMinor: { type: Number, required: true, min: 0 },
      },
    ],
    participantAllocations: [
      {
        userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        amountMinor: { type: Number, required: true, min: 0 },
        settledAmountMinor: { type: Number, default: 0, min: 0 },
        percentage: { type: Number },
        shares: { type: Number },
      },
    ],
    items: [
      {
        name: { type: String, required: true },
        quantity: { type: Number, required: true, min: 1 },
        unitPriceMinor: { type: Number, required: true, min: 0 },
        taxMinor: { type: Number, default: 0 },
        discountMinor: { type: Number, default: 0 },
        assignedUserIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      },
    ],
    taxMinor: { type: Number, default: 0 },
    tipMinor: { type: Number, default: 0 },
    discountMinor: { type: Number, default: 0 },
    receiptReferences: [{ type: Schema.Types.ObjectId, ref: 'Receipt' }],
    recurrenceId: { type: Schema.Types.ObjectId, ref: 'RecurringExpense' },
    settledAmountMinor: { type: Number, default: 0, min: 0 },
    settlementStatus: {
      type: String,
      enum: ['unpaid', 'partially_paid', 'fully_paid', 'pending_confirmation', 'disputed'],
      default: 'unpaid',
      index: true,
    },
    history: [
      {
        editedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        editedAt: { type: Date, default: Date.now },
        reason: { type: String },
        previousTitle: { type: String },
        updatedTitle: { type: String },
        previousAmountMinor: { type: Number, required: true },
        updatedAmountMinor: { type: Number, required: true },
        previousPayerAllocations: [
          {
            userId: { type: Schema.Types.ObjectId, ref: 'User' },
            amountMinor: { type: Number },
          },
        ],
        updatedPayerAllocations: [
          {
            userId: { type: Schema.Types.ObjectId, ref: 'User' },
            amountMinor: { type: Number },
          },
        ],
        previousParticipantAllocations: [
          {
            userId: { type: Schema.Types.ObjectId, ref: 'User' },
            amountMinor: { type: Number },
          },
        ],
        updatedParticipantAllocations: [
          {
            userId: { type: Schema.Types.ObjectId, ref: 'User' },
            amountMinor: { type: Number },
          },
        ],
      },
    ],
    approvalStatus: {
      type: String,
      enum: ['approved', 'pending_acceptance', 'declined'],
      default: 'approved',
      index: true,
    },
    pendingRecipientId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    status: { type: String, enum: ['active', 'deleted'], default: 'active', index: true },
    deletedAt: { type: Date },
    deletedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

ExpenseSchema.index({ groupId: 1, status: 1, expenseDate: -1 });
ExpenseSchema.index({ 'payerAllocations.userId': 1, status: 1 });
ExpenseSchema.index({ 'participantAllocations.userId': 1, status: 1 });
ExpenseSchema.index({ title: 'text', description: 'text', notes: 'text', tags: 'text' });

export const Expense: Model<IExpense> =
  mongoose.models.Expense || mongoose.model<IExpense>('Expense', ExpenseSchema);
