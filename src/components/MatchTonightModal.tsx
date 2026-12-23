import { Film, Play, Shuffle, Users, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { MediaImage } from '@/src/components/MediaImage';
import { ProfileAvatar } from '@/src/components/ProfileSwitcher';
import { PROFILES } from '@/src/data/profiles';
import { formatKindLabel } from '@/src/lib/format';
import { computeGroupRecommendations } from '@/src/lib/recommendations';
import type { MediaItem, ProfileDefinition, ProfileId, WatchProgressEntry } from '@/src/types/media';

interface ProfileSnapshot {
  profile: ProfileDefinition;
  watchlist: MediaItem[];
  history: WatchProgressEntry[];
  likedKeys: string[];
  dislikedKeys: string[];
}

interface MatchTonightModalProps {
  open: boolean;
  activeProfileId: ProfileId;
  candidates: MediaItem[];
  getProfileSnapshot: (id: ProfileId) => ProfileSnapshot;
  onClose: () => void;
  onPlay: (item: MediaItem) => void;
  onWatchTrailer: (item: MediaItem) => void;
  onSelect: (item: MediaItem) => void;
}

export function MatchTonightModal({
  open,
  activeProfileId,
  candidates,
  getProfileSnapshot,
  onClose,
  onPlay,
  onWatchTrailer,
  onSelect,
}: MatchTonightModalProps) {
  const [selectedIds, setSelectedIds] = useState<ProfileId[]>(() => {
    const second = PROFILES.find((p) => p.id !== activeProfileId)?.id ?? 'fleur';
    return [activeProfileId, second];
  });
  const [kindFilter, setKindFilter] = useState<'all' | 'movie' | 'tv'>('all');
  const [spotlightIndex, setSpotlightIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const toggleProfile = (id: ProfileId) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        if (prev.length <= 1) return prev;
        return prev.filter((x) => x !== id);
      }
      return [...prev, id];
    });
    setSpotlightIndex(0);
  };

  const filteredCandidates = useMemo(
    () =>
      candidates.filter((c) => {
        if (c.kind !== 'movie' && c.kind !== 'tv') return false;
        if (kindFilter !== 'all' && c.kind !== kindFilter) return false;
        return true;
      }),
    [candidates, kindFilter],
  );

  const matches = useMemo(() => {
    const snapshots = selectedIds.map((id) => getProfileSnapshot(id));
    return computeGroupRecommendations(filteredCandidates, snapshots, 18);
  }, [selectedIds, filteredCandidates, getProfileSnapshot]);

  const spotlight = matches[spotlightIndex % Math.max(1, matches.length)] ?? null;
  const selectedNames = PROFILES.filter((p) => selectedIds.includes(p.id)).map((p) => p.name);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050608]/90 backdrop-blur-xl overflow-y-auto p-4 md:p-8 flex items-start justify-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Match Tonight household picker"
    >
      <div
        className="w-full max-w-4xl rounded-3xl bg-[#0E1016] border border-white/[0.12] overflow-hidden shadow-2xl my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6 md:p-8 border-b border-white/[0.08] flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs text-[#A1A8B6]">
              <Users className="w-4 h-4" aria-hidden="true" />
              <span>Household Match</span>
            </div>
            <h2 className="font-display text-2xl md:text-3xl font-bold text-[#F5F6F8]">
              Match Tonight
            </h2>
            <p className="text-sm text-[#8A93A2]">
              Pick who is watching to blend tastes, watchlists, and likes—automatically skipping anything anyone disliked.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Match Tonight"
            className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-[#F5F6F8] shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 md:p-8 space-y-6">
          {/* Profile selector + format toggle */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              {PROFILES.map((profile) => {
                const active = selectedIds.includes(profile.id);
                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => toggleProfile(profile.id)}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-2 pl-1.5 pr-3.5 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer border ${
                      active
                        ? 'bg-[#F5F6F8] text-[#07080B] border-white'
                        : 'bg-white/[0.05] text-[#C5CBD6] border-white/[0.08] hover:bg-white/[0.12]'
                    }`}
                  >
                    <ProfileAvatar
                      profile={profile}
                      className="w-6 h-6 rounded-full"
                      textClassName="text-[10px]"
                    />
                    <span>{profile.name}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-white/[0.05] self-start md:self-auto">
              {([
                { id: 'all', label: 'Anything' },
                { id: 'movie', label: 'Movies' },
                { id: 'tv', label: 'TV Shows' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setKindFilter(tab.id);
                    setSpotlightIndex(0);
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    kindFilter === tab.id ? 'bg-white/[0.16] text-[#F5F6F8]' : 'text-[#8A93A2] hover:text-[#F5F6F8]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Spotlight blended winner */}
          {spotlight ? (
            <div className="rounded-2xl bg-[#141822] border border-white/[0.1] p-5 flex flex-col sm:flex-row gap-5 items-start sm:items-center">
              <div className="w-28 sm:w-32 aspect-[2/3] rounded-xl overflow-hidden bg-[#07080B] shrink-0">
                <MediaImage item={spotlight.item} variant="poster" className="w-full h-full" />
              </div>
              <div className="flex-1 min-w-0 space-y-3">
                <div className="space-y-1">
                  <p className="text-xs font-mono text-emerald-400">
                    {spotlight.matchPct}% match for {selectedNames.join(' + ')}
                  </p>
                  <h3 className="font-display text-2xl font-bold text-[#F5F6F8] truncate">
                    {spotlight.item.title}
                  </h3>
                  <p className="text-xs text-[#A1A8B6]">
                    {spotlight.reason} · {formatKindLabel(spotlight.item.kind)} · {spotlight.item.year || '—'}
                    {spotlight.item.rating ? ` · ${spotlight.item.rating.toFixed(1)}` : ''}
                  </p>
                </div>
                <p className="text-sm text-[#C5CBD6] line-clamp-3">
                  {spotlight.item.synopsis}
                </p>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onPlay(spotlight.item);
                      onClose();
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[#F5F6F8] text-[#07080B] text-xs font-semibold hover:bg-white cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    <span>Watch Together</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onWatchTrailer(spotlight.item)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/[0.1] hover:bg-white/[0.18] text-xs font-medium text-[#F5F6F8] cursor-pointer"
                  >
                    <Film className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Trailer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpotlightIndex((i) => (i + 1) % Math.max(1, matches.length))}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium text-[#A1A8B6] hover:text-[#F5F6F8] cursor-pointer"
                  >
                    <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Next Match</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-sm text-[#8A93A2]">
              No matching titles available for this selection yet.
            </div>
          )}

          {/* Runner-ups grid */}
          {matches.length > 1 && (
            <div className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#8A93A2]">
                More Great Matches
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3.5">
                {matches.slice(0, 12).map((m, idx) => (
                  <button
                    key={`${m.item.kind}-${m.item.id}`}
                    type="button"
                    onClick={() => {
                      if (idx === spotlightIndex) {
                        onSelect(m.item);
                        onClose();
                      } else {
                        setSpotlightIndex(idx);
                      }
                    }}
                    className={`text-left space-y-1.5 group cursor-pointer ${
                      idx === spotlightIndex ? 'opacity-100' : 'opacity-80 hover:opacity-100'
                    }`}
                  >
                    <div
                      className={`aspect-[2/3] rounded-xl overflow-hidden bg-[#111319] transition-all ${
                        idx === spotlightIndex ? 'ring-2 ring-white' : ''
                      }`}
                    >
                      <MediaImage item={m.item} variant="poster" className="w-full h-full" />
                    </div>
                    <p className="text-xs font-medium text-[#F5F6F8] truncate">{m.item.title}</p>
                    <p className="text-[11px] font-mono text-emerald-400/90">{m.matchPct}% match</p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
