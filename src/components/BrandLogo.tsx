interface BrandLogoProps {
  compact?: boolean;
}

/**
 * Sharp, geometric Telenet-inspired emblem & wordmark for IkBetaalJustNiksNET.
 * Mark: golden-yellow (#FFC421) broadcast squircle housing a precision-cut
 * slashed zero ("€0") fused with a right-pointing play portal in deep slate (#101D26).
 * Wordmark: high-contrast alternating white / Telenet-yellow lettering finishing
 * in a razor-sharp tilted yellow "NET" tag.
 */
export function BrandLogo({ compact = false }: BrandLogoProps) {
  const iconSize = compact
    ? 'w-6 h-6 rounded-[6px]'
    : 'w-6 h-6 sm:w-8 sm:h-8 rounded-[6px] sm:rounded-[9px]';

  return (
    <span className="inline-flex items-center gap-2 sm:gap-2.5 whitespace-nowrap shrink-0 select-none">
      {/* Sleek geometric Ø-Play broadcast mark */}
      <span
        aria-hidden="true"
        className={`relative ${iconSize} shrink-0 overflow-hidden flex items-center justify-center bg-gradient-to-br from-[#FFD633] via-[#FFC421] to-[#E59D00] shadow-[inset_0_1px_0_rgba(255,255,255,0.7),inset_0_-1px_0_rgba(0,0,0,0.2),0_8px_22px_-6px_rgba(255,196,33,0.6)] transition-transform duration-300 group-hover:scale-105`}
      >
        {/* Subtle diagonal gloss sheen */}
        <span className="pointer-events-none absolute -inset-x-2 -top-2 h-1/2 bg-gradient-to-b from-white/30 to-transparent -rotate-12" />

        <svg viewBox="0 0 32 32" className="relative w-[82%] h-[82%]" fill="none">
          {/* Precision geometric ring ("0" euros) */}
          <circle
            cx="16"
            cy="16"
            r="9.2"
            stroke="#101E28"
            strokeWidth="3.2"
          />
          {/* Crisp centered play arrow inside the ring */}
          <path
            d="M14.1 12.4a.75.75 0 0 1 1.15-.63l5.3 3.45a.75.75 0 0 1 0 1.26l-5.3 3.45a.75.75 0 0 1-1.15-.63v-6.9Z"
            fill="#101E28"
            className="origin-center transition-transform duration-200 group-hover:translate-x-[1px]"
          />
          {/* Diagonal zero-slash cut across the ring for the unmistakable "€0" joke */}
          <line
            x1="8.2"
            y1="23.8"
            x2="23.8"
            y2="8.2"
            stroke="#FFC421"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <line
            x1="8.8"
            y1="23.2"
            x2="23.2"
            y2="8.8"
            stroke="#101E28"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </svg>
      </span>

      {/* Bold Telenet-style alternating colour wordmark */}
      <span
        className={`relative font-display font-extrabold tracking-[-0.04em] leading-none flex items-center ${
          compact ? 'text-[13px]' : 'text-[13.5px] sm:text-[17px]'
        }`}
      >
        <span className="text-[#F7F9FC]">Ik</span>
        <span className="text-[#FFC421]">Betaal</span>
        <span className="text-[#F7F9FC]">Just</span>
        <span className="text-[#FFC421]">Niks</span>
        <span
          className={`ml-1 inline-flex items-center justify-center rounded-[4px] -skew-x-6 bg-[#FFC421] text-[#0F1B24] font-black tracking-[0.03em] shadow-[0_3px_12px_-3px_rgba(255,196,33,0.7)] transition-transform duration-200 group-hover:-skew-x-12 group-hover:scale-105 ${
            compact ? 'px-1.5 py-[2px] text-[9.5px]' : 'px-1 py-[2px] sm:px-1.5 sm:py-[3px] text-[9px] sm:text-[11.5px]'
          }`}
        >
          <span className="skew-x-6 group-hover:skew-x-12 transition-transform duration-200">
            NET
          </span>
        </span>

        {/* Crisp sweep underline on hover */}
        <span
          aria-hidden="true"
          className="absolute -bottom-1 left-0 right-1 h-[2px] rounded-full bg-gradient-to-r from-[#FFC421] via-[#FFE066] to-transparent origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-300"
        />
      </span>
    </span>
  );
}
