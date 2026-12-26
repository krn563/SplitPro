'use client';

import React, { useState } from 'react';
import {
  CalendarRange,
  ChevronDown,
  ChevronUp,
  Layers,
  SlidersHorizontal,
  Tag,
  X,
} from 'lucide-react';
import { Button, Input } from '@/components/ui/primitives';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { formatCurrency } from '@/lib/utils';
import type { CurrencyCode } from '@/types';

export type ExpenseDirectionFilter = 'you_owe' | 'owed_to_you' | 'settled';
export type ExpenseStatusFilter =
  | 'unpaid'
  | 'partially_paid'
  | 'pending_confirmation'
  | 'fully_paid';

export function isWithinDateRange(
  dateInput: string | Date,
  fromDate: string,
  toDate: string
): boolean {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return true;
  if (fromDate) {
    const [y, m, day] = fromDate.split('-').map(Number);
    const start = new Date(y, m - 1, day, 0, 0, 0, 0);
    if (d < start) return false;
  }
  if (toDate) {
    const [y, m, day] = toDate.split('-').map(Number);
    const end = new Date(y, m - 1, day, 23, 59, 59, 999);
    if (d > end) return false;
  }
  return true;
}

export function matchesDirectionFilters(
  flags: { youOwe: boolean; owedToYou: boolean; isSettled: boolean },
  selected: ExpenseDirectionFilter[]
): boolean {
  if (selected.length === 0) return true;
  return selected.some((f) => {
    if (f === 'you_owe') return flags.youOwe;
    if (f === 'owed_to_you') return flags.owedToYou;
    if (f === 'settled') return flags.isSettled;
    return false;
  });
}

function toYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

interface TimeFrameFilterBarProps {
  fromDate: string;
  toDate: string;
  onFromChange: (val: string) => void;
  onToChange: (val: string) => void;
  directionFilters: ExpenseDirectionFilter[];
  onDirectionFiltersChange: (next: ExpenseDirectionFilter[]) => void;
  statusFilters: ExpenseStatusFilter[];
  onStatusFiltersChange: (next: ExpenseStatusFilter[]) => void;
  availableCategories: string[];
  categoryFilters: string[];
  onCategoryFiltersChange: (next: string[]) => void;
  filteredCount: number;
  totalSpendMinor: number;
  youOweMinor: number;
  theyOweYouMinor?: number;
  currency: CurrencyCode;
  owedCount: number;
  onSettleAllInRange?: () => void;
}

const DIRECTION_LABELS: Record<ExpenseDirectionFilter, string> = {
  you_owe: 'You Owe',
  owed_to_you: 'Owed to You',
  settled: 'Settled',
};

const STATUS_OPTIONS: Array<{
  key: ExpenseStatusFilter;
  label: string;
  dot: string;
}> = [
  { key: 'unpaid', label: 'Unpaid', dot: 'bg-rose-500' },
  { key: 'partially_paid', label: 'Partially Paid', dot: 'bg-amber-500' },
  { key: 'pending_confirmation', label: 'Pending Confirm', dot: 'bg-sky-500' },
  { key: 'fully_paid', label: 'Paid', dot: 'bg-emerald-500' },
];

