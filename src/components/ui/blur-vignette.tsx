import { type CSSProperties, type ReactNode, createContext, useContext } from 'react';
import { cn } from '@/src/lib/utils';

interface BlurVignetteContextValue {
  radius: string;
  inset: string;
  transitionLength: string;
  blur: string;
}

const BlurVignetteContext = createContext<BlurVignetteContextValue>({
  radius: '18px',
  inset: '14px',
  transitionLength: '44px',
  blur: '8px',
});

interface BlurVignetteProps {
  children: ReactNode;
  className?: string;
  radius?: string;
  inset?: string;
  transitionLength?: string;
  blur?: string;
}

/**
 * Adapted from ui-layouts/uilayouts BlurVignette.
 * Applies an optical edge-blur frame around cinema stills and hero backdrops.
 */
export function BlurVignette({
  children,
  className,
  radius = '18px',
  inset = '14px',
  transitionLength = '44px',
  blur = '8px',
}: BlurVignetteProps) {
  return (
    <BlurVignetteContext.Provider value={{ radius, inset, transitionLength, blur }}>
      <div
        className={cn('relative overflow-hidden', className)}
        style={{ borderRadius: radius }}
      >
        {children}
      </div>
    </BlurVignetteContext.Provider>
  );
}

interface BlurVignetteOverlayProps {
  className?: string;
  children?: ReactNode;
}

export function BlurVignetteOverlay({ className, children }: BlurVignetteOverlayProps) {
  const { radius, inset, transitionLength, blur } = useContext(BlurVignetteContext);

  return (
    <div
      aria-hidden={!children}
      className={cn('blur-vignette pointer-events-none z-10', className)}
      style={
        {
          '--radius': radius,
          '--inset': inset,
          '--transition-length': transitionLength,
          '--blur': blur,
        } as CSSProperties
      }
    >
      {children}
    </div>
  );
}
