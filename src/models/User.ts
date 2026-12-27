import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type { CurrencyCode, SplitType } from '@/types';

export interface IUser extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  username: string;
  email: string;
  passwordHash: string;
  avatar?: string;
  upiId?: string;
  preferredCurrency: CurrencyCode;
  locale: string;
  timezone: string;
  role: 'user' | 'admin';
  accountStatus: 'active' | 'suspended' | 'deleted';
  emailVerified: boolean;
  preferences: {
    theme: 'light' | 'dark' | 'system';
    accentColor?: 'neutral' | 'teal' | 'indigo' | 'blue' | 'rose' | 'amber';
    dateFormat: string;
    numberFormat: string;
    defaultSplitType: SplitType;
    defaultDashboardView: string;
  };
  notificationSettings: {
    emailNotifications: boolean;
    inAppNotifications: boolean;
    groupNotifications: boolean;
    settlementNotifications: boolean;
    budgetAlerts: boolean;
    recurringReminders: boolean;
  };
  privacySettings: {
    profileVisibility: 'public' | 'groups_only' | 'private';
    allowInvitations: boolean;
  };
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      minlength: 3,
      maxlength: 32,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: { type: String, required: true, select: false },
    avatar: { type: String },
    upiId: { type: String, trim: true, maxlength: 100 },
    preferredCurrency: { type: String, default: 'INR' },
    locale: { type: String, default: 'en-IN' },
    timezone: { type: String, default: 'Asia/Kolkata' },
    role: { type: String, enum: ['user', 'admin'], default: 'user', index: true },
    accountStatus: {
      type: String,
      enum: ['active', 'suspended', 'deleted'],
      default: 'active',
      index: true,
    },
    emailVerified: { type: Boolean, default: false },
    preferences: {
      theme: { type: String, enum: ['light', 'dark', 'system'], default: 'system' },
      accentColor: {
        type: String,
        enum: ['neutral', 'teal', 'indigo', 'blue', 'rose', 'amber'],
        default: 'teal',
      },
      dateFormat: { type: String, default: 'DD/MM/YYYY' },
      numberFormat: { type: String, default: 'en-IN' },
      defaultSplitType: { type: String, default: 'equal' },
      defaultDashboardView: { type: String, default: 'overview' },
    },
    notificationSettings: {
      emailNotifications: { type: Boolean, default: true },
      inAppNotifications: { type: Boolean, default: true },
      groupNotifications: { type: Boolean, default: true },
      settlementNotifications: { type: Boolean, default: true },
      budgetAlerts: { type: Boolean, default: true },
      recurringReminders: { type: Boolean, default: true },
    },
    privacySettings: {
      profileVisibility: {
        type: String,
        enum: ['public', 'groups_only', 'private'],
        default: 'groups_only',
      },
      allowInvitations: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

export const User: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>('User', UserSchema);
