import { z } from 'zod';
import { created, handleApiError, ok } from '@/lib/api/response';
import { requireGroupMembership, requireUser } from '@/lib/auth/middleware';
import { Comment } from '@/models/Comment';

const createCommentSchema = z.object({
  entityType: z.enum(['expense', 'group', 'settlement']),
  entityId: z.string().min(1),
  groupId: z.string().min(1),
  content: z.string().trim().min(1).max(2000),
  parentCommentId: z.string().optional(),
});

export async function GET(request: Request) {
  try {
    const { user } = await requireUser();
    const url = new URL(request.url);
    const entityType = url.searchParams.get('entityType') ?? 'expense';
    const entityId = url.searchParams.get('entityId');
    const groupId = url.searchParams.get('groupId');

    if (!entityId || !groupId) {
      return ok({ comments: [] });
    }

    await requireGroupMembership(groupId, user._id.toString());

    const comments = await Comment.find({ entityType, entityId, groupId })
      .sort({ createdAt: 1 })
      .populate('userId', 'name username avatar')
      .lean();

    return ok({ comments });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { user } = await requireUser();
    const input = createCommentSchema.parse(await request.json());
    await requireGroupMembership(input.groupId, user._id.toString());

    const comment = await Comment.create({
      ...input,
      userId: user._id,
    });

    const populated = await comment.populate('userId', 'name username avatar');
    return created({ comment: populated });
  } catch (err) {
    return handleApiError(err);
  }
}
