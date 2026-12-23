import { type HTMLAttributes, type MouseEvent, type ReactNode, useRef } from 'react';
import { cn } from '@/src/lib/utils';

interface SpotlightCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  className?: string;
  spotlightColor?: string;
  borderGlowColor?: string;
  spotlightSize?: number;
}

/**
 * Adapted from ui-layouts/uilayouts SpotlightCard.
 * Uses CSS custom properties for zero-rerender 60fps pointer tracking.
 */
export function SpotlightCard({
  children,
  className,
  spotlightColor = 'rgba(129, 140, 248, 0.14)',
  borderGlowColor = 'rgba(165, 180, 252, 0.42)',
  spotlightSize = 420,
  onMouseMove,
  onMouseLeave,
  ...props
}: SpotlightCardProps) {
  const ref = useRef<HTMLDivElement>(null);

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      el.style.setProperty('--spot-x', `${event.clientX - rect.left}px`);
      el.style.setProperty('--spot-y', `${event.clientY - rect.top}px`);
      el.style.setProperty('--spot-opacity', '1');
    }
    onMouseMove?.(event);
  };

  const handleMouseLeave = (event: MouseEvent<HTMLDivElement>) => {
    ref.current?.style.setProperty('--spot-opacity', '0');
    onMouseLeave?.(event);
  };

  return (
    <div
      ref={ref}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={
        {
          '--spot-x': '50%',
          '--spot-y': '0%',
          '--spot-opacity': '0',
          '--spot-color': spotlightColor,
          '--spot-border': borderGlowColor,
          '--spot-size': `${spotlightSize}px`,
        } as React.CSSProperties
      }
      className={cn(
        'group/spot relative overflow-hidden rounded-2xl',
        className,
      )}
      {...props}
    >
      {/* Surface radial spotlight wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 rounded-[inherit] transition-opacity duration-300"
        style={{
          opacity: 'var(--spot-opacity)',
          background:
            'radial-gradient(var(--spot-size) circle at var(--spot-x) var(--spot-y), var(--spot-color), transparent 62%)',
        }}
      />
      {/* Specular perimeter ring glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20 rounded-[inherit] p-px transition-opacity duration-300"
        style={{
          opacity: 'var(--spot-opacity)',
          background:
            'radial-gradient(280px circle at var(--spot-x) var(--spot-y), var(--spot-border), transparent 72%)',
          WebkitMask:
            'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMaskComposite: 'xor',
          maskComposite: 'exclude',
        }}
      />
      {children}
    </div>
  );
}
