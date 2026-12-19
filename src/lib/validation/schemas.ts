import { z } from 'zod';

export const currencyEnum = z.enum([
  'INR',
  'USD',
  'EUR',
  'GBP',
  'CAD',
  'AUD',
  'JPY',
  'SGD',
  'AED',
]);

export const splitTypeEnum = z.enum([
  'equal',
  'unequal',
  'percentage',
  'shares',
  'exact',
  'itemized',
  'custom',
]);

export const paymentMethodEnum = z.enum(['cash', 'bank_transfer', 'upi', 'other']);

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'Username must be at least 3 characters')
    .max(32)
    .regex(/^[a-z0-9_.-]+$/, 'Username may only contain letters, numbers, _, ., and -'),
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Password must contain an uppercase letter')
    .regex(/[a-z]/, 'Password must contain a lowercase letter')
    .regex(/[0-9]/, 'Password must contain a number'),
  preferredCurrency: currencyEnum.optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
  rememberMe: z.boolean().optional(),
});

export const createGroupSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional(),
  category: z
    .enum([
      'trip',
      'roommates',
      'family',
      'couple',
      'party',
      'event',
      'project',
      'household',
      'general',
    ])
    .default('general'),
  defaultCurrency: currencyEnum.default('INR'),
  privacy: z.enum(['private', 'invite_only', 'public']).default('invite_only'),
  tripMetadata: z
    .object({
      startDate: z.string().optional(),
      endDate: z.string().optional(),
      destination: z.string().optional(),
      budgetMinor: z.number().int().nonnegative().optional(),
    })
    .optional(),
});

export const updateGroupSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(500).optional(),
  category: z
    .enum([
      'trip',
      'roommates',
      'family',
      'couple',
      'party',
      'event',
      'project',
      'household',
      'general',
    ])
    .optional(),
  defaultCurrency: currencyEnum.optional(),
  privacy: z.enum(['private', 'invite_only', 'public']).optional(),
  archived: z.boolean().optional(),
  settings: z
    .object({
      simplifyDebts: z.boolean().optional(),
      requireExpenseApproval: z.boolean().optional(),
      allowMembersToInvite: z.boolean().optional(),
      allowMembersToEditAnyExpense: z.boolean().optional(),
    })
    .optional(),
});

export const payerAllocationSchema = z.object({
  userId: z.string().min(1),
  amountMinor: z.number().int().nonnegative(),
});

export const itemizedEntrySchema = z.object({
  name: z.string().trim().min(1).max(120),
  quantity: z.number().int().min(1),
  unitPriceMinor: z.number().int().nonnegative(),
  taxMinor: z.number().int().nonnegative().optional().default(0),
  discountMinor: z.number().int().nonnegative().optional().default(0),
  assignedUserIds: z.array(z.string().min(1)).min(1),
});

export const createExpenseSchema = z.object({
  groupId: z.string().min(1),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).optional(),
  notes: z.string().trim().max(2000).optional(),
  totalAmountMinor: z.number().int().positive(),
  currency: currencyEnum.default('INR'),
  expenseDate: z.string().optional(),
  categoryName: z.string().trim().min(1).max(60).default('Miscellaneous'),
  tags: z.array(z.string().trim().max(40)).optional().default([]),
  splitType: splitTypeEnum.default('equal'),
  payerAllocations: z.array(payerAllocationSchema).min(1),
  participantIds: z.array(z.string().min(1)).min(1),
  unequalAmountsMinor: z.record(z.string(), z.number().int().nonnegative()).optional(),
  percentages: z.record(z.string(), z.number().nonnegative()).optional(),
  shares: z.record(z.string(), z.number().positive()).optional(),
  items: z.array(itemizedEntrySchema).optional(),
  taxMinor: z.number().int().nonnegative().optional().default(0),
  tipMinor: z.number().int().nonnegative().optional().default(0),
  discountMinor: z.number().int().nonnegative().optional().default(0),
  receiptReferences: z.array(z.string()).optional().default([]),
});

export const partialPaymentSchema = z.object({
  payerId: z.string().min(1).optional(),
  recipientId: z.string().min(1),
  amountMinor: z.number().int().positive(),
  paymentMethod: paymentMethodEnum.default('upi'),
  paymentDate: z.string().optional(),
  paymentReference: z.string().trim().max(150).optional(),
  notes: z.string().trim().max(1000).optional(),
  idempotencyKey: z.string().trim().max(120).optional(),
});

export const combinedSettlementSchema = z.object({
  groupId: z.string().min(1),
  recipientId: z.string().min(1),
  totalAmountMinor: z.number().int().positive(),
  expenseIds: z.array(z.string().min(1)).min(1),
  allocationMode: z.enum(['chronological', 'manual']).default('chronological'),
  manualAllocations: z.record(z.string(), z.number().int().nonnegative()).optional(),
  paymentMethod: paymentMethodEnum.default('upi'),
  paymentDate: z.string().optional(),
  paymentReference: z.string().trim().max(150).optional(),
  notes: z.string().trim().max(1000).optional(),
  idempotencyKey: z.string().trim().max(120).optional(),
});

export const personalExpenseSchema = z.object({
  type: z.enum(['expense', 'income']).default('expense'),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).optional(),
  amountMinor: z.number().int().positive(),
  currency: currencyEnum.default('INR'),
  categoryName: z.string().trim().min(1).max(60).default('Miscellaneous'),
  expenseDate: z.string().optional(),
  tags: z.array(z.string()).optional().default([]),
  paymentMethod: z.string().optional().default('upi'),
});

export const budgetSchema = z.object({
  scope: z.enum(['personal', 'group', 'category', 'trip', 'event']).default('personal'),
  groupId: z.string().optional(),
  name: z.string().trim().min(1).max(120),
  amountMinor: z.number().int().positive(),
  currency: currencyEnum.default('INR'),
  categoryName: z.string().optional(),
  startDate: z.string(),
  endDate: z.string(),
  period: z.enum(['weekly', 'monthly', 'quarterly', 'yearly', 'custom']).default('monthly'),
  alertThresholds: z.array(z.number().min(1).max(100)).optional().default([75, 90, 100]),
});
