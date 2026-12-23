import { BarChart3, Check, Cloud, LogOut, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { PROFILES } from '@/src/data/profiles';
import type { ProfileDefinition, ProfileId } from '@/src/types/media';

interface ProfileAvatarProps {
  profile: ProfileDefinition;
  className?: string;
  textClassName?: string;
}

export function ProfileAvatar({
  profile,
  className = 'w-8 h-8 rounded-lg',
  textClassName = 'text-sm',
}: ProfileAvatarProps) {
  return (
    <span
      style={{
        background: `linear-gradient(160deg, ${profile.tone[0]} 0%, ${profile.tone[1]} 100%)`,
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.34), inset 0 -10px 18px rgba(0,0,0,0.24)',
      }}
      className={`relative flex items-center justify-center overflow-hidden font-display font-extrabold tracking-tight text-white shrink-0 select-none ${textClassName} ${className}`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/[0.18] to-transparent"
      />
      <span className="relative z-10 drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)]">
        {profile.initials}
      </span>
    </span>
  );
}

interface ProfileMenuProps {
  activeProfile: ProfileDefinition;
  onSwitchProfile: (id: ProfileId) => void;
  onOpenFullPicker: () => void;
  onOpenTasteStats?: () => void;
  cloudUserEmail?: string | null;
  onSignInCloud?: () => void;
  onSignOutCloud?: () => void;
}

export function ProfileMenu({
  activeProfile,
  onSwitchProfile,
  onOpenFullPicker,
  onOpenTasteStats,
  cloudUserEmail,
  onSignInCloud,
  onSignOutCloud,
}: ProfileMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onClickOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onClickOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Profile: ${activeProfile.name}. Switch profile`}
        aria-expanded={open}
        style={{
          background: `linear-gradient(145deg, ${activeProfile.tone[0]}, ${activeProfile.tone[1]})`,
        }}
        className="w-8 h-8 rounded-full border border-white/25 hover:border-white/55 flex items-center justify-center overflow-hidden transition-colors cursor-pointer"
      >
        <ProfileAvatar profile={activeProfile} className="w-full h-full rounded-full" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-11 w-56 rounded-2xl bg-[#0F1118]/96 backdrop-blur-xl border border-white/[0.1] shadow-2xl p-2 space-y-1 z-50"
        >
          <p className="px-3 pt-1.5 pb-1 text-[11px] text-[#8A93A2]">Switch profile</p>
          {PROFILES.map((profile) => {
            const active = profile.id === activeProfile.id;
            return (
              <button
                key={profile.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  onSwitchProfile(profile.id);
                  setOpen(false);
                }}
                className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                  active ? 'bg-white/[0.1]' : 'hover:bg-white/[0.06]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <ProfileAvatar
                    profile={profile}
                    className="w-7 h-7 rounded-full border border-white/20"
                    textClassName="text-[10px]"
                  />
                  <span className="text-sm font-medium text-[#F5F6F8] truncate">
                    {profile.name}
                  </span>
                </div>
                {active && <Check className="w-3.5 h-3.5 text-[#F5F6F8] shrink-0" aria-hidden="true" />}
              </button>
            );
          })}
          <div className="h-px bg-white/[0.08] my-1" />
          {onOpenTasteStats && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onOpenTasteStats();
              }}
              className="w-full px-3 py-2 rounded-xl flex items-center gap-2 text-left text-xs font-medium text-[#A1A8B6] hover:text-[#F5F6F8] hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Taste Stats</span>
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onOpenFullPicker();
            }}
            className="w-full px-3 py-2 rounded-xl text-left text-xs font-medium text-[#A1A8B6] hover:text-[#F5F6F8] hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            Who&apos;s watching?
          </button>

          {onSignInCloud && !cloudUserEmail && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onSignInCloud();
              }}
              className="w-full px-3 py-2 rounded-xl flex items-center gap-2 text-left text-xs font-medium text-[#F5F6F8] bg-white/[0.07] hover:bg-white/[0.14] transition-colors cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Sign in to sync devices</span>
            </button>
          )}

          {onSignOutCloud && cloudUserEmail && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onSignOutCloud();
              }}
              className="w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-medium text-[#A1A8B6] hover:text-[#F5F6F8] hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <span className="truncate">{cloudUserEmail}</span>
              <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface ProfilePickerModalProps {
  open: boolean;
  activeProfileId: ProfileId;
  subtitle?: string;
  onSelect: (id: ProfileId) => void;
  onClose: () => void;
}

export function ProfilePickerModal({
  open,
  activeProfileId,
  subtitle,
  onSelect,
  onClose,
}: ProfilePickerModalProps) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="kino-backdrop-in fixed inset-0 z-50 bg-[#040508]/95 backdrop-blur-2xl flex items-center justify-center p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Choose profile"
    >
      <div aria-hidden="true" className="ui-grid-backdrop pointer-events-none absolute inset-0 opacity-80" />
      <div
        aria-hidden="true"
        className="kino-ambient-glow pointer-events-none absolute w-[720px] h-[380px] rounded-full bg-[radial-gradient(ellipse,rgba(99,102,241,0.22),transparent_68%)]"
      />
      <button
        type="button"
        onClick={onClose}
        aria-label="Close profile picker"
        className="kino-btn-glass absolute top-6 right-6 w-10 h-10 rounded-full flex items-center justify-center cursor-pointer"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>

      <div className="relative z-10 w-full max-w-4xl space-y-10 text-center">
        <div className="space-y-2 kino-animate-in">
          <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#F5F6F8] text-balance">
            Who&apos;s watching?
          </h2>
          <p className="text-sm text-[#A7B0C0]">
            {subtitle ??
              'Personal watchlist, watch history, TV reminders & smart picks for Movies & TV Shows.'}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-6 sm:gap-7">
          {PROFILES.map((profile, idx) => {
            const active = profile.id === activeProfileId;
            return (
              <button
                key={profile.id}
                type="button"
                onClick={() => {
                  onSelect(profile.id);
                  onClose();
                }}
                style={{ animationDelay: `${60 + idx * 55}ms` }}
                className="kino-animate-in group flex flex-col items-center gap-3.5 cursor-pointer"
              >
                <div
                  style={{
                    boxShadow: active
                      ? `0 22px 48px -12px ${profile.tone[0]}88`
                      : `0 18px 34px -16px rgba(0,0,0,0.9)`,
                  }}
                  className={`relative w-28 h-28 sm:w-32 sm:h-32 rounded-2xl overflow-hidden transition-all duration-200 group-hover:scale-[1.06] group-hover:-translate-y-1.5 ${
                    active
                      ? 'ring-[3px] ring-white'
                      : 'ring-1 ring-white/[0.14] group-hover:ring-[3px] group-hover:ring-white/85'
                  }`}
                >
                  <ProfileAvatar
                    profile={profile}
                    className="w-full h-full rounded-none"
                    textClassName="text-5xl sm:text-6xl font-extrabold"
                  />
                </div>
                <div className="space-y-0.5">
                  <p
                    className={`text-base font-semibold transition-colors ${
                      active ? 'text-white' : 'text-[#CBD5E1] group-hover:text-white'
                    }`}
                  >
                    {profile.name}
                  </p>
                  <p className="text-[11px] text-[#70798A] line-clamp-2 max-w-[148px]">
                    {profile.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