export function TimeFrameFilterBar({
  fromDate,
  toDate,
  onFromChange,
  onToChange,
  directionFilters,
  onDirectionFiltersChange,
  statusFilters,
  onStatusFiltersChange,
  availableCategories,
  categoryFilters,
  onCategoryFiltersChange,
  filteredCount,
  totalSpendMinor,
  youOweMinor,
  theyOweYouMinor = 0,
  currency,
  owedCount,
  onSettleAllInRange,
}: TimeFrameFilterBarProps) {
  const [open, setOpen] = useState(false);

  const activeCount =
    (fromDate ? 1 : 0) +
    (toDate ? 1 : 0) +
    directionFilters.length +
    statusFilters.length +
    categoryFilters.length;
  const hasFilter = activeCount > 0;

  const toggleItem = <T extends string>(list: T[], setList: (next: T[]) => void, item: T) => {
    setList(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  const clearAll = () => {
    onFromChange('');
    onToChange('');
    onDirectionFiltersChange([]);
    onStatusFiltersChange([]);
    onCategoryFiltersChange([]);
  };

  const applyPreset = (preset: 'all' | 'today' | '7d' | 'month') => {
    const now = new Date();
    if (preset === 'all') {
      onFromChange('');
      onToChange('');
      return;
    }
    if (preset === 'today') {
      const todayStr = toYMD(now);
      onFromChange(todayStr);
      onToChange(todayStr);
      return;
    }
    if (preset === '7d') {
      const start = new Date(now);
      start.setDate(start.getDate() - 6);
      onFromChange(toYMD(start));
      onToChange('');
      return;
    }
    if (preset === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      onFromChange(toYMD(start));
      onToChange('');
    }
  };

  return (
    <div className="rounded-2xl border border-stone-200/90 dark:border-white/[0.08] bg-white/90 dark:bg-[#0c111d]/85 backdrop-blur-xl shadow-sm transition-all">
      {/* Compact Always-Visible Control Strip */}
      <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
              open || hasFilter
                ? 'border-teal-400/60 dark:border-teal-500/40 bg-gradient-to-r from-teal-500/10 to-emerald-500/10 text-teal-700 dark:text-teal-300'
                : 'border-stone-200 dark:border-white/[0.1] bg-stone-50 dark:bg-white/[0.04] text-slate-700 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-white/[0.08]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filters</span>
            {activeCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-gradient-to-r from-teal-600 to-emerald-600 text-white text-[10px] font-bold">
                {activeCount}
              </span>
            )}
            {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {/* Compact Summary */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span>
              <strong className="text-slate-800 dark:text-slate-100">{filteredCount}</strong>{' '}
              {filteredCount === 1 ? 'expense' : 'expenses'} &bull;{' '}
              <strong className="text-slate-800 dark:text-slate-100">
                {formatCurrency(totalSpendMinor, currency)}
              </strong>
            </span>
            {youOweMinor > 0 && (
              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                Owe: {formatCurrency(youOweMinor, currency)}
              </span>
            )}
            {theyOweYouMinor > 0 && (
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                Owed: {formatCurrency(theyOweYouMinor, currency)}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {hasFilter && (
            <button
              type="button"
              onClick={clearAll}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" /> Clear
            </button>
          )}
          {owedCount > 0 && onSettleAllInRange && (
            <Button size="sm" variant="success" onClick={onSettleAllInRange}>
              <Layers className="w-3.5 h-3.5" />
              Settle All {hasFilter ? 'Filtered' : ''} ({owedCount})
            </Button>
          )}
        </div>
      </div>

      {/* Active Filter Chips when collapsed */}
      {!open && hasFilter && (
        <div className="px-3.5 pb-2.5 flex flex-wrap gap-1.5">
          {directionFilters.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => toggleItem(directionFilters, onDirectionFiltersChange, f)}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 cursor-pointer"
            >
              {DIRECTION_LABELS[f]} <X className="w-3 h-3" />
            </button>
          ))}
          {statusFilters.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => toggleItem(statusFilters, onStatusFiltersChange, s)}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-stone-100 dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              {STATUS_OPTIONS.find((o) => o.key === s)?.label ?? s} <X className="w-3 h-3" />
            </button>
          ))}
          {categoryFilters.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => toggleItem(categoryFilters, onCategoryFiltersChange, c)}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 cursor-pointer"
            >
              {c} <X className="w-3 h-3" />
            </button>
          ))}
          {fromDate && (
            <button
              type="button"
              onClick={() => onFromChange('')}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-stone-100 dark:bg-white/[0.08] text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              From: {fromDate} <X className="w-3 h-3" />
            </button>
          )}
          {toDate && (
            <button
              type="button"
              onClick={() => onToChange('')}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-stone-100 dark:bg-white/[0.08] text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              To: {toDate} <X className="w-3 h-3" />
            </button>
          )}
        </div>
      )}

      {/* Immersive Expanded Multi-Filter Studio */}
      {open && (
        <div className="px-4 pb-4 pt-3 border-t border-stone-200/80 dark:border-white/[0.08] bg-gradient-to-b from-stone-50/50 to-transparent dark:from-white/[0.02] dark:to-transparent space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            {/* Balance Direction */}
            <div className="space-y-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Balance Direction
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(['you_owe', 'owed_to_you', 'settled'] as ExpenseDirectionFilter[]).map((key) => {
                  const active = directionFilters.includes(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleItem(directionFilters, onDirectionFiltersChange, key)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                        active
                          ? 'bg-gradient-to-r from-teal-600 to-emerald-600 border-transparent text-white shadow-sm'
                          : 'bg-white dark:bg-white/[0.03] border-stone-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      {DIRECTION_LABELS[key]}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Payment Status */}
            <div className="space-y-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Payment Status
              </span>
              <div className="flex flex-wrap gap-1.5">
                {STATUS_OPTIONS.map((opt) => {
                  const active = statusFilters.includes(opt.key);
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => toggleItem(statusFilters, onStatusFiltersChange, opt.key)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
                        active
                          ? 'bg-gradient-to-r from-teal-600 to-emerald-600 border-transparent text-white shadow-sm'
                          : 'bg-white dark:bg-white/[0.03] border-stone-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-white' : opt.dot}`}
                      />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Category Multi-Select with Category Icons */}
          {availableCategories.length > 0 && (
            <div className="space-y-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1">
                <Tag className="w-3 h-3" /> Categories
              </span>
              <div className="flex flex-wrap gap-1.5">
                {availableCategories.map((cat) => {
                  const active = categoryFilters.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleItem(categoryFilters, onCategoryFiltersChange, cat)}
                      className={`inline-flex items-center gap-1.5 pl-1.5 pr-3 py-1 rounded-xl text-xs font-medium border transition cursor-pointer ${
                        active
                          ? 'bg-gradient-to-r from-teal-600 to-emerald-600 border-transparent text-white shadow-sm'
                          : 'bg-white dark:bg-white/[0.03] border-stone-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 hover:bg-stone-100 dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      <CategoryIcon category={cat} size="sm" className="w-5 h-5 rounded-md" />
                      <span>{cat}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Time Frame */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1">
                <CalendarRange className="w-3.5 h-3.5" /> Time Frame
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => applyPreset('all')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition ${
                    !fromDate && !toDate
                      ? 'bg-teal-600 text-white'
                      : 'bg-stone-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  All Time
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('today')}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-stone-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300 hover:bg-stone-200 dark:hover:bg-white/[0.12] cursor-pointer"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('7d')}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-stone-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300 hover:bg-stone-200 dark:hover:bg-white/[0.12] cursor-pointer"
                >
                  Last 7d → All
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('month')}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-stone-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300 hover:bg-stone-200 dark:hover:bg-white/[0.12] cursor-pointer"
                >
                  This Month → All
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 w-10 shrink-0">From:</span>
                <Input
                  type="date"
                  value={fromDate}
                  onChange={(e) => onFromChange(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 w-10 shrink-0">To:</span>
                <Input
                  type="date"
                  value={toDate}
                  onChange={(e) => onToChange(e.target.value)}
                  className="h-8 text-xs"
                  title="Leave empty to show up to now / all"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
