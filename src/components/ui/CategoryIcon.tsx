'use client';

import React from 'react';
import {
  Briefcase,
  Building2,
  CalendarDays,
  Car,
  Film,
  Fuel,
  GraduationCap,
  Heart,
  HeartHandshake,
  HeartPulse,
  Home,
  PartyPopper,
  Plane,
  Repeat,
  ShoppingBag,
  ShoppingCart,
  Tag,
  TrendingUp,
  Users,
  Utensils,
  Wifi,
  Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const EXPENSE_CATEGORY_MAP: Record<
  string,
  { icon: React.ComponentType<{ className?: string }>; bg: string; fg: string }
> = {
  food: {
    icon: Utensils,
    bg: 'bg-orange-100 dark:bg-orange-500/15',
    fg: 'text-orange-600 dark:text-orange-400',
  },
  groceries: {
    icon: ShoppingCart,
    bg: 'bg-emerald-100 dark:bg-emerald-500/15',
    fg: 'text-emerald-600 dark:text-emerald-400',
  },
  rent: {
    icon: Home,
    bg: 'bg-indigo-100 dark:bg-indigo-500/15',
    fg: 'text-indigo-600 dark:text-indigo-400',
  },
  utilities: {
    icon: Zap,
    bg: 'bg-amber-100 dark:bg-amber-500/15',
    fg: 'text-amber-600 dark:text-amber-400',
  },
  travel: {
    icon: Plane,
    bg: 'bg-sky-100 dark:bg-sky-500/15',
    fg: 'text-sky-600 dark:text-sky-400',
  },
  transport: {
    icon: Car,
    bg: 'bg-blue-100 dark:bg-blue-500/15',
    fg: 'text-blue-600 dark:text-blue-400',
  },
  fuel: {
    icon: Fuel,
    bg: 'bg-rose-100 dark:bg-rose-500/15',
    fg: 'text-rose-600 dark:text-rose-400',
  },
  entertainment: {
    icon: Film,
    bg: 'bg-purple-100 dark:bg-purple-500/15',
    fg: 'text-purple-600 dark:text-purple-400',
  },
  shopping: {
    icon: ShoppingBag,
    bg: 'bg-pink-100 dark:bg-pink-500/15',
    fg: 'text-pink-600 dark:text-pink-400',
  },
  healthcare: {
    icon: HeartPulse,
    bg: 'bg-red-100 dark:bg-red-500/15',
    fg: 'text-red-600 dark:text-red-400',
  },
  education: {
    icon: GraduationCap,
    bg: 'bg-teal-100 dark:bg-teal-500/15',
    fg: 'text-teal-600 dark:text-teal-400',
  },
  accommodation: {
    icon: Building2,
    bg: 'bg-violet-100 dark:bg-violet-500/15',
    fg: 'text-violet-600 dark:text-violet-400',
  },
  internet: {
    icon: Wifi,
    bg: 'bg-cyan-100 dark:bg-cyan-500/15',
    fg: 'text-cyan-600 dark:text-cyan-400',
  },
  subscriptions: {
    icon: Repeat,
    bg: 'bg-fuchsia-100 dark:bg-fuchsia-500/15',
    fg: 'text-fuchsia-600 dark:text-fuchsia-400',
  },
  income: {
    icon: TrendingUp,
    bg: 'bg-emerald-100 dark:bg-emerald-500/15',
    fg: 'text-emerald-600 dark:text-emerald-400',
  },
};

export function CategoryIcon({
  category,
  size = 'md',
  className,
}: {
  category?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const key = (category ?? 'miscellaneous').toLowerCase().trim();
  const match = EXPENSE_CATEGORY_MAP[key] ?? {
    icon: Tag,
    bg: 'bg-slate-100 dark:bg-slate-800',
    fg: 'text-slate-600 dark:text-slate-300',
  };
  const Icon = match.icon;
  const sizes = {
    sm: 'w-7 h-7 rounded-lg',
    md: 'w-9 h-9 rounded-xl',
    lg: 'w-11 h-11 rounded-2xl',
  };
  const iconSizes = {
    sm: 'w-3.5 h-3.5',
    md: 'w-4 h-4',
    lg: 'w-5 h-5',
  };

  return (
    <div
      className={cn(
        'inline-flex items-center justify-center shrink-0',
        sizes[size],
        match.bg,
        match.fg,
        className
      )}
    >
      <Icon className={iconSizes[size]} />
    </div>
  );
}

const GROUP_CATEGORY_MAP: Record<
  string,
  { icon: React.ComponentType<{ className?: string }>; gradient: string }
> = {
  trip: { icon: Plane, gradient: 'from-sky-500 to-indigo-600' },
  roommates: { icon: Home, gradient: 'from-indigo-500 to-violet-600' },
  family: { icon: HeartHandshake, gradient: 'from-emerald-500 to-teal-600' },
  couple: { icon: Heart, gradient: 'from-pink-500 to-rose-600' },
  party: { icon: PartyPopper, gradient: 'from-amber-500 to-orange-600' },
  event: { icon: CalendarDays, gradient: 'from-purple-500 to-fuchsia-600' },
  project: { icon: Briefcase, gradient: 'from-slate-600 to-slate-800' },
  household: { icon: Building2, gradient: 'from-cyan-500 to-blue-600' },
};

export function GroupIcon({
  category,
  className,
}: {
  category?: string;
  className?: string;
}) {
  const key = (category ?? 'general').toLowerCase().trim();
  const match = GROUP_CATEGORY_MAP[key] ?? {
    icon: Users,
    gradient: 'from-indigo-500 to-violet-600',
  };
  const Icon = match.icon;

  return (
    <div
      className={cn(
        'w-10 h-10 rounded-xl bg-gradient-to-br text-white flex items-center justify-center shrink-0 shadow-sm',
        match.gradient,
        className
      )}
    >
      <Icon className="w-5 h-5" />
    </div>
  );
}

export function AvatarBadge({
  name,
  size = 'md',
  className,
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const initials = (name || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  const sizes = {
    sm: 'w-7 h-7 text-xs rounded-lg',
    md: 'w-9 h-9 text-xs rounded-xl',
    lg: 'w-11 h-11 text-sm rounded-2xl',
  };

  return (
    <div
      className={cn(
        'inline-flex items-center justify-center font-bold bg-gradient-to-br from-teal-500 to-emerald-600 text-white shrink-0 shadow-sm shadow-teal-500/20',
        sizes[size],
        className
      )}
    >
      {initials || 'U'}
    </div>
  );
}
