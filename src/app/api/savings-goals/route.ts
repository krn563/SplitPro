import { z } from 'zod';
import { connectDB } from '@/lib/db/connection';
import { created, handleApiError, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { currencyEnum } from '@/lib/validation/schemas';
import { SavingsGoal } from '@/models/SavingsGoal';

const goalSchema = z.object({
  name: z.string().trim().min(1).max(120),
  targetAmountMinor: z.number().int().positive(),
  currentAmountMinor: z.number().int().nonnegative().default(0),
  currency: currencyEnum.default('INR'),
  targetDate: z.string().optional(),
});

export async function GET() {
  try {
    const { user } = await requireUser();
    await connectDB();
    const goals = await SavingsGoal.find({ userId: user._id }).sort({ createdAt: -1 }).lean();
    return ok({ goals });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user } = await requireUser();
    const input = goalSchema.parse(await request.json());
    await connectDB();

    const goal = await SavingsGoal.create({
      userId: user._id,
      name: input.name,
      targetAmountMinor: input.targetAmountMinor,
      currentAmountMinor: input.currentAmountMinor,
      currency: input.currency,
      targetDate: input.targetDate ? new Date(input.targetDate) : undefined,
    });

    return created({ goal });
  } catch (err) {
    return handleApiError(err);
  }
}
