import { connectDB } from '@/lib/db/connection';
import { created, handleApiError, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { personalExpenseSchema } from '@/lib/validation/schemas';
import { PersonalExpense } from '@/models/PersonalExpense';

export async function GET(request: Request) {
  try {
    const { user } = await requireUser();
    await connectDB();

    const url = new URL(request.url);
    const type = url.searchParams.get('type');
    const category = url.searchParams.get('category');
    const search = url.searchParams.get('search');

    const filter: Record<string, unknown> = { userId: user._id };
    if (type === 'expense' || type === 'income') filter.type = type;
    if (category) filter.categoryName = category;
    if (search) {
      const safeSearch = search.slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { title: { $regex: safeSearch, $options: 'i' } },
        { description: { $regex: safeSearch, $options: 'i' } },
      ];
    }

    const items = await PersonalExpense.find(filter).sort({ expenseDate: -1 }).limit(100).lean();
    return ok({ items });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user } = await requireUser();
    const input = personalExpenseSchema.parse(await request.json());
    await connectDB();

    const item = await PersonalExpense.create({
      userId: user._id,
      type: input.type,
      title: input.title,
      description: input.description,
      amountMinor: input.amountMinor,
      currency: input.currency,
      categoryName: input.categoryName,
      expenseDate: input.expenseDate ? new Date(input.expenseDate) : new Date(),
      tags: input.tags,
      paymentMethod: input.paymentMethod,
    });

    return created({ item });
  } catch (err) {
    return handleApiError(err);
  }
}
