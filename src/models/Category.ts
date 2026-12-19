import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface ICategory extends Document {
  _id: mongoose.Types.ObjectId;
  userId?: mongoose.Types.ObjectId;
  groupId?: mongoose.Types.ObjectId;
  name: string;
  icon: string;
  color: string;
  categoryType: 'expense' | 'income' | 'both';
  isDefault: boolean;
  createdAt: Date;
}

const CategorySchema = new Schema<ICategory>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    groupId: { type: Schema.Types.ObjectId, ref: 'Group', index: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    icon: { type: String, default: 'Tag' },
    color: { type: String, default: '#6366f1' },
    categoryType: {
      type: String,
      enum: ['expense', 'income', 'both'],
      default: 'expense',
    },
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const Category: Model<ICategory> =
  mongoose.models.Category || mongoose.model<ICategory>('Category', CategorySchema);
