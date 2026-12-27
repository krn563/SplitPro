import { z } from 'zod';
import { handleApiError, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';

const prefsSchema = z.object({
  preferences: z
    .object({
      theme: z.enum(['light', 'dark', 'system']).optional(),
      accentColor: z.enum(['neutral', 'teal', 'indigo', 'blue', 'rose', 'amber']).optional(),
      dateFormat: z.string().optional(),
      numberFormat: z.string().optional(),
      defaultSplitType: z
        .enum(['equal', 'unequal', 'percentage', 'shares', 'exact', 'itemized', 'custom'])
        .optional(),
      defaultDashboardView: z.string().optional(),
    })
    .optional(),
  notificationSettings: z
    .object({
      emailNotifications: z.boolean().optional(),
      inAppNotifications: z.boolean().optional(),
      groupNotifications: z.boolean().optional(),
      settlementNotifications: z.boolean().optional(),
      budgetAlerts: z.boolean().optional(),
      recurringReminders: z.boolean().optional(),
    })
    .optional(),
  privacySettings: z
    .object({
      profileVisibility: z.enum(['public', 'groups_only', 'private']).optional(),
      allowInvitations: z.boolean().optional(),
    })
    .optional(),
});

export async function PATCH(request: Request) {
  try {
    const { user } = await requireUser();
    const input = prefsSchema.parse(await request.json());

    if (input.preferences) {
      Object.assign(user.preferences, input.preferences);
    }
    if (input.notificationSettings) {
      Object.assign(user.notificationSettings, input.notificationSettings);
    }
    if (input.privacySettings) {
      Object.assign(user.privacySettings, input.privacySettings);
    }

    await user.save();

    return ok({
      preferences: user.preferences,
      notificationSettings: user.notificationSettings,
      privacySettings: user.privacySettings,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
