import { z } from 'zod';
import { connectDB } from '@/lib/db/connection';
import { created, handleApiError, ok } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { currencyEnum, splitTypeEnum } from '@/lib/validation/schemas';
import { RecurringExpense } from '@/models/RecurringExpense';
import { GroupMember } from '@/models/GroupMember';

const recurringSchema = z.object({
  groupId: z.string().optional(),
  scope: z.enum(['group', 'personal']).default('personal'),
  title: z.string().trim().min(1).max(200),
  description: z.string().optional(),
  amountMinor: z.number().int().positive(),
  currency: currencyEnum.default('INR'),
  categoryName: z.string().default('Subscriptions'),
  splitType: splitTypeEnum.default('equal'),
  frequency: z.enum(['daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'custom']),
  interval: z.number().int().min(1).default(1),
  startDate: z.string(),
  endDate: z.string().optional(),
});

export async function GET() {
  try {
    const { user } = await requireUser();
    await connectDB();

    const memberships = await GroupMember.find({
      userId: user._id,
      status: 'active',
    }).lean();
    const groupIds = memberships.map((m) => m.groupId);

    const items = await RecurringExpense.find({
      $or: [{ createdBy: user._id }, { groupId: { $in: groupIds } }],
    })
      .sort({ nextOccurrence: 1 })
      .lean();

    return ok({ items });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user } = await requireUser();
    const input = recurringSchema.parse(await request.json());
    await connectDB();

    if (input.scope === 'group' && input.groupId) {
      await requireGroupMembership(input.groupId, user._id.toString());
    }

    const start = new Date(input.startDate);
    const item = await RecurringExpense.create({
      createdBy: user._id,
      groupId: input.groupId,
      scope: input.scope,
      template: {
        title: input.title,
        description: input.description,
        amountMinor: input.amountMinor,
        currency: input.currency,
        categoryName: input.categoryName,
        splitType: input.splitType,
        payerAllocations: [{ userId: user._id, amountMinor: input.amountMinor }],
        participantAllocations: [{ userId: user._id, amountMinor: input.amountMinor }],
      },
      recurrenceRule: {
        frequency: input.frequency,
        interval: input.interval,
        startDate: start,
        endDate: input.endDate ? new Date(input.endDate) : undefined,
      },
      nextOccurrence: start,
      status: 'active',
    });

    return created({ item });
  } catch (err) {
    return handleApiError(err);
  }
}
