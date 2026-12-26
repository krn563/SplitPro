import { z } from 'zod';
import { handleApiError, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { clearSessionCookie } from '@/lib/auth/session';
import { User } from '@/models/User';
import { Session } from '@/models/Session';

const updateMeSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  username: z.string().trim().toLowerCase().min(3).max(32).optional(),
  avatar: z.string().url().optional().or(z.literal('')),
  upiId: z
    .string()
    .trim()
    .max(100)
    .regex(/^[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9]{2,}$/, 'Enter a valid UPI ID (e.g., name@upi)')
    .optional()
    .or(z.literal('')),
  preferredCurrency: z.enum(['INR', 'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'SGD', 'AED']).optional(),
  locale: z.string().optional(),
  timezone: z.string().optional(),
});

export async function GET() {
  try {
    const { user } = await requireUser();
    return ok({
      user: {
        id: user._id.toString(),
        name: user.name,
        username: user.username,
        email: user.email,
        avatar: user.avatar,
        upiId: user.upiId,
        preferredCurrency: user.preferredCurrency,
        locale: user.locale,
        timezone: user.timezone,
        role: user.role,
        accountStatus: user.accountStatus,
        emailVerified: user.emailVerified,
        preferences: user.preferences,
        notificationSettings: user.notificationSettings,
        privacySettings: user.privacySettings,
        createdAt: user.createdAt,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const { user } = await requireUser();
    const input = updateMeSchema.parse(await request.json());

    if (input.name !== undefined) user.name = input.name;
    if (input.username !== undefined) user.username = input.username;
    if (input.avatar !== undefined) user.avatar = input.avatar || undefined;
    if (input.upiId !== undefined) user.upiId = input.upiId || undefined;
    if (input.preferredCurrency !== undefined) user.preferredCurrency = input.preferredCurrency;
    if (input.locale !== undefined) user.locale = input.locale;
    if (input.timezone !== undefined) user.timezone = input.timezone;

    await user.save();

    return ok({
      user: {
        id: user._id.toString(),
        name: user.name,
        username: user.username,
        email: user.email,
        avatar: user.avatar,
        upiId: user.upiId,
        preferredCurrency: user.preferredCurrency,
        locale: user.locale,
        timezone: user.timezone,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE() {
  try {
    const { user } = await requireUser();
    await User.updateOne(
      { _id: user._id },
      { $set: { accountStatus: 'deleted', email: `deleted_${user._id}@splitpro.invalid` } }
    );
    await Session.updateMany({ userId: user._id }, { $set: { revokedAt: new Date() } });
    await clearSessionCookie();
    return ok({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
