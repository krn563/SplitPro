export type CurrencyCode =
  | 'INR'
  | 'USD'
  | 'EUR'
  | 'GBP'
  | 'CAD'
  | 'AUD'
  | 'JPY'
  | 'SGD'
  | 'AED';

export type GroupRole = 'owner' | 'admin' | 'member';

export type SplitType =
  | 'equal'
  | 'unequal'
  | 'percentage'
  | 'shares'
  | 'exact'
  | 'itemized'
  | 'custom';

export type ExpenseSettlementStatus =
  | 'unpaid'
  | 'partially_paid'
  | 'fully_paid'
  | 'pending_confirmation'
  | 'disputed';

export type SettlementTransactionStatus =
  | 'suggested'
  | 'pending'
  | 'partially_paid'
  | 'paid'
  | 'confirmed'
  | 'cancelled'
  | 'disputed';

export type PaymentMethod = 'cash' | 'bank_transfer' | 'upi' | 'other';

export interface PayerAllocation {
  userId: string;
  amountMinor: number;
}

export interface ParticipantAllocation {
  userId: string;
  amountMinor: number;
  percentage?: number;
  shares?: number;
}

export interface ItemizedEntry {
  name: string;
  quantity: number;
  unitPriceMinor: number;
  taxMinor?: number;
  discountMinor?: number;
  assignedUserIds: string[];
}

export interface SplitCalculationInput {
  totalAmountMinor: number;
  currency: CurrencyCode;
  splitType: SplitType;
  participantIds: string[];
  unequalAmountsMinor?: Record<string, number>;
  percentages?: Record<string, number>;
  shares?: Record<string, number>;
  items?: ItemizedEntry[];
  taxMinor?: number;
  tipMinor?: number;
  discountMinor?: number;
}

export interface SplitCalculationResult {
  allocations: ParticipantAllocation[];
  totalAmountMinor: number;
  currency: CurrencyCode;
  splitType: SplitType;
}

export interface SettlementAllocationInput {
  expenseId: string;
  outstandingMinor: number;
  createdAt: Date;
  requestedAmountMinor?: number;
}

export interface SettlementAllocationOutput {
  expenseId: string;
  amountMinor: number;
  previousOutstandingAmountMinor: number;
  remainingOutstandingAmountMinor: number;
  allocationStatus: 'partial' | 'full';
}

export interface SimplifiedTransfer {
  fromUserId: string;
  toUserId: string;
  amountMinor: number;
  currency: CurrencyCode;
}
