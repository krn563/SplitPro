import { z } from 'zod';
import { connectDB } from '@/lib/db/connection';
import { badRequest, created, handleApiError, notFound } from '@/lib/api/response';
import { requireUser } from '@/lib/auth/middleware';
import { currencyEnum } from '@/lib/validation/schemas';
import { User } from '@/models/User';
import { Friendship } from '@/models/Friendship';
import { Group } from '@/models/Group';
import { GroupMember } from '@/models/GroupMember';
import { Expense } from '@/models/Expense';
import { createGroupExpense } from '@/services/expense.service';
import { createNotification } from '@/services/notification.service';

const directExpenseSchema = z.object({
  identifier: z.string().trim().min(1), // email or username
  title: z.string().trim().min(1).max(200),
  totalAmountMinor: z.number().int().positive(),
  currency: currencyEnum.default('INR'),
  categoryName: z.string().trim().min(1).max(60).default('Food'),
  paidBy: z.enum(['me', 'them']).default('me'),
  splitType: z.enum(['equal', 'unequal', 'full']).default('equal'),
  myShareMinor: z.number().int().nonnegative().optional(),
  themShareMinor: z.number().int().nonnegative().optional(),
  expenseDate: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    const { user } = await requireUser();
    const input = directExpenseSchema.parse(await request.json());
    await connectDB();

    const lower = input.identifier.toLowerCase();
    const target = await User.findOne({
      $or: [{ email: lower }, { username: lower }],
      accountStatus: 'active',
    });

    if (!target) {
      return notFound('No active SplitPro user found with that email or username');
    }
    if (target._id.toString() === user._id.toString()) {
      return badRequest('You cannot add a direct expense with yourself');
    }

    const myId = user._id.toString();
    const targetId = target._id.toString();
    const payerId = input.paidBy === 'me' ? myId : targetId;

    let actualSplitType: 'equal' | 'unequal' = 'equal';
    let myShare = 0;
    let themShare = 0;

    if (input.splitType === 'full') {
      actualSplitType = 'unequal';
      if (input.paidBy === 'me') {
        myShare = 0;
        themShare = input.totalAmountMinor;
      } else {
        myShare = input.totalAmountMinor;
        themShare = 0;
      }
    } else if (input.splitType === 'unequal') {
      actualSplitType = 'unequal';
      myShare = input.myShareMinor ?? 0;
      themShare = input.themShareMinor ?? 0;
      if (myShare + themShare !== input.totalAmountMinor) {
        return badRequest('Your share and friend share must equal the total amount');
      }
    } else {
      const half = Math.floor(input.totalAmountMinor / 2);
      const remainder = input.totalAmountMinor - half * 2;
      myShare = half + remainder;
      themShare = half;
    }

    const existingFriendship = await Friendship.findOne({
      $or: [
        { requesterId: user._id, recipientId: target._id },
        { requesterId: target._id, recipientId: user._id },
      ],
    });

    // Case 1: Already accepted friends -> create approved expense directly in directGroupId
    if (
      existingFriendship &&
      existingFriendship.status === 'accepted' &&
      existingFriendship.directGroupId
    ) {
      const expense = await createGroupExpense({
        groupId: existingFriendship.directGroupId.toString(),
        actorId: myId,
        title: input.title,
        totalAmountMinor: input.totalAmountMinor,
        currency: input.currency,
        expenseDate: input.expenseDate ? new Date(input.expenseDate) : new Date(),
        categoryName: input.categoryName,
        splitType: actualSplitType,
        payerAllocations: [{ userId: payerId, amountMinor: input.totalAmountMinor }],
        participantIds: [myId, targetId],
        unequalAmountsMinor:
          actualSplitType === 'unequal' ? { [myId]: myShare, [targetId]: themShare } : undefined,
      });

      return created({ expense, requiresAcceptance: false });
    }

    // Case 2: Not yet friends -> create pending directGroupId + pending_acceptance Expense
    let directGroupId = existingFriendship?.directGroupId;
    if (!directGroupId) {
      const group = await Group.create({
        name: `${user.name} & ${target.name}`,
        description: 'Direct 1-on-1 friend expense ledger',
        category: 'friend',
        isDirect: true,
        ownerId: user._id,
        defaultCurrency: input.currency,
        privacy: 'private',
      });

      await GroupMember.create([
        { groupId: group._id, userId: user._id, role: 'owner', status: 'active' },
        { groupId: group._id, userId: target._id, role: 'admin', status: 'active' },
      ]);

      directGroupId = group._id;
    }

    if (!existingFriendship) {
      await Friendship.create({
        requesterId: user._id,
        recipientId: target._id,
        status: 'pending',
        directGroupId,
      });
    } else {
      existingFriendship.directGroupId = directGroupId;
      await existingFriendship.save();
    }

    const expense = await Expense.create({
      title: input.title,
      groupId: directGroupId,
      createdBy: user._id,
      expenseDate: input.expenseDate ? new Date(input.expenseDate) : new Date(),
      totalAmountMinor: input.totalAmountMinor,
      currency: input.currency,
      categoryName: input.categoryName,
      splitType: actualSplitType,
      payerAllocations: [{ userId: payerId, amountMinor: input.totalAmountMinor }],
      participantAllocations: [
        { userId: user._id, amountMinor: myShare, settledAmountMinor: 0 },
        { userId: target._id, amountMinor: themShare, settledAmountMinor: 0 },
      ],
      approvalStatus: 'pending_acceptance',
      pendingRecipientId: target._id,
      settlementStatus: 'unpaid',
      status: 'active',
    });

    await createNotification({
      userId: target._id,
      type: 'direct_expense_request',
      title: 'Direct expense confirmation',
      message: `${user.name} added "${input.title}" with you. Accept or decline on your Friends page.`,
      entityType: 'expense',
      entityId: expense._id,
      groupId: directGroupId,
    });

    return created({ expense, requiresAcceptance: true });
  } catch (err) {
    return handleApiError(err);
  }
}
