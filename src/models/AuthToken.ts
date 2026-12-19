import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface IAuthToken extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  type: 'email_verification' | 'password_reset';
  tokenHash: string;
  usedAt?: Date;
  expiresAt: Date;
  createdAt: Date;
}

const AuthTokenSchema = new Schema<IAuthToken>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: {
      type: String,
      enum: ['email_verification', 'password_reset'],
      required: true,
    },
    tokenHash: { type: String, required: true, unique: true, index: true },
    usedAt: { type: Date },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const AuthToken: Model<IAuthToken> =
  mongoose.models.AuthToken || mongoose.model<IAuthToken>('AuthToken', AuthTokenSchema);
