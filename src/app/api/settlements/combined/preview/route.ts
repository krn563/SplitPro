import { z } from 'zod';
import { badRequest, handleApiError, ok } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { getGroupOutstandingDebts } from '@/services/settlement.service';
import { allocateSettlementAmount } from '@/services/settlement-allocation.service';

const previewSchema = z.object({
  groupId: z.string().min(1),
  recipientId: z.string().min(1),
  totalAmountMinor: z.number().int().positive(),
  expenseIds: z.array(z.string().min(1)).min(1),
  allocationMode: z.enum(['chronological', 'manual']).default('chronological'),
  manualAllocations: z.record(z.string(), z.number().int().nonnegative()).optional(),
});

export async function POST(request: Request) {
  try {
    const { user } = await requireUser();
    const input = previewSchema.parse(await request.json());

    await requireGroupMembership(input.groupId, user._id.toString());

    const debts = await getGroupOutstandingDebts(
      input.groupId,
      user._id.toString(),
      input.recipientId
    );
    const selectedSet = new Set(input.expenseIds);
    const selectedDebts = debts.filter(
      (d) => selectedSet.has(d.expenseId) && d.availableToPayMinor > 0
    );

    if (selectedDebts.length === 0) {
      return badRequest('No outstanding debt found for the selected expenses');
    }

    const allocations = allocateSettlementAmount(
      input.totalAmountMinor,
      selectedDebts.map((d) => ({
        expenseId: d.expenseId,
        outstandingMinor: d.availableToPayMinor,
        createdAt: new Date(d.expenseDate),
      })),
      input.allocationMode,
      input.manualAllocations
    );

    return ok({
      currency: selectedDebts[0].currency,
      totalAmountMinor: input.totalAmountMinor,
      allocations,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
