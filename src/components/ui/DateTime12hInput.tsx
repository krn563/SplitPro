'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { Input, Select } from '@/components/ui/primitives';

interface DateTime12hInputProps {
  value: string; // ISO string
  onChange: (isoString: string) => void;
  label?: string;
  defaultCalendarOpen?: boolean;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function DateTime12hInput({
  value,
  onChange,
  label = 'Date & Time',
  defaultCalendarOpen = false,
}: DateTime12hInputProps) {
  const parsed = useMemo(() => {
    const d = value ? new Date(value) : new Date();
    const safe = Number.isNaN(d.getTime()) ? new Date() : d;
    const year = safe.getFullYear();
    const month = safe.getMonth();
    const day = safe.getDate();
    const h24 = safe.getHours();
    const ampm: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    const minute = safe.getMinutes();
    return {
      dateObj: safe,
      year,
      month,
      day,
      dateStr: `${year}-${pad2(month + 1)}-${pad2(day)}`,
      hour12: h12,
      minute,
      ampm,
    };
  }, [value]);

  const [calendarOpen, setCalendarOpen] = useState(defaultCalendarOpen);
  const [viewYear, setViewYear] = useState(parsed.year);
  const [viewMonth, setViewMonth] = useState(parsed.month);

  useEffect(() => {
    setViewYear(parsed.year);
    setViewMonth(parsed.month);
  }, [parsed.year, parsed.month]);

  const emitYMD = (
    year: number,
    month: number,
    day: number,
    nextHour12: number,
    nextMinute: number,
    nextAmPm: 'AM' | 'PM'
  ) => {
    let h24 = nextHour12 % 12;
    if (nextAmPm === 'PM') h24 += 12;
    const minClamped = Math.max(0, Math.min(59, Number.isFinite(nextMinute) ? nextMinute : 0));
    const dt = new Date(year, month, day, h24, minClamped, 0, 0);
    if (!Number.isNaN(dt.getTime())) {
      onChange(dt.toISOString());
    }
  };

  const emitDateStr = (
    nextDate: string,
    nextHour12: number,
    nextMinute: number,
    nextAmPm: 'AM' | 'PM'
  ) => {
    if (!nextDate) return;
    const [y, m, d] = nextDate.split('-').map(Number);
    if (!y || !m || !d) return;
    emitYMD(y, m - 1, d, nextHour12, nextMinute, nextAmPm);
  };

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDayOffset = new Date(viewYear, viewMonth, 1).getDay();

  const today = new Date();
  const isSameDay = (y: number, m: number, d: number, ref: Date) =>
    ref.getFullYear() === y && ref.getMonth() === m && ref.getDate() === d;

  const setQuickDate = (daysAgo: number) => {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    emitYMD(
      d.getFullYear(),
      d.getMonth(),
      d.getDate(),
      parsed.hour12,
      parsed.minute,
      parsed.ampm
    );
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setCalendarOpen(false);
  };

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const formattedDisplay = parsed.dateObj.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div className="space-y-2.5">
      {label && <label className="block text-sm font-medium">{label}</label>}

      {/* Date Trigger + Quick Presets */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setCalendarOpen((o) => !o)}
          className="flex-1 min-w-[160px] flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium hover:border-indigo-400 transition cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-teal-500" />
            <span>{formattedDisplay}</span>
          </span>
          <span className="text-[11px] text-teal-600 dark:text-teal-400">
            {calendarOpen ? 'Hide' : 'Pick date'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setQuickDate(0)}
          className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          Today
        </button>
        <button
          type="button"
          onClick={() => setQuickDate(1)}
          className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          Yesterday
        </button>
      </div>

      {/* Interactive Calendar Grid */}
      {calendarOpen && (
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/95 space-y-3 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={prevMonth}
              className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1.5">
              <Select
                value={String(viewMonth)}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="h-8 text-xs py-1"
              >
                {MONTH_NAMES.map((m, idx) => (
                  <option key={m} value={idx}>
                    {m}
                  </option>
                ))}
              </Select>
              <Select
                value={String(viewYear)}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="h-8 text-xs py-1 w-20"
              >
                {Array.from({ length: 11 }, (_, i) => today.getFullYear() - 5 + i).map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </Select>
            </div>

            <button
              type="button"
              onClick={nextMonth}
              className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-slate-400">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {Array.from({ length: firstDayOffset }).map((_, idx) => (
              <div key={`empty-${idx}`} />
            ))}
            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((dayNum) => {
              const selected =
                parsed.year === viewYear && parsed.month === viewMonth && parsed.day === dayNum;
              const isToday = isSameDay(viewYear, viewMonth, dayNum, today);
              return (
                <button
                  key={dayNum}
                  type="button"
                  onClick={() => {
                    emitYMD(
                      viewYear,
                      viewMonth,
                      dayNum,
                      parsed.hour12,
                      parsed.minute,
                      parsed.ampm
                    );
                    setCalendarOpen(false);
                  }}
                  className={`h-8 rounded-lg font-medium transition cursor-pointer ${
                    selected
                      ? 'bg-teal-600 text-white shadow-sm'
                      : isToday
                        ? 'border border-teal-400 text-teal-600 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/40'
                        : 'hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {dayNum}
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">Or type exact date:</span>
            <Input
              type="date"
              value={parsed.dateStr}
              onChange={(e) =>
                emitDateStr(e.target.value, parsed.hour12, parsed.minute, parsed.ampm)
              }
              className="h-8 text-xs w-40"
            />
          </div>
        </div>
      )}

      {/* 12-Hour Time Picker */}
      <div className="flex items-center gap-2">
        <span className="text-xs text-slate-500 flex items-center gap-1 shrink-0">
          <Clock className="w-3.5 h-3.5" /> Time:
        </span>
        <div className="grid grid-cols-3 gap-1.5 flex-1">
          <Select
            aria-label="Hour"
            value={String(parsed.hour12)}
            onChange={(e) =>
              emitDateStr(parsed.dateStr, Number(e.target.value), parsed.minute, parsed.ampm)
            }
          >
            {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
              <option key={h} value={h}>
                {pad2(h)} hr
              </option>
            ))}
          </Select>
          <Input
            type="number"
            aria-label="Minute"
            min={0}
            max={59}
            value={pad2(parsed.minute)}
            onChange={(e) => {
              const val = Math.max(0, Math.min(59, Number(e.target.value || 0)));
              emitDateStr(parsed.dateStr, parsed.hour12, val, parsed.ampm);
            }}
          />
          <Select
            aria-label="AM or PM"
            value={parsed.ampm}
            onChange={(e) =>
              emitDateStr(
                parsed.dateStr,
                parsed.hour12,
                parsed.minute,
                e.target.value as 'AM' | 'PM'
              )
            }
          >
            <option value="AM">AM</option>
            <option value="PM">PM</option>
          </Select>
        </div>
      </div>
    </div>
  );
}
