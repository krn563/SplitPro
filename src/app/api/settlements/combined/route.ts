import { created, handleApiError } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { combinedSettlementSchema } from '@/lib/validation/schemas';
import { recordCombinedSettlement } from '@/services/settlement.service';

export async function POST(request: Request) {
  try {
    const { user } = await requireUser();
    const input = combinedSettlementSchema.parse(await request.json());

    await requireGroupMembership(input.groupId, user._id.toString());

    const transaction = await recordCombinedSettlement({
      groupId: input.groupId,
      payerId: user._id.toString(),
      recipientId: input.recipientId,
      totalAmountMinor: input.totalAmountMinor,
      expenseIds: input.expenseIds,
      allocationMode: input.allocationMode,
      manualAllocations: input.manualAllocations,
      paymentMethod: input.paymentMethod,
      paymentDate: input.paymentDate ? new Date(input.paymentDate) : new Date(),
      paymentReference: input.paymentReference,
      notes: input.notes,
      idempotencyKey: input.idempotencyKey,
      createdBy: user._id.toString(),
    });

    return created({ transaction });
  } catch (err) {
    return handleApiError(err);
  }
}
