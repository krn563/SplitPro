'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Bell,
  CalendarClock,
  Check,
  Copy,
  Layers,
  Link2,
  LogOut,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  Settings,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, Input, Modal, Select } from '@/components/ui/primitives';
import { DateTime12hInput } from '@/components/ui/DateTime12hInput';
import {
  TimeFrameFilterBar,
  isWithinDateRange,
  matchesDirectionFilters,
  type ExpenseDirectionFilter,
  type ExpenseStatusFilter,
} from '@/components/ui/TimeFrameFilterBar';
import { CategoryIcon, GroupIcon } from '@/components/ui/CategoryIcon';
import { DetailHeroSkeleton, ListSkeleton, CardGridSkeleton } from '@/components/ui/Skeleton';
import { UpiPayBox } from '@/components/settlement/UpiPayBox';
import { WhatsAppSummaryModal } from '@/components/settlement/WhatsAppSummaryModal';
import { ExpenseDetailModal } from '@/components/expense/ExpenseDetailModal';
import { useApp } from '@/components/providers/AppProviders';
import { apiFetch, formatCurrency, formatDate, formatDateTime } from '@/lib/utils';
import { toMinorUnits, toMajorUnits } from '@/lib/currency';
import type { CurrencyCode, SplitType } from '@/types';

interface MemberItem {
  _id: string;
  role: string;
  userId: {
    _id: string;
    name: string;
    username: string;
    email: string;
    upiId?: string;
  };
}

interface ExpenseItem {
  _id: string;
  title: string;
  totalAmountMinor: number;
  currency: CurrencyCode;
  categoryName: string;
  expenseDate: string;
  splitType: SplitType;
  settlementStatus: string;
  settledAmountMinor: number;
  createdBy?: { _id: string; name: string };
  payerAllocations: Array<{ userId: { _id: string; name: string }; amountMinor: number }>;
  participantAllocations: Array<{ userId: { _id: string; name: string }; amountMinor: number }>;
  items?: Array<{
    name: string;
    quantity: number;
    unitPriceMinor: number;
    assignedUserIds: string[];
  }>;
  taxMinor?: number;
  tipMinor?: number;
  discountMinor?: number;
}

interface OutstandingDebt {
  expenseId: string;
  title: string;
  expenseDate: string;
  currency: CurrencyCode;
  debtorId: string;
  creditorId: string;
  originalDebtMinor: number;
  confirmedPaidMinor: number;
  pendingPaidMinor: number;
  remainingMinor: number;
  availableToPayMinor: number;
}

interface DailySuggestion {
  dateKey: string;
  recipientId: string;
  currency: CurrencyCode;
  expenseCount: number;
  totalAmountMinor: number;
  expenseIds: string[];
  expenseTitles: string[];
}

