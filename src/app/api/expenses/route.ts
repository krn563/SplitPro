import { connectDB } from '@/lib/db/connection';
import { created, handleApiError, ok } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { createExpenseSchema } from '@/lib/validation/schemas';
import { Expense } from '@/models/Expense';
import { GroupMember } from '@/models/GroupMember';
import { createGroupExpense } from '@/services/expense.service';

export async function GET(request: Request) {
  try {
    const { user } = await requireUser();
    await connectDB();

    const url = new URL(request.url);
    const groupId = url.searchParams.get('groupId');
    const category = url.searchParams.get('category');
    const settlementStatus = url.searchParams.get('settlementStatus');
    const search = url.searchParams.get('search');
    const page = Math.max(Number(url.searchParams.get('page') ?? 1), 1);
    const limit = Math.min(Number(url.searchParams.get('limit') ?? 20), 100);
    const skipCount = url.searchParams.get('skipCount') === 'true';

    const filter: Record<string, unknown> = { status: 'active' };
    let membershipPromise: Promise<unknown> = Promise.resolve();

    if (groupId) {
      filter.groupId = groupId;
      membershipPromise = requireGroupMembership(groupId, user._id.toString());
    } else {
      const memberships = await GroupMember.find({
        userId: user._id,
        status: 'active',
      })
        .select('groupId')
        .lean();
      filter.groupId = { $in: memberships.map((m) => m.groupId.toString()) };
    }

    if (category) filter.categoryName = category;
    if (settlementStatus) filter.settlementStatus = settlementStatus;
    if (search) {
      const safeSearch = search.slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { title: { $regex: safeSearch, $options: 'i' } },
        { description: { $regex: safeSearch, $options: 'i' } },
        { tags: { $regex: safeSearch, $options: 'i' } },
      ];
    }

    const [, expenses, total] = await Promise.all([
      membershipPromise,
      Expense.find(filter)
        .select('-history -items')
        .sort({ expenseDate: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('groupId', 'name defaultCurrency')
        .populate('createdBy', 'name username')
        .populate('payerAllocations.userId', 'name username')
        .populate('participantAllocations.userId', 'name username')
        .lean(),
      skipCount ? Promise.resolve(0) : Expense.countDocuments(filter),
    ]);

    return ok({
      expenses,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user } = await requireUser();
    const input = createExpenseSchema.parse(await request.json());

    await requireGroupMembership(input.groupId, user._id.toString());

    const expense = await createGroupExpense({
      ...input,
      actorId: user._id.toString(),
      expenseDate: input.expenseDate ? new Date(input.expenseDate) : new Date(),
    });

    return created({ expense });
  } catch (err) {
    return handleApiError(err);
  }
}
