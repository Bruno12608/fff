import { type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/src/lib/utils';

interface ShineButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: 'accent' | 'light' | 'ring';
}

/**
 * Adapted from ui-layouts/uilayouts ButtonBackgroundShine & ButtonRotatingGradient.
 */
export function ShineButton({
  children,
  className,
  variant = 'accent',
  type = 'button',
  ...props
}: ShineButtonProps) {
  if (variant === 'ring') {
    return (
      <button
        type={type}
        className={cn(
          'group/ring relative inline-flex overflow-hidden rounded-full p-[1px] cursor-pointer transition-transform duration-150 active:scale-[0.97]',
          className,
        )}
        {...props}
      >
        <span
          aria-hidden="true"
          className="absolute inset-[-1000%] animate-[spin_4s_linear_infinite] bg-[conic-gradient(from_90deg_at_50%_50%,#6366F1_0%,#E2E8F0_30%,#38BDF8_50%,#1E2235_75%,#6366F1_100%)] opacity-85 group-hover/ring:opacity-100 transition-opacity"
        />
        <span className="relative z-10 inline-flex w-full h-full items-center justify-center gap-2 rounded-full bg-[#090B12]/95 px-3.5 py-1.5 text-xs font-semibold text-[#F5F6F8] backdrop-blur-xl transition-colors group-hover/ring:bg-[#101422]/92 whitespace-nowrap">
          {children}
        </span>
      </button>
    );
  }

  if (variant === 'light') {
    return (
      <button
        type={type}
        className={cn(
          'relative inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-semibold text-[#050609] cursor-pointer overflow-hidden',
          'bg-[linear-gradient(110deg,#FFFFFF,42%,#E2E8F8,52%,#FFFFFF)] bg-[length:220%_100%] animate-background-shine',
          'border border-white/85 shadow-[inset_0_1px_0_#FFFFFF,0_10px_28px_-8px_rgba(255,255,255,0.42),0_4px_14px_-4px_rgba(0,0,0,0.65)]',
          'transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.97] whitespace-nowrap shrink-0',
          className,
        )}
        {...props}
      >
        {children}
      </button>
    );
  }

  return (
    <button
      type={type}
      className={cn(
        'relative inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-white cursor-pointer overflow-hidden',
        'bg-[linear-gradient(110deg,#5B5DF0,44%,#818CF8,52%,#4F46E5)] bg-[length:220%_100%] animate-background-shine',
        'border border-indigo-300/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_12px_28px_-8px_rgba(99,102,241,0.62)]',
        'transition-transform duration-150 hover:-translate-y-0.5 active:scale-[0.97] whitespace-nowrap shrink-0',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
