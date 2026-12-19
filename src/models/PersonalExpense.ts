import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type { CurrencyCode } from '@/types';

export interface IPersonalExpense extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  type: 'expense' | 'income';
  title: string;
  description?: string;
  amountMinor: number;
  currency: CurrencyCode;
  categoryId?: mongoose.Types.ObjectId;
  categoryName: string;
  expenseDate: Date;
  tags: string[];
  paymentMethod?: string;
  receiptReferences: mongoose.Types.ObjectId[];
  recurrenceId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const PersonalExpenseSchema = new Schema<IPersonalExpense>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: ['expense', 'income'], default: 'expense', index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 1000 },
    amountMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, required: true, default: 'INR' },
    categoryId: { type: Schema.Types.ObjectId, ref: 'Category' },
    categoryName: { type: String, default: 'Miscellaneous', index: true },
    expenseDate: { type: Date, required: true, default: Date.now, index: true },
    tags: [{ type: String, trim: true }],
    paymentMethod: { type: String, default: 'upi' },
    receiptReferences: [{ type: Schema.Types.ObjectId, ref: 'Receipt' }],
    recurrenceId: { type: Schema.Types.ObjectId, ref: 'RecurringExpense' },
  },
  { timestamps: true }
);

PersonalExpenseSchema.index({ userId: 1, expenseDate: -1 });

export const PersonalExpense: Model<IPersonalExpense> =
  mongoose.models.PersonalExpense ||
  mongoose.model<IPersonalExpense>('PersonalExpense', PersonalExpenseSchema);
