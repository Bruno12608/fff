import { useState } from 'react';
import type { LogoPlate } from '@/src/data/tvChannels';

interface ChannelLogoProps {
  logoUrl?: string | null;
  logoPlate?: LogoPlate;
  name: string;
  monogram?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'tile';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<ChannelLogoProps['size']>, { box: string; img: string; text: string }> = {
  xs: {
    box: 'w-9 h-7 rounded-md p-1',
    img: 'max-w-full max-h-full',
    text: 'text-[10px]',
  },
  sm: {
    box: 'w-12 h-9 rounded-lg p-1.5',
    img: 'max-w-full max-h-full',
    text: 'text-[11px]',
  },
  md: {
    box: 'w-16 h-11 rounded-xl p-2',
    img: 'max-w-full max-h-full',
    text: 'text-xs',
  },
  lg: {
    box: 'w-24 h-16 rounded-2xl p-3',
    img: 'max-w-full max-h-full',
    text: 'text-sm',
  },
  tile: {
    box: 'h-16 sm:h-[72px] w-full max-w-[180px] rounded-xl px-4 py-2.5',
    img: 'max-w-full max-h-full',
    text: 'text-lg',
  },
};

export function ChannelLogo({
  logoUrl,
  logoPlate = 'dark',
  name,
  monogram,
  size = 'sm',
  className = '',
}: ChannelLogoProps) {
  const [errored, setErrored] = useState(false);
  const spec = SIZE_CLASSES[size];
  const isLight = logoPlate === 'light';

  if (!logoUrl || errored) {
    return (
      <div
        className={`${spec.box} flex items-center justify-center bg-white/[0.08] border border-white/[0.1] font-display font-semibold text-[#F5F6F8] shrink-0 select-none ${spec.text} ${className}`}
      >
        {(monogram || name.slice(0, 2)).toUpperCase()}
      </div>
    );
  }

  return (
    <div
      className={`${spec.box} flex items-center justify-center shrink-0 overflow-hidden transition-transform duration-200 ${
        isLight
          ? 'bg-[#F5F6F8]/[0.96] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_4px_18px_rgba(0,0,0,0.28)]'
          : 'bg-white/[0.06] ring-1 ring-white/[0.08]'
      } ${className}`}
    >
      <img
        src={logoUrl}
        alt={name}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setErrored(true)}
        className={`${spec.img} w-auto h-auto object-contain select-none`}
      />
    </div>
  );
}
