import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type { CurrencyCode } from '@/types';

export interface IGroup extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  description?: string;
  image?: string;
  category:
    | 'trip'
    | 'roommates'
    | 'family'
    | 'couple'
    | 'party'
    | 'event'
    | 'project'
    | 'household'
    | 'general'
    | 'friend';
  isDirect?: boolean;
  ownerId: mongoose.Types.ObjectId;
  defaultCurrency: CurrencyCode;
  privacy: 'private' | 'invite_only' | 'public';
  tripMetadata?: {
    startDate?: Date;
    endDate?: Date;
    destination?: string;
    budgetMinor?: number;
  };
  settings: {
    simplifyDebts: boolean;
    requireExpenseApproval: boolean;
    allowMembersToInvite: boolean;
    allowMembersToEditAnyExpense: boolean;
  };
  archived: boolean;
  archivedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const GroupSchema = new Schema<IGroup>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 500 },
    image: { type: String },
    category: {
      type: String,
      enum: [
        'trip',
        'roommates',
        'family',
        'couple',
        'party',
        'event',
        'project',
        'household',
        'general',
        'friend',
      ],
      default: 'general',
    },
    isDirect: { type: Boolean, default: false, index: true },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    defaultCurrency: { type: String, default: 'INR' },
    privacy: {
      type: String,
      enum: ['private', 'invite_only', 'public'],
      default: 'invite_only',
    },
    tripMetadata: {
      startDate: { type: Date },
      endDate: { type: Date },
      destination: { type: String },
      budgetMinor: { type: Number },
    },
    settings: {
      simplifyDebts: { type: Boolean, default: true },
      requireExpenseApproval: { type: Boolean, default: false },
      allowMembersToInvite: { type: Boolean, default: true },
      allowMembersToEditAnyExpense: { type: Boolean, default: false },
    },
    archived: { type: Boolean, default: false, index: true },
    archivedAt: { type: Date },
  },
  { timestamps: true }
);

export const Group: Model<IGroup> =
  mongoose.models.Group || mongoose.model<IGroup>('Group', GroupSchema);
