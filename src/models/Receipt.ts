import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface IReceipt extends Document {
  _id: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  groupId?: mongoose.Types.ObjectId;
  expenseId?: mongoose.Types.ObjectId;
  personalExpenseId?: mongoose.Types.ObjectId;
  storageProvider: 'local' | 's3';
  storageKey: string;
  originalFilename: string;
  mimeType: string;
  size: number;
  ocrExtracted?: {
    merchant?: string;
    date?: string;
    totalAmountMinor?: number;
    taxMinor?: number;
    status: 'none' | 'pending' | 'suggested' | 'confirmed';
  };
  uploadedAt: Date;
}

const ReceiptSchema = new Schema<IReceipt>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    groupId: { type: Schema.Types.ObjectId, ref: 'Group', index: true },
    expenseId: { type: Schema.Types.ObjectId, ref: 'Expense', index: true },
    personalExpenseId: { type: Schema.Types.ObjectId, ref: 'PersonalExpense', index: true },
    storageProvider: { type: String, enum: ['local', 's3'], default: 'local' },
    storageKey: { type: String, required: true },
    originalFilename: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    ocrExtracted: {
      merchant: { type: String },
      date: { type: String },
      totalAmountMinor: { type: Number },
      taxMinor: { type: Number },
      status: {
        type: String,
        enum: ['none', 'pending', 'suggested', 'confirmed'],
        default: 'none',
      },
    },
    uploadedAt: { type: Date, default: Date.now },
  },
  { timestamps: false }
);

export const Receipt: Model<IReceipt> =
  mongoose.models.Receipt || mongoose.model<IReceipt>('Receipt', ReceiptSchema);
