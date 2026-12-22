import mongoose from 'mongoose';
import { z } from 'zod';
import { connectDB } from '@/lib/db/connection';
import { badRequest, created, handleApiError, notFound, ok } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { currencyEnum, splitTypeEnum } from '@/lib/validation/schemas';
import { Friendship } from '@/models/Friendship';
import { GroupMember } from '@/models/GroupMember';
import { RecurringExpense } from '@/models/RecurringExpense';
import { calculateSplits, validatePayerAllocations } from '@/services/split.service';

const recurringSchema = z.object({
  groupId: z.string().optional(),
  friendId: z.string().optional(),
  scope: z.enum(['group', 'personal']).default('personal'),
  title: z.string().trim().min(1).max(200),
  description: z.string().optional(),
  amountMinor: z.number().int().positive(),
  currency: currencyEnum.default('INR'),
  categoryName: z.string().default('Subscriptions'),
  splitType: splitTypeEnum.default('equal'),
  payerId: z.string().optional(),
  payerAllocations: z
    .array(z.object({ userId: z.string(), amountMinor: z.number().int().nonnegative() }))
    .optional(),
  participantIds: z.array(z.string()).optional(),
  unequalAmountsMinor: z.record(z.string(), z.number().int().nonnegative()).optional(),
  percentages: z.record(z.string(), z.number().nonnegative()).optional(),
  shares: z.record(z.string(), z.number().positive()).optional(),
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
      .populate('groupId', 'name defaultCurrency isDirect')
      .populate('createdBy', 'name username')
      .populate('template.payerAllocations.userId', 'name username')
      .populate('template.participantAllocations.userId', 'name username')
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

    const myId = user._id.toString();
    let targetGroupId = input.groupId;
    let effectiveScope: 'group' | 'personal' = input.scope;

    // If a friendId is supplied, resolve the 1-on-1 directGroupId
    if (input.friendId) {
      const friendship = await Friendship.findOne({
        $or: [
          { requesterId: user._id, recipientId: input.friendId },
          { requesterId: input.friendId, recipientId: user._id },
        ],
        status: 'accepted',
      }).lean();

      if (!friendship || !friendship.directGroupId) {
        return notFound('Accepted friend relationship not found');
      }
      targetGroupId = friendship.directGroupId.toString();
      effectiveScope = 'group';
    }

    let payerAllocations: Array<{ userId: mongoose.Types.ObjectId; amountMinor: number }> = [
      { userId: user._id, amountMinor: input.amountMinor },
    ];
    let participantAllocations: Array<{
      userId: mongoose.Types.ObjectId;
      amountMinor: number;
      percentage?: number;
      shares?: number;
    }> = [{ userId: user._id, amountMinor: input.amountMinor }];

    if (effectiveScope === 'group') {
      if (!targetGroupId) {
        return badRequest('Please select a group or friend for a shared recurring expense');
      }
      await requireGroupMembership(targetGroupId, myId);

      const rawPayers =
        input.payerAllocations && input.payerAllocations.length > 0
          ? input.payerAllocations
          : [{ userId: input.payerId || myId, amountMinor: input.amountMinor }];

      const participantIds =
        input.participantIds && input.participantIds.length > 0
          ? Array.from(new Set(input.participantIds))
          : input.friendId
            ? [myId, input.friendId]
            : [myId];

      const allUserIds = Array.from(
        new Set([...rawPayers.map((p) => p.userId), ...participantIds])
      );

      const activeMembers = await GroupMember.find({
        groupId: targetGroupId,
        userId: { $in: allUserIds },
        status: 'active',
      }).lean();

      if (activeMembers.length !== allUserIds.length) {
        return badRequest('All payers and selected members must be active members of the group');
      }

      validatePayerAllocations(input.amountMinor, rawPayers);

      const splitResult = calculateSplits({
        totalAmountMinor: input.amountMinor,
        currency: input.currency,
        splitType: input.splitType,
        participantIds,
        unequalAmountsMinor: input.unequalAmountsMinor,
        percentages: input.percentages,
        shares: input.shares,
      });

      payerAllocations = rawPayers.map((p) => ({
        userId: new mongoose.Types.ObjectId(p.userId),
        amountMinor: p.amountMinor,
      }));

      participantAllocations = splitResult.allocations.map((a) => ({
        userId: new mongoose.Types.ObjectId(a.userId),
        amountMinor: a.amountMinor,
        percentage: a.percentage,
        shares: a.shares,
      }));
    }

    const start = new Date(input.startDate);
    const createdItem = await RecurringExpense.create({
      createdBy: user._id,
      groupId: targetGroupId ? new mongoose.Types.ObjectId(targetGroupId) : undefined,
      scope: effectiveScope,
      template: {
        title: input.title,
        description: input.description,
        amountMinor: input.amountMinor,
        currency: input.currency,
        categoryName: input.categoryName,
        splitType: effectiveScope === 'personal' ? 'equal' : input.splitType,
        payerAllocations,
        participantAllocations,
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

    const item = await RecurringExpense.findById(createdItem._id)
      .populate('groupId', 'name defaultCurrency isDirect')
      .populate('createdBy', 'name username')
      .populate('template.payerAllocations.userId', 'name username')
      .populate('template.participantAllocations.userId', 'name username')
      .lean();

    return created({ item });
  } catch (err) {
    return handleApiError(err);
  }
}
