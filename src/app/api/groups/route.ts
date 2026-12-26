import { connectDB } from '@/lib/db/connection';
import { created, handleApiError, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { createGroupSchema } from '@/lib/validation/schemas';
import { Group } from '@/models/Group';
import { GroupMember } from '@/models/GroupMember';
import { Expense } from '@/models/Expense';
import { ExpenseSettlementAllocation } from '@/models/ExpenseSettlementAllocation';
import { computeGroupNetBalances } from '@/services/balance.service';
import { logActivity } from '@/services/notification.service';

export async function GET(request: Request) {
  try {
    const { user } = await requireUser();
    const url = new URL(request.url);
    const includeArchived = url.searchParams.get('includeArchived') === 'true';

    await connectDB();
    const memberships = await GroupMember.find({
      userId: user._id,
      status: 'active',
    }).lean();

    const groupIds = memberships.map((m) => m.groupId);
    const groups = await Group.find({
      _id: { $in: groupIds },
      isDirect: { $ne: true },
      ...(includeArchived ? {} : { archived: false }),
    })
      .sort({ updatedAt: -1 })
      .lean();

    const [memberCounts, expenses, allocations] = await Promise.all([
      GroupMember.aggregate([
        { $match: { groupId: { $in: groupIds }, status: 'active' } },
        { $group: { _id: '$groupId', count: { $sum: 1 } } },
      ]),
      Expense.find({ groupId: { $in: groupIds }, status: 'active' })
        .select('groupId totalAmountMinor currency groupCurrencyAmountMinor payerAllocations participantAllocations')
        .lean(),
      ExpenseSettlementAllocation.find({
        groupId: { $in: groupIds },
        status: 'confirmed',
      })
        .select('groupId expenseId payerId recipientId amountMinor status')
        .lean(),
    ]);

    const countMap = new Map<string, number>(
      memberCounts.map((c: { _id: { toString(): string }; count: number }) => [
        c._id.toString(),
        c.count,
      ])
    );

    const roleMap = new Map(memberships.map((m) => [m.groupId.toString(), m.role]));

    const result = groups.map((g) => {
      const gid = g._id.toString();
      const gExpenses = expenses.filter((e) => e.groupId.toString() === gid);
      const gAllocations = allocations.filter((a) => a.groupId.toString() === gid);
      const netMap = computeGroupNetBalances(gExpenses, gAllocations, g.defaultCurrency);
      const totalSpendingMinor = gExpenses.reduce(
        (sum, e) => sum + (e.groupCurrencyAmountMinor ?? e.totalAmountMinor),
        0
      );

      return {
        ...g,
        id: gid,
        myRole: roleMap.get(gid) ?? 'member',
        memberCount: countMap.get(gid) ?? 1,
        totalSpendingMinor,
        myBalanceMinor: netMap.get(user._id.toString()) ?? 0,
      };
    });

    return ok({ groups: result });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user } = await requireUser();
    const input = createGroupSchema.parse(await request.json());
    await connectDB();

    const group = await Group.create({
      name: input.name,
      description: input.description,
      category: input.category,
      ownerId: user._id,
      defaultCurrency: input.defaultCurrency,
      privacy: input.privacy,
      tripMetadata: input.tripMetadata
        ? {
            ...input.tripMetadata,
            startDate: input.tripMetadata.startDate
              ? new Date(input.tripMetadata.startDate)
              : undefined,
            endDate: input.tripMetadata.endDate
              ? new Date(input.tripMetadata.endDate)
              : undefined,
          }
        : undefined,
    });

    await GroupMember.create({
      groupId: group._id,
      userId: user._id,
      role: 'owner',
      status: 'active',
    });

    await logActivity({
      actorId: user._id,
      groupId: group._id,
      entityType: 'group',
      entityId: group._id,
      action: 'group_created',
      summary: `Created group "${group.name}"`,
    });

    return created({ group: { ...group.toObject(), id: group._id.toString() } });
  } catch (err) {
    return handleApiError(err);
  }
}
