import { connectDB } from '@/lib/db/connection';
import { created, handleApiError, ok } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { budgetSchema } from '@/lib/validation/schemas';
import { Budget } from '@/models/Budget';
import { PersonalExpense } from '@/models/PersonalExpense';
import { Expense } from '@/models/Expense';
import { GroupMember } from '@/models/GroupMember';

export async function GET() {
  try {
    const { user } = await requireUser();
    await connectDB();

    const memberships = await GroupMember.find({
      userId: user._id,
      status: 'active',
    })
      .select('groupId')
      .lean();
    const groupIds = memberships.map((m) => m.groupId);

    const budgets = await Budget.find({
      $or: [{ userId: user._id }, { groupId: { $in: groupIds } }],
    })
      .sort({ createdAt: -1 })
      .lean();

    const enriched = await Promise.all(
      budgets.map(async (b) => {
        let spentMinor = 0;
        const dateQuery = { $gte: b.startDate, $lte: b.endDate };

        if (b.groupId) {
          const exps = await Expense.find({
            groupId: b.groupId,
            status: 'active',
            expenseDate: dateQuery,
            ...(b.categoryName ? { categoryName: b.categoryName } : {}),
          })
            .select('totalAmountMinor')
            .lean();
          spentMinor = exps.reduce((s, e) => s + e.totalAmountMinor, 0);
        } else {
          const exps = await PersonalExpense.find({
            userId: user._id,
            type: 'expense',
            expenseDate: dateQuery,
            ...(b.categoryName ? { categoryName: b.categoryName } : {}),
          })
            .select('amountMinor')
            .lean();
          spentMinor = exps.reduce((s, e) => s + e.amountMinor, 0);
        }

        const percentage = Math.round((spentMinor / b.amountMinor) * 100);
        return {
          ...b,
          spentMinor,
          remainingMinor: Math.max(0, b.amountMinor - spentMinor),
          percentage,
          isOverBudget: spentMinor > b.amountMinor,
        };
      })
    );

    return ok({ budgets: enriched });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user } = await requireUser();
    const input = budgetSchema.parse(await request.json());
    await connectDB();

    if (input.groupId) {
      await requireGroupMembership(input.groupId, user._id.toString(), ['owner', 'admin']);
    }

    const budget = await Budget.create({
      userId: input.groupId ? undefined : user._id,
      groupId: input.groupId,
      scope: input.scope,
      name: input.name,
      amountMinor: input.amountMinor,
      currency: input.currency,
      categoryName: input.categoryName,
      startDate: new Date(input.startDate),
      endDate: new Date(input.endDate),
      period: input.period,
      alertThresholds: input.alertThresholds,
    });

    return created({ budget });
  } catch (err) {
    return handleApiError(err);
  }
}
