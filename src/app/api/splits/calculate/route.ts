import { z } from 'zod';
import { handleApiError, ok } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { calculateSplits } from '@/services/split.service';
import { currencyEnum, itemizedEntrySchema, splitTypeEnum } from '@/lib/validation/schemas';

const splitCalcSchema = z.object({
  totalAmountMinor: z.number().int().positive(),
  currency: currencyEnum.default('INR'),
  splitType: splitTypeEnum.default('equal'),
  participantIds: z.array(z.string().min(1)).min(1),
  unequalAmountsMinor: z.record(z.string(), z.number().int().nonnegative()).optional(),
  percentages: z.record(z.string(), z.number().nonnegative()).optional(),
  shares: z.record(z.string(), z.number().positive()).optional(),
  items: z.array(itemizedEntrySchema).optional(),
  taxMinor: z.number().int().nonnegative().optional(),
  tipMinor: z.number().int().nonnegative().optional(),
  discountMinor: z.number().int().nonnegative().optional(),
});

export async function POST(request: Request) {
  try {
    await requireUser();
    const input = splitCalcSchema.parse(await request.json());
    const result = calculateSplits(input);
    return ok(result);
  } catch (err) {
    return handleApiError(err);
  }
}