export default function GroupDetailPage() {
  const { groupId } = useParams<{ groupId: string }>();
  const router = useRouter();
  const { user, toast } = useApp();
  const qc = useQueryClient();

  const [tab, setTab] = useState<'expenses' | 'settlements' | 'balances'>('expenses');

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (t === 'settlements' || t === 'balances' || t === 'expenses') {
      setTab(t);
    }
  }, []);
  const [addExpenseOpen, setAddExpenseOpen] = useState(false);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [showMembersOpen, setShowMembersOpen] = useState(false);
  const [groupSettingsOpen, setGroupSettingsOpen] = useState(false);
  const [deleteGroupConfirmOpen, setDeleteGroupConfirmOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);

  const [groupForm, setGroupForm] = useState({
    name: '',
    description: '',
    category: 'general',
    defaultCurrency: 'INR',
    privacy: 'invite_only',
    simplifyDebts: true,
    allowMembersToInvite: true,
  });
  const [deleteExpenseTarget, setDeleteExpenseTarget] = useState<ExpenseItem | null>(null);
  const [partialModal, setPartialModal] = useState<OutstandingDebt | null>(null);
  const [combinedOpen, setCombinedOpen] = useState(false);
  const [whatsappOpen, setWhatsappOpen] = useState(false);
  const [detailExpenseId, setDetailExpenseId] = useState<string | null>(null);
  const [multiSelectedIds, setMultiSelectedIds] = useState<string[]>([]);
  const [multiSettleOpen, setMultiSettleOpen] = useState(false);
  const [duesDetailUserId, setDuesDetailUserId] = useState<string | null>(null);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [directionFilters, setDirectionFilters] = useState<ExpenseDirectionFilter[]>([]);
  const [statusFilters, setStatusFilters] = useState<ExpenseStatusFilter[]>([]);
  const [categoryFilters, setCategoryFilters] = useState<string[]>([]);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  // Add Member state
  const [memberIdentifier, setMemberIdentifier] = useState('');
  const [shareInviteUrl, setShareInviteUrl] = useState('');

  // Add / Edit Expense state
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [expTitle, setExpTitle] = useState('');
  const [expAmountMajor, setExpAmountMajor] = useState('');
  const [expCategory, setExpCategory] = useState('Food');
  const [expDateIso, setExpDateIso] = useState(() => new Date().toISOString());
  const [editDateTarget, setEditDateTarget] = useState<ExpenseItem | null>(null);
  const [editDateIso, setEditDateIso] = useState('');
  const [expSplitType, setExpSplitType] = useState<SplitType>('equal');
  const [payerMode, setPayerMode] = useState<'single' | 'multiple'>('single');
  const [expPayerId, setExpPayerId] = useState('');
  const [multiPayers, setMultiPayers] = useState<Record<string, string>>({});
  const [expParticipants, setExpParticipants] = useState<string[]>([]);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [billItems, setBillItems] = useState<
    Array<{ name: string; quantity: string; unitPriceMajor: string; assignedUserIds: string[] }>
  >([]);
  const [billTaxMajor, setBillTaxMajor] = useState('');
  const [billTipMajor, setBillTipMajor] = useState('');
  const [billDiscountMajor, setBillDiscountMajor] = useState('');

  // Partial Payment state
  const [partialAmountMajor, setPartialAmountMajor] = useState('');
  const [partialMethod, setPartialMethod] = useState<'upi' | 'cash' | 'bank_transfer' | 'other'>('upi');
  const [partialRef, setPartialRef] = useState('');

  // Combined Settlement state
  const [combinedRecipientId, setCombinedRecipientId] = useState('');
  const [selectedExpenseIds, setSelectedExpenseIds] = useState<string[]>([]);
  const [combinedAmountMajor, setCombinedAmountMajor] = useState('');
  const [combinedMode, setCombinedMode] = useState<'chronological' | 'manual'>('chronological');

  const { data: groupData, isLoading } = useQuery({
    queryKey: ['group', groupId],
    queryFn: () =>
      apiFetch<{
        group: {
          id: string;
          name: string;
          category: string;
          defaultCurrency: CurrencyCode;
          description?: string;
          privacy?: string;
          archived?: boolean;
          settings?: { simplifyDebts?: boolean; allowMembersToInvite?: boolean };
          myRole?: string;
          isDirect?: boolean;
        };
        members: MemberItem[];
      }>(`/api/groups/${groupId}`),
  });

  const { data: membersDetailData } = useQuery({
    queryKey: ['group-members-detail', groupId],
    queryFn: () =>
      apiFetch<{
        members: Array<MemberItem & { joinedAt?: string }>;
        pendingInvitations: Array<{
          _id: string;
          role: string;
          invitedEmail?: string;
          invitedUserId?: { name: string; username: string; email: string };
        }>;
      }>(`/api/groups/${groupId}/members`),
    enabled: showMembersOpen,
  });

  const { data: expensesData, isLoading: loadingExpenses } = useQuery({
    queryKey: ['group-expenses', groupId],
    queryFn: () =>
      apiFetch<{ expenses: ExpenseItem[] }>(
        `/api/expenses?groupId=${groupId}&limit=50&skipCount=true`
      ),
  });

  const { data: balancesData, isLoading: loadingBalances } = useQuery({
    queryKey: ['group-balances', groupId],
    queryFn: () =>
      apiFetch<{
        currency: CurrencyCode;
        memberBalances: Array<{ userId: string; name: string; username: string; netBalanceMinor: number }>;
        simplifiedPlan: Array<{ fromUserId: string; toUserId: string; amountMinor: number; currency: CurrencyCode }>;
      }>(`/api/groups/${groupId}/balances`),
    enabled: tab === 'balances' || whatsappOpen,
  });

  const { data: outstandingData } = useQuery({
    queryKey: ['group-outstanding', groupId],
    queryFn: () =>
      apiFetch<{
        outstandingDebts: OutstandingDebt[];
        owedToMeDebts: OutstandingDebt[];
        dailySuggestions: DailySuggestion[];
      }>(`/api/groups/${groupId}/outstanding-expenses`),
  });

  const { data: settlementsData, isLoading: loadingSettlements } = useQuery({
    queryKey: ['group-settlements', groupId],
    queryFn: () =>
      apiFetch<{
        settlements: Array<{
          _id: string;
          payerId: { _id: string; name: string };
          recipientId: { _id: string; name: string };
          totalAmountMinor: number;
          currency: CurrencyCode;
          transactionType: string;
          status: string;
          paymentMethod: string;
          paymentDate: string;
          allocations: Array<{
            expenseId: { _id: string; title: string };
            amountMinor: number;
            allocationStatus: string;
          }>;
        }>;
      }>(`/api/groups/${groupId}/settlements`),
    enabled: tab === 'settlements',
  });

  const members = groupData?.members ?? [];
  const currency = groupData?.group.defaultCurrency ?? 'INR';
  const memberNameMap = useMemo(() => {
    const map = new Map<string, string>();
    members.forEach((m) => map.set(m.userId._id, m.userId.name));
    return map;
  }, [members]);
  const memberUpiMap = useMemo(() => {
    const map = new Map<string, string | undefined>();
    members.forEach((m) => map.set(m.userId._id, m.userId.upiId));
    return map;
  }, [members]);

  const whatsappSummaryText = useMemo(() => {
    const grpName = groupData?.group.name ?? 'Group';
    const totalSpend = (expensesData?.expenses ?? []).reduce(
      (sum, e) => sum + e.totalAmountMinor,
      0
    );
    const lines: string[] = [
      `*SplitPro Summary — ${grpName}*`,
      `Total Group Spend: ${formatCurrency(totalSpend, currency)} (${members.length} members)`,
      '',
    ];

    const plan = balancesData?.simplifiedPlan ?? [];
    if (plan.length > 0) {
      lines.push('*Simplified Settlement Plan:*');
      for (const tx of plan) {
        const fromName = memberNameMap.get(tx.fromUserId) ?? 'Member';
        const toName = memberNameMap.get(tx.toUserId) ?? 'Member';
        const toUpi = memberUpiMap.get(tx.toUserId);
        const upiSuffix = toUpi ? ` (UPI: ${toUpi})` : '';
        lines.push(
          `• ${fromName} → ${toName}: *${formatCurrency(tx.amountMinor, tx.currency)}*${upiSuffix}`
        );
      }
    } else {
      lines.push('All group balances are settled! 🎉');
    }

    const nonZeroBalances = (balancesData?.memberBalances ?? []).filter(
      (b) => b.netBalanceMinor !== 0
    );
    if (nonZeroBalances.length > 0) {
      lines.push('', '*Member Net Balances:*');
      for (const b of nonZeroBalances) {
        lines.push(`• ${b.name}: ${formatCurrency(b.netBalanceMinor, currency, true)}`);
      }
    }

    return lines.join('\n');
  }, [groupData?.group.name, expensesData?.expenses, members.length, balancesData, currency, memberNameMap, memberUpiMap]);

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['group-expenses', groupId] });
    qc.invalidateQueries({ queryKey: ['group-balances', groupId] });
    qc.invalidateQueries({ queryKey: ['group-outstanding', groupId] });
    qc.invalidateQueries({ queryKey: ['group-settlements', groupId] });
    qc.invalidateQueries({ queryKey: ['financial-summary'] });
    qc.invalidateQueries({ queryKey: ['friends'] });
    qc.invalidateQueries({ queryKey: ['friend-detail'] });
  };

  const addMember = useMutation({
    mutationFn: () =>
      apiFetch(`/api/groups/${groupId}/members`, {
        method: 'POST',
        body: JSON.stringify({ identifier: memberIdentifier }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['group', groupId] });
      qc.invalidateQueries({ queryKey: ['group-members-detail', groupId] });
      setAddMemberOpen(false);
      setMemberIdentifier('');
      toast('Invitation sent! They will join once they confirm.', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const generateInviteLink = useMutation({
    mutationFn: () =>
      apiFetch<{ inviteToken: string }>(`/api/groups/${groupId}/invitations`, {
        method: 'POST',
        body: JSON.stringify({ role: 'member' }),
      }),
    onSuccess: (res) => {
      const url = `${window.location.origin}/invite/${res.inviteToken}`;
      setShareInviteUrl(url);
      toast('Shareable invite link generated!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const leaveGroup = useMutation({
    mutationFn: () =>
      apiFetch(`/api/groups/${groupId}/members/${user?.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['groups'] });
      qc.invalidateQueries({ queryKey: ['financial-summary'] });
      toast('You have left the group', 'info');
      router.push('/groups');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const removeMember = useMutation({
    mutationFn: (memberId: string) =>
      apiFetch(`/api/groups/${groupId}/members/${memberId}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['group', groupId] });
      qc.invalidateQueries({ queryKey: ['group-members-detail', groupId] });
      toast('Member removed', 'info');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const changeMemberRole = useMutation({
    mutationFn: ({ memberId, role }: { memberId: string; role: 'admin' | 'member' }) =>
      apiFetch(`/api/groups/${groupId}/members/${memberId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['group', groupId] });
      qc.invalidateQueries({ queryKey: ['group-members-detail', groupId] });
      toast('Member role updated', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const updateGroupSettings = useMutation({
    mutationFn: () =>
      apiFetch(`/api/groups/${groupId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: groupForm.name,
          description: groupForm.description,
          category: groupForm.category,
          defaultCurrency: groupForm.defaultCurrency,
          privacy: groupForm.privacy,
          settings: {
            simplifyDebts: groupForm.simplifyDebts,
            allowMembersToInvite: groupForm.allowMembersToInvite,
          },
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['group', groupId] });
      qc.invalidateQueries({ queryKey: ['groups'] });
      setGroupSettingsOpen(false);
      toast('Group settings updated!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const toggleArchiveGroup = useMutation({
    mutationFn: (archived: boolean) =>
      apiFetch(`/api/groups/${groupId}`, {
        method: 'PATCH',
        body: JSON.stringify({ archived }),
      }),
    onSuccess: (_res, archived) => {
      qc.invalidateQueries({ queryKey: ['group', groupId] });
      qc.invalidateQueries({ queryKey: ['groups'] });
      qc.invalidateQueries({ queryKey: ['financial-summary'] });
      toast(archived ? 'Group archived' : 'Group restored', 'info');
      if (archived) router.push('/groups');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const deleteGroupPermanently = useMutation({
    mutationFn: () => apiFetch(`/api/groups/${groupId}?permanent=true`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['groups'] });
      qc.invalidateQueries({ queryKey: ['financial-summary'] });
      toast('Group permanently deleted', 'info');
      router.push('/groups');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const createExpense = useMutation({
    mutationFn: () => {
      const itemizedItems =
        expSplitType === 'itemized'
          ? billItems.map((it) => ({
              name: it.name.trim() || 'Item',
              quantity: Math.max(1, Math.round(Number(it.quantity || 1))),
              unitPriceMinor: toMinorUnits(Number(it.unitPriceMajor || 0), currency),
              assignedUserIds:
                it.assignedUserIds.length > 0
                  ? it.assignedUserIds
                  : members.map((m) => m.userId._id),
            }))
          : [];
      const taxMinor = expSplitType === 'itemized' ? toMinorUnits(Number(billTaxMajor || 0), currency) : 0;
      const tipMinor = expSplitType === 'itemized' ? toMinorUnits(Number(billTipMajor || 0), currency) : 0;
      const discountMinor =
        expSplitType === 'itemized' ? toMinorUnits(Number(billDiscountMajor || 0), currency) : 0;

      const totalAmountMinor =
        expSplitType === 'itemized'
          ? itemizedItems.reduce((s, it) => s + it.quantity * it.unitPriceMinor, 0) +
            taxMinor +
            tipMinor -
            discountMinor
          : toMinorUnits(Number(expAmountMajor), currency);

      if (totalAmountMinor <= 0) {
        throw new Error('Total expense amount must be greater than zero');
      }

      const participants =
        expSplitType === 'itemized'
          ? Array.from(new Set(itemizedItems.flatMap((it) => it.assignedUserIds)))
          : expParticipants.length > 0
          ? expParticipants
          : members.map((m) => m.userId._id);

      let payerAllocations: Array<{ userId: string; amountMinor: number }>;
      if (payerMode === 'single') {
        const payerId = expPayerId || user?.id || members[0]?.userId._id;
        payerAllocations = [{ userId: payerId, amountMinor: totalAmountMinor }];
      } else {
        payerAllocations = Object.entries(multiPayers)
          .map(([userId, val]) => ({
            userId,
            amountMinor: toMinorUnits(Number(val || 0), currency),
          }))
          .filter((p) => p.amountMinor > 0);
        if (payerAllocations.length === 0) {
          throw new Error('Enter an amount for at least one payer');
        }
        const paidSum = payerAllocations.reduce((s, p) => s + p.amountMinor, 0);
        if (paidSum !== totalAmountMinor) {
          throw new Error(
            `Total paid (${formatCurrency(paidSum, currency)}) must equal expense total (${formatCurrency(totalAmountMinor, currency)})`
          );
        }
      }

      const payload: Record<string, unknown> = {
        groupId,
        title: expTitle,
        totalAmountMinor,
        currency,
        expenseDate: expDateIso,
        categoryName: expCategory,
        splitType: expSplitType,
        payerAllocations,
        participantIds: participants,
      };

      if (expSplitType === 'itemized') {
        if (itemizedItems.length === 0) {
          throw new Error('Add at least one item for an itemized split');
        }
        payload.items = itemizedItems;
        payload.taxMinor = taxMinor;
        payload.tipMinor = tipMinor;
        payload.discountMinor = discountMinor;
      } else if (expSplitType === 'unequal' || expSplitType === 'exact') {
        const map: Record<string, number> = {};
        participants.forEach((uid) => {
          map[uid] = toMinorUnits(Number(customValues[uid] || 0), currency);
        });
        payload.unequalAmountsMinor = map;
      } else if (expSplitType === 'percentage') {
        const map: Record<string, number> = {};
        participants.forEach((uid) => {
          map[uid] = Number(customValues[uid] || 0);
        });
        payload.percentages = map;
      } else if (expSplitType === 'shares') {
        const map: Record<string, number> = {};
        participants.forEach((uid) => {
          map[uid] = Number(customValues[uid] || 1);
        });
        payload.shares = map;
      }

      if (editingExpenseId) {
        return apiFetch(`/api/expenses/${editingExpenseId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }

      return apiFetch('/api/expenses', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      invalidateAll();
      setAddExpenseOpen(false);
      setEditingExpenseId(null);
      setExpTitle('');
      setExpAmountMajor('');
      setMultiPayers({});
      setPayerMode('single');
      setCustomValues({});
      toast(editingExpenseId ? 'Expense updated!' : 'Expense added!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const recordPartialPayment = useMutation({
    mutationFn: () => {
      if (!partialModal) throw new Error('No expense selected');
      const amountMinor = toMinorUnits(Number(partialAmountMajor), partialModal.currency);
      return apiFetch(`/api/expenses/${partialModal.expenseId}/partial-payment`, {
        method: 'POST',
        body: JSON.stringify({
          recipientId: partialModal.creditorId,
          amountMinor,
          paymentMethod: partialMethod,
          paymentReference: partialRef || undefined,
        }),
      });
    },
    onSuccess: () => {
      invalidateAll();
      setPartialModal(null);
      setPartialAmountMajor('');
      setPartialRef('');
      toast('Payment recorded (awaiting recipient confirmation)', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const recordCombined = useMutation({
    mutationFn: () => {
      const totalAmountMinor = toMinorUnits(Number(combinedAmountMajor), currency);
      return apiFetch('/api/settlements/combined', {
        method: 'POST',
        body: JSON.stringify({
          groupId,
          recipientId: combinedRecipientId,
          totalAmountMinor,
          expenseIds: selectedExpenseIds,
          allocationMode: combinedMode,
          paymentMethod: partialMethod,
          paymentReference: partialRef || undefined,
        }),
      });
    },
    onSuccess: () => {
      invalidateAll();
      setCombinedOpen(false);
      setSelectedExpenseIds([]);
      setCombinedAmountMajor('');
      toast('Combined settlement recorded!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const updateExpenseDate = useMutation({
    mutationFn: () => {
      if (!editDateTarget) throw new Error('No expense selected');
      return apiFetch(`/api/expenses/${editDateTarget._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ expenseDate: editDateIso }),
      });
    },
    onSuccess: () => {
      invalidateAll();
      setEditDateTarget(null);
      toast('Expense date & time updated!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const sendReminder = useMutation({
    mutationFn: (expenseIds: string[]) =>
      apiFetch<{ sentCount: number; pushSentCount?: number; pushErrors?: string[] }>(
        '/api/reminders/send',
        {
          method: 'POST',
          body: JSON.stringify({ expenseIds }),
        }
      ),
    onSuccess: (res) => {
      if ((res.pushSentCount ?? 0) > 0) {
        toast(
          `Reminder & push sent (${res.pushSentCount} device${res.pushSentCount === 1 ? '' : 's'})!`,
          'success'
        );
      } else {
        const reason = res.pushErrors?.[0] || 'recipients have not enabled push notifications in Settings';
        toast(`In-app reminder sent (no push: ${reason})`, 'info');
      }
      setMultiSelectedIds([]);
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const settleMultiInGroup = useMutation({
    mutationFn: async () => {
      const selectedSet = new Set(multiSelectedIds);
      const byCreditor = new Map<string, { expenseIds: string[]; totalMinor: number }>();
      for (const d of myDebts) {
        if (!selectedSet.has(d.expenseId)) continue;
        const cur = byCreditor.get(d.creditorId) ?? { expenseIds: [], totalMinor: 0 };
        cur.expenseIds.push(d.expenseId);
        cur.totalMinor += d.availableToPayMinor;
        byCreditor.set(d.creditorId, cur);
      }
      if (byCreditor.size === 0) {
        throw new Error('No owed expenses selected');
      }
      for (const [creditorId, info] of byCreditor.entries()) {
        await apiFetch('/api/settlements/combined', {
          method: 'POST',
          body: JSON.stringify({
            groupId,
            recipientId: creditorId,
            totalAmountMinor: info.totalMinor,
            expenseIds: info.expenseIds,
            allocationMode: 'chronological',
            paymentMethod: partialMethod,
            paymentReference: partialRef || undefined,
          }),
        });
      }
    },
    onSuccess: () => {
      invalidateAll();
      setMultiSettleOpen(false);
      setMultiSelectedIds([]);
      setPartialRef('');
      toast('All selected group expenses settled (awaiting confirmation)!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const confirmSettlement = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/settlements/${id}/confirm`, { method: 'POST' }),
    onSuccess: () => {
      invalidateAll();
      toast('Payment confirmed and balances updated!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const cancelSettlement = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/settlements/${id}/cancel`, { method: 'POST' }),
    onSuccess: () => {
      invalidateAll();
      toast('Pending settlement cancelled', 'info');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const deleteExpense = useMutation({
    mutationFn: (expenseId: string) =>
      apiFetch(`/api/expenses/${expenseId}`, { method: 'DELETE' }),
    onSuccess: () => {
      invalidateAll();
      setDeleteExpenseTarget(null);
      toast('Expense deleted and balances updated', 'info');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const myDebts = useMemo(
    () => (outstandingData?.outstandingDebts ?? []).filter((d) => d.availableToPayMinor > 0),
    [outstandingData?.outstandingDebts]
  );

  const myPendingSet = useMemo(
    () =>
      new Set(
        (outstandingData?.outstandingDebts ?? [])
          .filter((d) => d.pendingPaidMinor > 0 && d.availableToPayMinor === 0)
          .map((d) => d.expenseId)
      ),
    [outstandingData?.outstandingDebts]
  );

  const owedToMeSet = useMemo(
    () =>
      new Set(
        (outstandingData?.owedToMeDebts ?? [])
          .filter((d) => d.availableToPayMinor > 0)
          .map((d) => d.expenseId)
      ),
    [outstandingData?.owedToMeDebts]
  );

  const youOweSet = useMemo(() => new Set(myDebts.map((d) => d.expenseId)), [myDebts]);

  const availableGroupCategories = useMemo(
    () =>
      Array.from(new Set((expensesData?.expenses ?? []).map((e) => e.categoryName))).sort(),
    [expensesData?.expenses]
  );

  const filteredGroupExpenses = useMemo(
    () =>
      (expensesData?.expenses ?? []).filter(
        (e) =>
          isWithinDateRange(e.expenseDate, fromDate, toDate) &&
          (statusFilters.length === 0 ||
            statusFilters.includes(e.settlementStatus as ExpenseStatusFilter)) &&
          (categoryFilters.length === 0 || categoryFilters.includes(e.categoryName)) &&
          matchesDirectionFilters(
            {
              youOwe: youOweSet.has(e._id),
              owedToYou: owedToMeSet.has(e._id),
              isSettled: e.settlementStatus === 'fully_paid',
            },
            directionFilters
          )
      ),
    [
      expensesData?.expenses,
      fromDate,
      toDate,
      directionFilters,
      statusFilters,
      categoryFilters,
      youOweSet,
      owedToMeSet,
    ]
  );

  const filteredGroupSpendMinor = useMemo(
    () => filteredGroupExpenses.reduce((s, e) => s + e.totalAmountMinor, 0),
    [filteredGroupExpenses]
  );

  const filteredMyOwedDebts = useMemo(() => {
    const idSet = new Set(filteredGroupExpenses.map((e) => e._id));
    return myDebts.filter((d) => idSet.has(d.expenseId));
  }, [filteredGroupExpenses, myDebts]);

  const filteredYouOweMinor = useMemo(
    () => filteredMyOwedDebts.reduce((s, d) => s + d.availableToPayMinor, 0),
    [filteredMyOwedDebts]
  );

  const filteredOwedExpenseIds = useMemo(
    () => Array.from(new Set(filteredMyOwedDebts.map((d) => d.expenseId))),
    [filteredMyOwedDebts]
  );

  if (isLoading) {
    return (
      <AppShell>
        <DetailHeroSkeleton />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="relative overflow-visible rounded-3xl border border-stone-200/90 dark:border-white/[0.08] bg-white/95 dark:bg-[#0c111d]/85 backdrop-blur-xl p-5 sm:p-6 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-2">
              <Link
                href={groupData?.group.isDirect ? '/friends' : '/groups'}
                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
              >
                <ArrowLeft className="w-3.5 h-3.5" />{' '}
                {groupData?.group.isDirect ? 'Back to Friends' : 'Back to Groups'}
              </Link>
              <div className="flex items-center gap-3.5">
                <GroupIcon category={groupData?.group.category} className="w-12 h-12 rounded-2xl" />
                <div>
                  <h1 className="text-2xl font-bold tracking-tight">{groupData?.group.name}</h1>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 capitalize">
                    {groupData?.group.isDirect ? '1-on-1 Friend Ledger' : groupData?.group.category}{' '}
                    &bull; {members.length} members &bull; {currency}
                  </p>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => setShowMembersOpen(true)}>
              <Users className="w-4 h-4" /> Members ({members.length})
            </Button>
            {myDebts.length > 0 && (
              <Button
                variant="outline"
                onClick={() => {
                  const firstCreditor = myDebts[0].creditorId;
                  const matching = myDebts.filter((d) => d.creditorId === firstCreditor);
                  setCombinedRecipientId(firstCreditor);
                  setSelectedExpenseIds(matching.map((d) => d.expenseId));
                  const sum = matching.reduce((s, d) => s + d.availableToPayMinor, 0);
                  setCombinedAmountMajor(String(toMajorUnits(sum, currency)));
                  setCombinedOpen(true);
                }}
              >
                <Layers className="w-4 h-4" /> Combined Settle
              </Button>
            )}
            <Button
              onClick={() => {
                setEditingExpenseId(null);
                setExpTitle('');
                setExpAmountMajor('');
                setExpDateIso(new Date().toISOString());
                setPayerMode('single');
                setMultiPayers({});
                setCustomValues({});
                setExpPayerId(user?.id ?? members[0]?.userId._id ?? '');
                setExpParticipants(members.map((m) => m.userId._id));
                setAddExpenseOpen(true);
              }}
            >
              <Plus className="w-4 h-4" /> Add Expense
            </Button>
            <div className="relative ml-auto sm:ml-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setMoreMenuOpen((o) => !o)}
                aria-label="More group actions"
              >
                <MoreHorizontal className="w-4 h-4" />
              </Button>
              {moreMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setMoreMenuOpen(false)}
                  />
                  <div className="absolute right-0 mt-2 w-52 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-1.5 z-50 space-y-0.5 text-xs">
                  {!groupData?.group.isDirect && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setAddMemberOpen(true);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5 text-indigo-500" /> Invite Member
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setWhatsappOpen(true);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-600" /> WhatsApp Summary
                  </button>
                  {!groupData?.group.isDirect &&
                    (groupData?.group.myRole === 'owner' ||
                      groupData?.group.myRole === 'admin') && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          const g = groupData.group;
                          setGroupForm({
                            name: g.name,
                            description: g.description ?? '',
                            category: g.category,
                            defaultCurrency: g.defaultCurrency,
                            privacy: g.privacy ?? 'invite_only',
                            simplifyDebts: g.settings?.simplifyDebts ?? true,
                            allowMembersToInvite: g.settings?.allowMembersToInvite ?? true,
                          });
                          setGroupSettingsOpen(true);
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Settings className="w-3.5 h-3.5 text-slate-500" /> Group Settings
                      </button>
                    )}
                  {!groupData?.group.isDirect && groupData?.group.myRole !== 'owner' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setLeaveOpen(true);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" /> Leave Group
                    </button>
                  )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
        </div>

        {/* Simplified Group Dues Summary (Who You Owe / Who Owes You) */}
        <Card className="p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">Simplified Group Dues</h2>
            <span className="text-xs text-slate-500">Based on current balances</span>
          </div>
          {(() => {
            const owedByCreditor = new Map<string, { amountMinor: number; expenseIds: string[] }>();
            for (const d of myDebts) {
              const cur = owedByCreditor.get(d.creditorId) ?? { amountMinor: 0, expenseIds: [] };
              cur.amountMinor += d.availableToPayMinor;
              cur.expenseIds.push(d.expenseId);
              owedByCreditor.set(d.creditorId, cur);
            }

            const owedToMeByDebtor = new Map<
              string,
              { amountMinor: number; pendingMinor: number; currency: CurrencyCode }
            >();
            for (const d of outstandingData?.owedToMeDebts ?? []) {
              if (d.remainingMinor <= 0) continue;
              const cur = owedToMeByDebtor.get(d.debtorId) ?? {
                amountMinor: 0,
                pendingMinor: 0,
                currency: d.currency,
              };
              cur.amountMinor += d.availableToPayMinor;
              cur.pendingMinor += d.pendingPaidMinor;
              owedToMeByDebtor.set(d.debtorId, cur);
            }

            if (owedByCreditor.size === 0 && owedToMeByDebtor.size === 0) {
              return (
                <p className="text-sm text-emerald-600 font-medium">
                  You are all settled up in this group!
                </p>
              );
            }

            return (
              <div className="grid sm:grid-cols-2 gap-2.5">
                {Array.from(owedByCreditor.entries()).map(([creditorId, info]) => (
                  <div
                    key={creditorId}
                    onClick={() => setDuesDetailUserId(creditorId)}
                    className="p-3 rounded-xl bg-red-50/70 dark:bg-red-950/20 border border-red-200 dark:border-red-900 flex items-center justify-between gap-2 text-sm cursor-pointer hover:border-red-400 transition"
                  >
                    <div>
                      <span className="text-slate-600 dark:text-slate-300">You owe </span>
                      <strong>{memberNameMap.get(creditorId) ?? 'Member'}</strong>
                      <p className="font-bold text-red-600">
                        {formatCurrency(info.amountMinor, currency)}
                      </p>
                      <span className="text-[11px] text-slate-400">Click to view breakdown</span>
                    </div>
                    <Button
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCombinedRecipientId(creditorId);
                        setSelectedExpenseIds(info.expenseIds);
                        setCombinedAmountMajor(String(toMajorUnits(info.amountMinor, currency)));
                        setCombinedOpen(true);
                      }}
                    >
                      Settle
                    </Button>
                  </div>
                ))}
                {Array.from(owedToMeByDebtor.entries()).map(([debtorId, info]) => (
                  <button
                    key={debtorId}
                    type="button"
                    onClick={() => setDuesDetailUserId(debtorId)}
                    className="w-full text-left p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 flex items-center justify-between gap-2 text-sm cursor-pointer hover:border-emerald-400 transition"
                  >
                    <div>
                      <strong>{memberNameMap.get(debtorId) ?? 'Member'}</strong>
                      <span className="text-slate-600 dark:text-slate-300"> owes you</span>
                      <p className="font-bold text-emerald-600">
                        {formatCurrency(info.amountMinor, info.currency)}
                      </p>
                      <span className="text-[11px] text-slate-400">
                        {info.pendingMinor > 0
                          ? `Includes ${formatCurrency(info.pendingMinor, info.currency)} awaiting confirmation`
                          : 'Click to view where'}
                      </span>
                    </div>
                    <Badge variant="success">View Details</Badge>
                  </button>
                ))}
              </div>
            );
          })()}
        </Card>

        {/* Smart Daily Consolidation Suggestions */}
        {(outstandingData?.dailySuggestions ?? []).map((sug) => (
          <Card
            key={`${sug.dateKey}-${sug.recipientId}`}
            className="p-4 border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3">
              <Sparkles className="w-5 h-5 text-indigo-600 shrink-0" />
              <div className="text-sm">
                <p className="font-semibold text-indigo-950 dark:text-indigo-100">
                  Smart Daily Consolidation ({sug.dateKey})
                </p>
                <p className="text-indigo-800 dark:text-indigo-300">
                  Settle {sug.expenseCount} expenses with{' '}
                  <strong>{memberNameMap.get(sug.recipientId) ?? 'Member'}</strong> for{' '}
                  <strong>{formatCurrency(sug.totalAmountMinor, sug.currency)}</strong> in one
                  transaction.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              onClick={() => {
                setCombinedRecipientId(sug.recipientId);
                setSelectedExpenseIds(sug.expenseIds);
                setCombinedAmountMajor(String(toMajorUnits(sug.totalAmountMinor, sug.currency)));
                setCombinedOpen(true);
              }}
            >
              Review &amp; Settle
            </Button>
          </Card>
        ))}

        {/* Tabs */}
        <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto">
          {(
            [
              { id: 'expenses', label: `Expenses (${expensesData?.expenses.length ?? 0})` },
              { id: 'balances', label: 'Balances & Plan' },
              { id: 'settlements', label: settlementsData ? `Settlements (${settlementsData.settlements.length})` : 'Settlements' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-accent-gradient text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-stone-100 dark:hover:bg-white/[0.06]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Expenses Tab */}
        {tab === 'expenses' && (
          <div className="space-y-3">
            <TimeFrameFilterBar
              fromDate={fromDate}
              toDate={toDate}
              onFromChange={setFromDate}
              onToChange={setToDate}
              directionFilters={directionFilters}
              onDirectionFiltersChange={setDirectionFilters}
              statusFilters={statusFilters}
              onStatusFiltersChange={setStatusFilters}
              availableCategories={availableGroupCategories}
              categoryFilters={categoryFilters}
              onCategoryFiltersChange={setCategoryFilters}
              filteredCount={filteredGroupExpenses.length}
              totalSpendMinor={filteredGroupSpendMinor}
              youOweMinor={filteredYouOweMinor}
              currency={currency}
              owedCount={filteredOwedExpenseIds.length}
              onSettleAllInRange={() => {
                setMultiSelectedIds(filteredOwedExpenseIds);
                setMultiSettleOpen(true);
              }}
            />
            {filteredGroupExpenses.some((e) => e.settlementStatus !== 'fully_paid') && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-100/80 dark:bg-slate-800/50 text-xs">
                {(() => {
                  const allUnsettledExpIds = filteredGroupExpenses
                    .filter((e) => e.settlementStatus !== 'fully_paid')
                    .map((e) => e._id);
                  const selectedOwedDebts = myDebts.filter((d) =>
                    multiSelectedIds.includes(d.expenseId)
                  );
                  const selectedTotal = selectedOwedDebts.reduce(
                    (s, d) => s + d.availableToPayMinor,
                    0
                  );
                  return (
                    <>
                      <label className="flex items-center gap-2 font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={
                            multiSelectedIds.length === allUnsettledExpIds.length &&
                            allUnsettledExpIds.length > 0
                          }
                          onChange={(e) =>
                            setMultiSelectedIds(e.target.checked ? allUnsettledExpIds : [])
                          }
                        />
                        Select all unsettled expenses ({allUnsettledExpIds.length})
                      </label>
                      {multiSelectedIds.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={sendReminder.isPending}
                            onClick={() => sendReminder.mutate(multiSelectedIds)}
                          >
                            <Bell className="w-3.5 h-3.5" /> Send Reminder ({multiSelectedIds.length})
                          </Button>
                          {selectedOwedDebts.length > 0 && (
                            <>
                              <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                                Owed: {formatCurrency(selectedTotal, currency)}
                              </span>
                              <Button
                                size="sm"
                                variant="success"
                                onClick={() => setMultiSettleOpen(true)}
                              >
                                Settle Selected
                              </Button>
                            </>
                          )}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            )}

            {loadingExpenses ? (
              <ListSkeleton rows={4} />
            ) : filteredGroupExpenses.length === 0 ? (
              <Card className="p-8 text-center text-sm text-slate-500">
                {(expensesData?.expenses ?? []).length === 0
                  ? 'No expenses yet. Click "Add Expense" to split your first bill.'
                  : 'No expenses found in the selected time frame.'}
              </Card>
            ) : (
              filteredGroupExpenses.map((exp) => {
                const myDebt = myDebts.find((d) => d.expenseId === exp._id);
                const isSelected = multiSelectedIds.includes(exp._id);
                const canSelect = exp.settlementStatus !== 'fully_paid';
                return (
                  <Card
                    key={exp._id}
                    onClick={() => setDetailExpenseId(exp._id)}
                    className="p-4 hover:border-indigo-400 hover:shadow-md transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3">
                      {canSelect && (
                        <input
                          type="checkbox"
                          className="mt-2.5"
                          checked={isSelected}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) =>
                            setMultiSelectedIds(
                              e.target.checked
                                ? [...multiSelectedIds, exp._id]
                                : multiSelectedIds.filter((id) => id !== exp._id)
                            )
                          }
                        />
                      )}
                      <CategoryIcon category={exp.categoryName} className="mt-0.5" />
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-base hover:text-indigo-600">
                            {exp.title}
                          </span>
                          <Badge variant="neutral">{exp.categoryName}</Badge>
                          {(() => {
                            const rowStatus = myDebt
                              ? myDebt.confirmedPaidMinor > 0 || myDebt.pendingPaidMinor > 0
                                ? 'partially_paid'
                                : 'unpaid'
                              : myPendingSet.has(exp._id)
                                ? 'pending_confirmation'
                                : exp.settlementStatus;
                            return (
                              <Badge
                                variant={
                                  rowStatus === 'fully_paid'
                                    ? 'success'
                                    : rowStatus === 'partially_paid'
                                    ? 'warning'
                                    : rowStatus === 'pending_confirmation'
                                    ? 'indigo'
                                    : 'danger'
                                }
                              >
                                {rowStatus.replace('_', ' ')}
                              </Badge>
                            );
                          })()}
                        </div>
                        <p className="text-xs text-slate-500 mt-1 flex items-center gap-2 flex-wrap">
                          <span>
                            {formatDateTime(exp.expenseDate)} &bull; Paid by{' '}
                            {exp.payerAllocations.map((p) => p.userId?.name ?? 'Member').join(', ')} &bull;{' '}
                            Split: {exp.splitType}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditDateTarget(exp);
                              setEditDateIso(new Date(exp.expenseDate).toISOString());
                            }}
                            className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                            title="Edit expense date & time"
                          >
                            <CalendarClock className="w-3 h-3" /> Edit Date
                          </button>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 sm:gap-3">
                      <div className="text-left sm:text-right">
                        <p className="font-bold text-base">
                          {formatCurrency(exp.totalAmountMinor, exp.currency)}
                        </p>
                        {myDebt && (
                          <p className="text-xs text-red-600">
                            You owe {formatCurrency(myDebt.availableToPayMinor, myDebt.currency)}
                          </p>
                        )}
                        {!myDebt && myPendingSet.has(exp._id) && (
                          <p className="text-xs text-amber-600 dark:text-amber-400">
                            Your payment pending confirmation
                          </p>
                        )}
                      </div>
                      {myDebt && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPartialModal(myDebt);
                            setPartialAmountMajor(
                              String(toMajorUnits(myDebt.availableToPayMinor, myDebt.currency))
                            );
                          }}
                        >
                          Settle / Partial
                        </Button>
                      )}
                      {canSelect && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={sendReminder.isPending}
                          onClick={(e) => {
                            e.stopPropagation();
                            sendReminder.mutate([exp._id]);
                          }}
                          title="Send payment reminder to members who owe on this expense"
                        >
                          <Bell className="w-3.5 h-3.5" /> Remind
                        </Button>
                      )}
                      <button
                        type="button"
                        disabled={exp.settlementStatus !== 'unpaid'}
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingExpenseId(exp._id);
                          setExpTitle(exp.title);
                          setExpAmountMajor(String(toMajorUnits(exp.totalAmountMinor, exp.currency)));
                          setExpCategory(exp.categoryName);
                          setExpDateIso(new Date(exp.expenseDate).toISOString());
                          setExpSplitType(exp.splitType);
                          setExpParticipants(exp.participantAllocations.map((p) => p.userId._id));
                          if (exp.payerAllocations.length > 1) {
                            setPayerMode('multiple');
                            const mp: Record<string, string> = {};
                            exp.payerAllocations.forEach((p) => {
                              mp[p.userId._id] = String(toMajorUnits(p.amountMinor, exp.currency));
                            });
                            setMultiPayers(mp);
                          } else {
                            setPayerMode('single');
                            setExpPayerId(exp.payerAllocations[0]?.userId._id ?? '');
                            setMultiPayers({});
                          }
                          const cv: Record<string, string> = {};
                          exp.participantAllocations.forEach((p) => {
                            if (exp.splitType === 'unequal' || exp.splitType === 'exact') {
                              cv[p.userId._id] = String(toMajorUnits(p.amountMinor, exp.currency));
                            }
                          });
                          setCustomValues(cv);
                          setAddExpenseOpen(true);
                        }}
                        className="p-2 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition cursor-pointer disabled:opacity-30 disabled:pointer-events-none"
                        title={
                          exp.settlementStatus !== 'unpaid'
                            ? 'Editing disabled after partial or full settlement'
                            : 'Edit expense'
                        }
                        aria-label={`Edit ${exp.title}`}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      {exp.createdBy?._id === user?.id && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteExpenseTarget(exp);
                          }}
                          className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition cursor-pointer"
                          title="Delete expense"
                          aria-label={`Delete ${exp.title}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </Card>
                );
              })
            )}
          </div>
        )}

        {/* Balances Tab */}
        {tab === 'balances' && (
          loadingBalances ? (
            <CardGridSkeleton count={2} />
          ) : (
          <div className="grid md:grid-cols-2 gap-6">
            <Card className="p-5">
              <h3 className="font-semibold mb-4">Member Net Balances</h3>
              <div className="space-y-3">
                {balancesData?.memberBalances.map((m) => (
                  <div key={m.userId} className="flex items-center justify-between text-sm">
                    <span>{m.name}</span>
                    <span
                      className={`font-semibold ${
                        m.netBalanceMinor > 0
                          ? 'text-emerald-600'
                          : m.netBalanceMinor < 0
                          ? 'text-red-600'
                          : 'text-slate-500'
                      }`}
                    >
                      {m.netBalanceMinor === 0
                        ? 'Settled'
                        : formatCurrency(m.netBalanceMinor, balancesData.currency, true)}
                    </span>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="font-semibold mb-4">Simplified Settlement Plan</h3>
              {(balancesData?.simplifiedPlan ?? []).length === 0 ? (
                <p className="text-sm text-slate-500">All group balances are settled!</p>
              ) : (
                <div className="space-y-3">
                  {balancesData?.simplifiedPlan.map((t, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between text-sm"
                    >
                      <span>
                        <strong>{memberNameMap.get(t.fromUserId) ?? 'Member'}</strong> owes{' '}
                        <strong>{memberNameMap.get(t.toUserId) ?? 'Member'}</strong>
                      </span>
                      <span className="font-bold text-indigo-600">
                        {formatCurrency(t.amountMinor, t.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
          )
        )}

        {/* Settlements Tab */}
        {tab === 'settlements' && (
          <div className="space-y-3">
            {loadingSettlements ? (
              <ListSkeleton rows={3} />
            ) : (settlementsData?.settlements ?? []).length === 0 ? (
              <Card className="p-8 text-center text-sm text-slate-500">
                No settlement transactions recorded yet.
              </Card>
            ) : (
              settlementsData?.settlements.map((tx) => {
                const isRecipient = tx.recipientId?._id === user?.id;
                const canCancel =
                  tx.status === 'pending' &&
                  (tx.payerId?._id === user?.id || tx.recipientId?._id === user?.id);
                return (
                  <Card key={tx._id} className="p-4 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm">
                            {tx.payerId?.name} &rarr; {tx.recipientId?.name}
                          </span>
                          <Badge variant="indigo" className="capitalize">
                            {tx.transactionType}
                          </Badge>
                          <Badge
                            variant={
                              tx.status === 'confirmed'
                                ? 'success'
                                : tx.status === 'cancelled'
                                ? 'neutral'
                                : 'warning'
                            }
                          >
                            {tx.status}
                          </Badge>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {formatDate(tx.paymentDate)} &bull; Method: {tx.paymentMethod.toUpperCase()}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="font-bold text-base">
                          {formatCurrency(tx.totalAmountMinor, tx.currency)}
                        </span>
                        {tx.status === 'pending' && isRecipient && (
                          <Button
                            size="sm"
                            variant="success"
                            onClick={() => confirmSettlement.mutate(tx._id)}
                          >
                            <Check className="w-3.5 h-3.5" /> Confirm
                          </Button>
                        )}
                        {canCancel && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => cancelSettlement.mutate(tx._id)}
                          >
                            <X className="w-3.5 h-3.5" /> Cancel
                          </Button>
                        )}
                      </div>
                    </div>

                    {tx.allocations?.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 flex flex-wrap gap-2">
                        {tx.allocations.map((a, i) => (
                          <span
                            key={i}
                            className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800"
                          >
                            {a.expenseId?.title ?? 'Expense'}:{' '}
                            {formatCurrency(a.amountMinor, tx.currency)} ({a.allocationStatus})
                          </span>
                        ))}
                      </div>
                    )}
                  </Card>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Add Member (Invitation) Modal */}
      <Modal
        open={addMemberOpen}
        onClose={() => {
          setAddMemberOpen(false);
          setShareInviteUrl('');
        }}
        title="Invite Member to Group"
      >
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addMember.mutate();
            }}
            className="space-y-4"
          >
            <p className="text-xs text-slate-500">
              Invite an existing SplitPro user by email or username (they must confirm before
              joining).
            </p>
            <div>
              <label className="block text-sm font-medium mb-1">User Email or Username</label>
              <Input
                required
                value={memberIdentifier}
                onChange={(e) => setMemberIdentifier(e.target.value)}
                placeholder="friend@example.com or username"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="submit" disabled={addMember.isPending}>
                {addMember.isPending ? 'Sending...' : 'Send Invitation'}
              </Button>
            </div>
          </form>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div>
              <h4 className="text-sm font-semibold flex items-center gap-1.5">
                <Link2 className="w-4 h-4 text-indigo-600" /> Share Invite Link
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Share this URL with anyone—even if they don&apos;t have a SplitPro account yet.
                After creating their profile, they&apos;ll automatically join this group.
              </p>
            </div>

            {shareInviteUrl ? (
              <div className="flex gap-2">
                <Input readOnly value={shareInviteUrl} className="text-xs" />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(shareInviteUrl);
                    toast('Invite link copied!', 'success');
                  }}
                >
                  <Copy className="w-4 h-4" /> Copy
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={generateInviteLink.isPending}
                onClick={() => generateInviteLink.mutate()}
              >
                <Link2 className="w-4 h-4" />
                {generateInviteLink.isPending ? 'Generating...' : 'Generate Shareable Invite URL'}
              </Button>
            )}
          </div>
        </div>
      </Modal>

      {/* Show Members Modal */}
      <Modal
        open={showMembersOpen}
        onClose={() => setShowMembersOpen(false)}
        title={`Group Members (${members.length})`}
        maxWidth="max-w-lg"
      >
        <div className="space-y-5">
          <div className="space-y-2.5">
            {(membersDetailData?.members ?? members).map((m) => {
              const canRemove =
                (groupData?.group.myRole === 'owner' || groupData?.group.myRole === 'admin') &&
                m.role !== 'owner' &&
                m.userId._id !== user?.id;
              return (
                <div
                  key={m._id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">{m.userId.name}</span>
                      <Badge variant={m.role === 'owner' ? 'indigo' : 'neutral'} className="capitalize">
                        {m.role}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500">
                      @{m.userId.username} &bull; {m.userId.email}
                    </p>
                  </div>
                  {canRemove && (
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          changeMemberRole.mutate({
                            memberId: m.userId._id,
                            role: m.role === 'admin' ? 'member' : 'admin',
                          })
                        }
                      >
                        {m.role === 'admin' ? 'Make Member' : 'Make Admin'}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => removeMember.mutate(m.userId._id)}
                      >
                        Remove
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {(membersDetailData?.pendingInvitations ?? []).length > 0 && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Pending Invitations (Awaiting Confirmation)
              </h4>
              <div className="space-y-2">
                {membersDetailData?.pendingInvitations.map((inv) => (
                  <div
                    key={inv._id}
                    className="p-2.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20 flex items-center justify-between text-xs"
                  >
                    <span>
                      {inv.invitedUserId
                        ? `${inv.invitedUserId.name} (@${inv.invitedUserId.username})`
                        : inv.invitedEmail}
                    </span>
                    <Badge variant="warning">Pending</Badge>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Group Settings Modal */}
      <Modal
        open={groupSettingsOpen}
        onClose={() => setGroupSettingsOpen(false)}
        title="Group Settings"
        maxWidth="max-w-lg"
      >
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateGroupSettings.mutate();
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-sm font-medium mb-1">Group Name</label>
              <Input
                required
                value={groupForm.name}
                onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Description</label>
              <Input
                value={groupForm.description}
                onChange={(e) => setGroupForm({ ...groupForm, description: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">Category</label>
                <Select
                  value={groupForm.category}
                  onChange={(e) => setGroupForm({ ...groupForm, category: e.target.value })}
                >
                  <option value="trip">Trip</option>
                  <option value="roommates">Roommates</option>
                  <option value="family">Family</option>
                  <option value="couple">Couple</option>
                  <option value="party">Party</option>
                  <option value="event">Event</option>
                  <option value="household">Household</option>
                  <option value="general">General</option>
                </Select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Currency</label>
                <Select
                  value={groupForm.defaultCurrency}
                  onChange={(e) =>
                    setGroupForm({ ...groupForm, defaultCurrency: e.target.value })
                  }
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                  <option value="AED">AED</option>
                </Select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Privacy</label>
                <Select
                  value={groupForm.privacy}
                  onChange={(e) => setGroupForm({ ...groupForm, privacy: e.target.value })}
                >
                  <option value="invite_only">Invite Only</option>
                  <option value="private">Private</option>
                  <option value="public">Public</option>
                </Select>
              </div>
            </div>

            <div className="space-y-2 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={groupForm.simplifyDebts}
                  onChange={(e) =>
                    setGroupForm({ ...groupForm, simplifyDebts: e.target.checked })
                  }
                />
                Simplify group debts automatically
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={groupForm.allowMembersToInvite}
                  onChange={(e) =>
                    setGroupForm({ ...groupForm, allowMembersToInvite: e.target.checked })
                  }
                />
                Allow regular members to invite others
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setGroupSettingsOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateGroupSettings.isPending}>
                {updateGroupSettings.isPending ? 'Saving...' : 'Save Settings'}
              </Button>
            </div>
          </form>

          {groupData?.group.myRole === 'owner' && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-red-600">
                Danger Zone (Owner Only)
              </h4>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => toggleArchiveGroup.mutate(!groupData.group.archived)}
                >
                  {groupData.group.archived ? 'Restore Group' : 'Archive Group'}
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  onClick={() => {
                    setGroupSettingsOpen(false);
                    setDeleteGroupConfirmOpen(true);
                  }}
                >
                  <Trash2 className="w-4 h-4" /> Delete Group Permanently
                </Button>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Permanent Delete Group Confirmation Modal */}
      <Modal
        open={deleteGroupConfirmOpen}
        onClose={() => setDeleteGroupConfirmOpen(false)}
        title="Delete Group Permanently"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Are you sure you want to permanently delete <strong>{groupData?.group.name}</strong>?
            This will remove all expenses, settlements, and member records in this group and cannot
            be undone.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteGroupConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={deleteGroupPermanently.isPending}
              onClick={() => deleteGroupPermanently.mutate()}
            >
              {deleteGroupPermanently.isPending ? 'Deleting...' : 'Confirm Permanent Delete'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Leave Group Confirmation Modal */}
      <Modal open={leaveOpen} onClose={() => setLeaveOpen(false)} title="Leave Group">
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Are you sure you want to leave <strong>{groupData?.group.name}</strong>? You will no
            longer have access to this group&apos;s expenses.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setLeaveOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={leaveGroup.isPending}
              onClick={() => leaveGroup.mutate()}
            >
              {leaveGroup.isPending ? 'Leaving...' : 'Confirm Leave'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delete Expense Confirmation Modal */}
      <Modal
        open={Boolean(deleteExpenseTarget)}
        onClose={() => setDeleteExpenseTarget(null)}
        title="Delete Expense"
      >
        {deleteExpenseTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Are you sure you want to delete <strong>{deleteExpenseTarget.title}</strong> (
              {formatCurrency(deleteExpenseTarget.totalAmountMinor, deleteExpenseTarget.currency)}
              )? Group balances will be recalculated automatically.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeleteExpenseTarget(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={deleteExpense.isPending}
                onClick={() => deleteExpense.mutate(deleteExpenseTarget._id)}
              >
                {deleteExpense.isPending ? 'Deleting...' : 'Confirm Delete'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Add / Edit Expense Modal */}
      <Modal
        open={addExpenseOpen}
        onClose={() => {
          setAddExpenseOpen(false);
          setEditingExpenseId(null);
        }}
        title={editingExpenseId ? 'Edit Shared Expense' : 'Add Shared Expense'}
        maxWidth="max-w-xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createExpense.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Title</label>
              <Input
                required
                value={expTitle}
                onChange={(e) => setExpTitle(e.target.value)}
                placeholder="e.g., Dinner at Beach Shack"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Amount ({currency})</label>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                required={expSplitType !== 'itemized'}
                readOnly={expSplitType === 'itemized'}
                value={
                  expSplitType === 'itemized'
                    ? String(
                        toMajorUnits(
                          billItems.reduce(
                            (s, it) =>
                              s +
                              Math.max(1, Math.round(Number(it.quantity || 1))) *
                                toMinorUnits(Number(it.unitPriceMajor || 0), currency),
                            0
                          ) +
                            toMinorUnits(Number(billTaxMajor || 0), currency) +
                            toMinorUnits(Number(billTipMajor || 0), currency) -
                            toMinorUnits(Number(billDiscountMajor || 0), currency),
                          currency
                        )
                      )
                    : expAmountMajor
                }
                onChange={(e) => setExpAmountMajor(e.target.value)}
                placeholder="1500.00"
              />
            </div>
          </div>

          <DateTime12hInput value={expDateIso} onChange={setExpDateIso} />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Category</label>
              <Select value={expCategory} onChange={(e) => setExpCategory(e.target.value)}>
                <option value="Food">Food</option>
                <option value="Groceries">Groceries</option>
                <option value="Rent">Rent</option>
                <option value="Utilities">Utilities</option>
                <option value="Travel">Travel</option>
                <option value="Transport">Transport</option>
                <option value="Entertainment">Entertainment</option>
                <option value="Accommodation">Accommodation</option>
                <option value="Miscellaneous">Miscellaneous</option>
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Split Method</label>
              <Select
                value={expSplitType}
                onChange={(e) => {
                  const next = e.target.value as SplitType;
                  setExpSplitType(next);
                  if (next === 'itemized' && billItems.length === 0) {
                    setBillItems([
                      {
                        name: '',
                        quantity: '1',
                        unitPriceMajor: '',
                        assignedUserIds: members.map((m) => m.userId._id),
                      },
                    ]);
                  }
                }}
              >
                <option value="equal">Equal</option>
                <option value="unequal">Unequal</option>
                <option value="percentage">Percentage (%)</option>
                <option value="shares">Shares</option>
                <option value="itemized">Itemized (By Items)</option>
              </Select>
            </div>
          </div>

          {/* Paid By: Single or Multiple Payers */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-sm font-medium">Paid By</label>
              <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPayerMode('single')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    payerMode === 'single'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Single Payer
                </button>
                <button
                  type="button"
                  onClick={() => setPayerMode('multiple')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    payerMode === 'multiple'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Multiple Payers
                </button>
              </div>
            </div>

            {payerMode === 'single' ? (
              <Select value={expPayerId} onChange={(e) => setExpPayerId(e.target.value)}>
                {members.map((m) => (
                  <option key={m.userId._id} value={m.userId._id}>
                    {m.userId.name}
                  </option>
                ))}
              </Select>
            ) : (
              <div className="space-y-2 max-h-40 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                {members.map((m) => {
                  const val = multiPayers[m.userId._id] ?? '';
                  const isChecked = val !== '';
                  return (
                    <div key={m.userId._id} className="flex items-center justify-between gap-3">
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setMultiPayers({ ...multiPayers, [m.userId._id]: '0' });
                            } else {
                              const next = { ...multiPayers };
                              delete next[m.userId._id];
                              setMultiPayers(next);
                            }
                          }}
                        />
                        {m.userId.name}
                      </label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        className="w-28 h-8 text-xs"
                        placeholder={`Amount (${currency})`}
                        value={val}
                        onChange={(e) =>
                          setMultiPayers({ ...multiPayers, [m.userId._id]: e.target.value })
                        }
                      />
                    </div>
                  );
                })}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-between text-xs">
                  <span className="text-slate-500">Sum of Payers</span>
                  <span className="font-semibold">
                    {formatCurrency(
                      Object.values(multiPayers).reduce(
                        (s, v) => s + toMinorUnits(Number(v || 0), currency),
                        0
                      ),
                      currency
                    )}{' '}
                    / {formatCurrency(toMinorUnits(Number(expAmountMajor || 0), currency), currency)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {expSplitType === 'itemized' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="block text-sm font-medium">Bill Items</label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setBillItems([
                      ...billItems,
                      {
                        name: '',
                        quantity: '1',
                        unitPriceMajor: '',
                        assignedUserIds: members.map((m) => m.userId._id),
                      },
                    ])
                  }
                >
                  <Plus className="w-3.5 h-3.5" /> Add Item
                </Button>
              </div>

              <div className="space-y-3 max-h-56 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                {billItems.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 space-y-2"
                  >
                    <div className="grid grid-cols-12 gap-2 items-center">
                      <Input
                        className="col-span-12 sm:col-span-5 h-8 text-xs"
                        placeholder="Item name"
                        required
                        value={item.name}
                        onChange={(e) => {
                          const next = [...billItems];
                          next[idx] = { ...next[idx], name: e.target.value };
                          setBillItems(next);
                        }}
                      />
                      <Input
                        type="number"
                        min="1"
                        className="col-span-4 sm:col-span-2 h-8 text-xs"
                        placeholder="Qty"
                        value={item.quantity}
                        onChange={(e) => {
                          const next = [...billItems];
                          next[idx] = { ...next[idx], quantity: e.target.value };
                          setBillItems(next);
                        }}
                      />
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        className="col-span-7 sm:col-span-4 h-8 text-xs"
                        placeholder={`Price (${currency})`}
                        required
                        value={item.unitPriceMajor}
                        onChange={(e) => {
                          const next = [...billItems];
                          next[idx] = { ...next[idx], unitPriceMajor: e.target.value };
                          setBillItems(next);
                        }}
                      />
                      {billItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setBillItems(billItems.filter((_, i) => i !== idx))}
                          className="col-span-1 text-slate-400 hover:text-red-500 flex justify-center cursor-pointer"
                          title="Remove item"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs">
                      {members.map((m) => {
                        const assigned = item.assignedUserIds.includes(m.userId._id);
                        return (
                          <label key={m.userId._id} className="flex items-center gap-1 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={assigned}
                              onChange={(e) => {
                                const next = [...billItems];
                                const cur = next[idx].assignedUserIds;
                                next[idx] = {
                                  ...next[idx],
                                  assignedUserIds: e.target.checked
                                    ? [...cur, m.userId._id]
                                    : cur.filter((id) => id !== m.userId._id),
                                };
                                setBillItems(next);
                              }}
                            />
                            {m.userId.name}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Tax ({currency})</label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    className="h-8 text-xs"
                    placeholder="0"
                    value={billTaxMajor}
                    onChange={(e) => setBillTaxMajor(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Tip ({currency})</label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    className="h-8 text-xs"
                    placeholder="0"
                    value={billTipMajor}
                    onChange={(e) => setBillTipMajor(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Discount ({currency})</label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    className="h-8 text-xs"
                    placeholder="0"
                    value={billDiscountMajor}
                    onChange={(e) => setBillDiscountMajor(e.target.value)}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-sm font-medium mb-1.5">Participants</label>
              <div className="space-y-2 max-h-44 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                {members.map((m) => {
                  const checked = expParticipants.includes(m.userId._id);
                  return (
                    <div key={m.userId._id} className="flex items-center justify-between gap-3">
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setExpParticipants([...expParticipants, m.userId._id]);
                            } else {
                              setExpParticipants(expParticipants.filter((id) => id !== m.userId._id));
                            }
                          }}
                        />
                        {m.userId.name}
                      </label>
                      {checked && expSplitType !== 'equal' && (
                        <Input
                          type="number"
                          step="0.01"
                          className="w-28 h-8 text-xs"
                          placeholder={
                            expSplitType === 'percentage'
                              ? '%'
                              : expSplitType === 'shares'
                              ? 'Shares'
                              : currency
                          }
                          value={customValues[m.userId._id] ?? ''}
                          onChange={(e) =>
                            setCustomValues({ ...customValues, [m.userId._id]: e.target.value })
                          }
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAddExpenseOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createExpense.isPending}>
              {createExpense.isPending ? 'Saving...' : 'Save Expense'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Partial / Individual Expense Settlement Modal */}
      <Modal
        open={Boolean(partialModal)}
        onClose={() => setPartialModal(null)}
        title={`Settle: ${partialModal?.title ?? ''}`}
      >
        {partialModal && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              recordPartialPayment.mutate();
            }}
            className="space-y-4"
          >
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-sm space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Paying to</span>
                <strong>{memberNameMap.get(partialModal.creditorId) ?? 'Recipient'}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Available Remaining Debt</span>
                <strong className="text-red-600">
                  {formatCurrency(partialModal.availableToPayMinor, partialModal.currency)}
                </strong>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">
                Payment Amount ({partialModal.currency}) — Partial or Full
              </label>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                max={toMajorUnits(partialModal.availableToPayMinor, partialModal.currency)}
                required
                value={partialAmountMajor}
                onChange={(e) => setPartialAmountMajor(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">Method</label>
                <Select
                  value={partialMethod}
                  onChange={(e) => setPartialMethod(e.target.value as typeof partialMethod)}
                >
                  <option value="upi">UPI</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="cash">Cash</option>
                  <option value="other">Other</option>
                </Select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Reference #</label>
                <Input
                  value={partialRef}
                  onChange={(e) => setPartialRef(e.target.value)}
                  placeholder="Optional UTR / Ref"
                />
              </div>
            </div>

            {partialMethod === 'upi' && (
              <UpiPayBox
                recipientName={memberNameMap.get(partialModal.creditorId) ?? 'Recipient'}
                recipientUpiId={memberUpiMap.get(partialModal.creditorId)}
                amountMinor={toMinorUnits(Number(partialAmountMajor || 0), partialModal.currency)}
                currency={partialModal.currency}
                note={`SplitPro: ${partialModal.title}`}
              />
            )}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setPartialModal(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={recordPartialPayment.isPending}>
                Record Payment
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Combined Settlement Modal */}
      <Modal
        open={combinedOpen}
        onClose={() => setCombinedOpen(false)}
        title="Combined Settlement Transaction"
        maxWidth="max-w-xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            recordCombined.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Recipient</label>
              <Select
                value={combinedRecipientId}
                onChange={(e) => {
                  const rid = e.target.value;
                  setCombinedRecipientId(rid);
                  const matching = myDebts.filter((d) => d.creditorId === rid);
                  setSelectedExpenseIds(matching.map((d) => d.expenseId));
                  const sum = matching.reduce((s, d) => s + d.availableToPayMinor, 0);
                  setCombinedAmountMajor(String(toMajorUnits(sum, currency)));
                }}
              >
                {Array.from(new Set(myDebts.map((d) => d.creditorId))).map((cid) => (
                  <option key={cid} value={cid}>
                    {memberNameMap.get(cid) ?? cid}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Allocation Order</label>
              <Select
                value={combinedMode}
                onChange={(e) => setCombinedMode(e.target.value as 'chronological' | 'manual')}
              >
                <option value="chronological">Chronological (Oldest First)</option>
                <option value="manual">Manual</option>
              </Select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5">Select Expenses to Include</label>
            <div className="space-y-2 max-h-44 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              {myDebts
                .filter((d) => d.creditorId === combinedRecipientId)
                .map((d) => {
                  const checked = selectedExpenseIds.includes(d.expenseId);
                  return (
                    <label
                      key={d.expenseId}
                      className="flex items-center justify-between text-sm cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...selectedExpenseIds, d.expenseId]
                              : selectedExpenseIds.filter((id) => id !== d.expenseId);
                            setSelectedExpenseIds(next);
                          }}
                        />
                        {d.title}
                      </span>
                      <span className="font-medium">
                        {formatCurrency(d.availableToPayMinor, d.currency)}
                      </span>
                    </label>
                  );
                })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Total Payment ({currency})</label>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={combinedAmountMajor}
                onChange={(e) => setCombinedAmountMajor(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Payment Method</label>
              <Select
                value={partialMethod}
                onChange={(e) => setPartialMethod(e.target.value as typeof partialMethod)}
              >
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cash">Cash</option>
                <option value="other">Other</option>
              </Select>
            </div>
          </div>

          {partialMethod === 'upi' && combinedRecipientId && (
            <UpiPayBox
              recipientName={memberNameMap.get(combinedRecipientId) ?? 'Recipient'}
              recipientUpiId={memberUpiMap.get(combinedRecipientId)}
              amountMinor={toMinorUnits(Number(combinedAmountMajor || 0), currency)}
              currency={currency}
              note={`SplitPro: ${groupData?.group.name ?? 'Group'} settlement`}
            />
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCombinedOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={recordCombined.isPending || selectedExpenseIds.length === 0}
            >
              Record Combined Settlement
            </Button>
          </div>
        </form>
      </Modal>

      {/* Multi-Creditor Settle Selected Expenses Modal */}
      <Modal
        open={multiSettleOpen}
        onClose={() => setMultiSettleOpen(false)}
        title={`Settle ${multiSelectedIds.length} Selected Expenses`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            settleMultiInGroup.mutate();
          }}
          className="space-y-4"
        >
          {(() => {
            const selectedSet = new Set(multiSelectedIds);
            const byCreditor = new Map<string, { count: number; totalMinor: number }>();
            let grandTotal = 0;
            for (const d of myDebts) {
              if (!selectedSet.has(d.expenseId)) continue;
              const cur = byCreditor.get(d.creditorId) ?? { count: 0, totalMinor: 0 };
              cur.count += 1;
              cur.totalMinor += d.availableToPayMinor;
              grandTotal += d.availableToPayMinor;
              byCreditor.set(d.creditorId, cur);
            }
            return (
              <div className="space-y-3">
                <div className="max-h-40 overflow-y-auto p-3 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1.5">
                  {myDebts
                    .filter((d) => selectedSet.has(d.expenseId))
                    .map((d) => (
                      <div key={d.expenseId} className="flex justify-between text-xs gap-2">
                        <span className="truncate">
                          {d.title}{' '}
                          <span className="text-slate-400">({formatDate(d.expenseDate)})</span>
                        </span>
                        <span className="font-medium shrink-0">
                          {formatCurrency(d.availableToPayMinor, d.currency)}
                        </span>
                      </div>
                    ))}
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-sm space-y-1.5">
                  {Array.from(byCreditor.entries()).map(([cid, info]) => (
                    <div key={cid} className="flex justify-between text-xs">
                      <span>
                        To <strong>{memberNameMap.get(cid) ?? 'Member'}</strong> ({info.count}{' '}
                        expense{info.count === 1 ? '' : 's'})
                      </span>
                      <span className="font-semibold">
                        {formatCurrency(info.totalMinor, currency)}
                      </span>
                    </div>
                  ))}
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex justify-between font-bold">
                    <span>Total Settlement</span>
                    <span>{formatCurrency(grandTotal, currency)}</span>
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="grid grid-cols-2 gap-3">
            <Select
              value={partialMethod}
              onChange={(e) => setPartialMethod(e.target.value as typeof partialMethod)}
            >
              <option value="upi">UPI</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="cash">Cash</option>
              <option value="other">Other</option>
            </Select>
            <Input
              placeholder="Reference # (optional)"
              value={partialRef}
              onChange={(e) => setPartialRef(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setMultiSettleOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="success" disabled={settleMultiInGroup.isPending}>
              {settleMultiInGroup.isPending ? 'Settling...' : 'Settle All Selected'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Where You Owe Each Other Breakdown Modal */}
      <Modal
        open={Boolean(duesDetailUserId)}
        onClose={() => setDuesDetailUserId(null)}
        title={`Where You & ${memberNameMap.get(duesDetailUserId ?? '') ?? 'Member'} Owe Each Other`}
        maxWidth="max-w-xl"
      >
        {duesDetailUserId && (() => {
          const otherName = memberNameMap.get(duesDetailUserId) ?? 'Member';
          const myNet =
            balancesData?.memberBalances.find((m) => m.userId === user?.id)?.netBalanceMinor ?? 0;
          const otherNet =
            balancesData?.memberBalances.find((m) => m.userId === duesDetailUserId)
              ?.netBalanceMinor ?? 0;

          const relevantExpenses = (expensesData?.expenses ?? []).filter((exp) => {
            const involvesMe =
              exp.payerAllocations.some((p) => p.userId?._id === user?.id) ||
              exp.participantAllocations.some((p) => p.userId?._id === user?.id);
            const involvesOther =
              exp.payerAllocations.some((p) => p.userId?._id === duesDetailUserId) ||
              exp.participantAllocations.some((p) => p.userId?._id === duesDetailUserId);
            return involvesMe && involvesOther;
          });

          const otherOnlyExpenses = (expensesData?.expenses ?? []).filter((exp) => {
            const involvesOther =
              exp.payerAllocations.some((p) => p.userId?._id === duesDetailUserId) ||
              exp.participantAllocations.some((p) => p.userId?._id === duesDetailUserId);
            const involvesMe =
              exp.payerAllocations.some((p) => p.userId?._id === user?.id) ||
              exp.participantAllocations.some((p) => p.userId?._id === user?.id);
            return involvesOther && !involvesMe;
          });

          return (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                  <p className="text-xs text-slate-500">Your Group Net</p>
                  <p className={`font-bold ${myNet >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                    {formatCurrency(myNet, currency, true)}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                  <p className="text-xs text-slate-500">{otherName}&apos;s Group Net</p>
                  <p className={`font-bold ${otherNet >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                    {formatCurrency(otherNet, currency, true)}
                  </p>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  Expenses Involving Both of You ({relevantExpenses.length})
                </h4>
                {relevantExpenses.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No direct expense shared between you two—this balance comes from group debt
                    simplification across other members.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-52 overflow-y-auto">
                    {relevantExpenses.map((exp) => {
                      const myPaid = exp.payerAllocations
                        .filter((p) => p.userId?._id === user?.id)
                        .reduce((s, p) => s + p.amountMinor, 0);
                      const myShare = exp.participantAllocations
                        .filter((p) => p.userId?._id === user?.id)
                        .reduce((s, p) => s + p.amountMinor, 0);
                      const otherPaid = exp.payerAllocations
                        .filter((p) => p.userId?._id === duesDetailUserId)
                        .reduce((s, p) => s + p.amountMinor, 0);
                      const otherShare = exp.participantAllocations
                        .filter((p) => p.userId?._id === duesDetailUserId)
                        .reduce((s, p) => s + p.amountMinor, 0);
                      return (
                        <Link
                          key={exp._id}
                          href={`/expenses/${exp._id}`}
                          className="block p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 text-xs"
                        >
                          <div className="flex justify-between font-semibold">
                            <span>{exp.title}</span>
                            <span>{formatCurrency(exp.totalAmountMinor, exp.currency)}</span>
                          </div>
                          <p className="text-slate-500 mt-0.5">
                            You paid {formatCurrency(myPaid, exp.currency)} (share{' '}
                            {formatCurrency(myShare, exp.currency)}) &bull; {otherName} paid{' '}
                            {formatCurrency(otherPaid, exp.currency)} (share{' '}
                            {formatCurrency(otherShare, exp.currency)})
                          </p>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>

              {otherOnlyExpenses.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                    Other Group Expenses Involving {otherName} ({otherOnlyExpenses.length})
                  </h4>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {otherOnlyExpenses.map((exp) => (
                      <Link
                        key={exp._id}
                        href={`/expenses/${exp._id}`}
                        className="flex justify-between p-2 rounded-lg bg-slate-50 dark:bg-slate-800/40 text-xs hover:text-indigo-600"
                      >
                        <span>{exp.title}</span>
                        <span className="font-medium">
                          {formatCurrency(exp.totalAmountMinor, exp.currency)}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>
      <WhatsAppSummaryModal
        open={whatsappOpen}
        onClose={() => setWhatsappOpen(false)}
        title={`WhatsApp Summary — ${groupData?.group.name ?? 'Group'}`}
        initialText={whatsappSummaryText}
      />

      <Modal
        open={Boolean(editDateTarget)}
        onClose={() => setEditDateTarget(null)}
        title={`Modify Date — ${editDateTarget?.title ?? ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateExpenseDate.mutate();
          }}
          className="space-y-4"
        >
          <DateTime12hInput value={editDateIso} onChange={setEditDateIso} defaultCalendarOpen />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditDateTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={updateExpenseDate.isPending}>
              {updateExpenseDate.isPending ? 'Saving...' : 'Update Date'}
            </Button>
          </div>
        </form>
      </Modal>
      <ExpenseDetailModal
        expenseId={detailExpenseId}
        onClose={() => setDetailExpenseId(null)}
      />
    </AppShell>
  );
}
