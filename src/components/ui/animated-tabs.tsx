import { motion } from 'motion/react';
import { type ReactNode } from 'react';
import { cn } from '@/src/lib/utils';

export interface AnimatedTabOption<T extends string> {
  id: T;
  label: string;
  icon?: ReactNode;
  badge?: string | number;
}

interface AnimatedTabsProps<T extends string> {
  tabs: ReadonlyArray<AnimatedTabOption<T>>;
  value: T;
  onChange: (value: T) => void;
  layoutId: string;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  variant?: 'pill' | 'segmented';
  className?: string;
}

/**
 * Adapted from ui-layouts/uilayouts Tab with spring layoutId indicator.
 */
export function AnimatedTabs<T extends string>({
  tabs,
  value,
  onChange,
  layoutId,
  ariaLabel,
  size = 'sm',
  variant = 'segmented',
  className,
}: AnimatedTabsProps<T>) {
  const isPill = variant === 'pill';

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'kino-segmented inline-flex items-center gap-0.5 p-1 overflow-x-auto no-scrollbar max-w-full',
        isPill ? 'rounded-full' : 'rounded-xl',
        className,
      )}
    >
      {tabs.map((tab) => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={cn(
              'relative inline-flex items-center justify-center gap-1.5 font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-200',
              isPill ? 'rounded-full' : 'rounded-lg',
              size === 'sm' ? 'px-3.5 py-1.5 text-xs' : 'px-4 py-2 text-[13px]',
              active
                ? 'text-[#050609] font-semibold'
                : 'text-[#A6B0C2] hover:text-[#F5F6F8]',
            )}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                aria-hidden="true"
                transition={{
                  type: 'spring',
                  stiffness: 420,
                  damping: 32,
                  mass: 0.75,
                }}
                className={cn(
                  'absolute inset-0 z-0 kino-segment-active',
                  isPill ? 'rounded-full' : 'rounded-lg',
                )}
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {tab.icon}
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={cn(
                    'text-[10px] font-mono tabular-nums',
                    active ? 'text-[#050609]/65' : 'text-[#737D90]',
                  )}
                >
                  {tab.badge}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
