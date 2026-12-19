import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { Expense } from '@/models/Expense';
import { PersonalExpense } from '@/models/PersonalExpense';
import { SettlementTransaction } from '@/models/SettlementTransaction';
import { Budget } from '@/models/Budget';

export async function GET() {
  try {
    const { user } = await requireUser();

    const [expenses, personalExpenses, settlements, budgets] = await Promise.all([
      Expense.find({
        $or: [
          { createdBy: user._id },
          { 'payerAllocations.userId': user._id },
          { 'participantAllocations.userId': user._id },
        ],
      }).lean(),
      PersonalExpense.find({ userId: user._id }).lean(),
      SettlementTransaction.find({
        $or: [{ payerId: user._id }, { recipientId: user._id }],
      }).lean(),
      Budget.find({ userId: user._id }).lean(),
    ]);

    const payload = {
      exportedAt: new Date().toISOString(),
      user: {
        id: user._id.toString(),
        name: user.name,
        username: user.username,
        email: user.email,
        preferredCurrency: user.preferredCurrency,
      },
      expenses,
      personalExpenses,
      settlements,
      budgets,
    };

    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Content-Disposition': 'attachment; filename="splitpro-personal-export.json"',
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
