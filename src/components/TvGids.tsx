import {
  Bell,
  BellOff,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  Monitor,
  Pin,
  Play,
  RotateCcw,
  Search,
  Tv,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChannelLogo } from '@/src/components/ChannelLogo';
import { resolveTvLogo } from '@/src/data/tvChannels';
import { fetchTvGuide } from '@/src/lib/api';
import type { TvGuideChannel, TvGuideProgram, TvReminder } from '@/src/types/media';

interface TvGidsProps {
  onOpenChannel: (channel: { name: string; url: string; autoSelect?: string }) => void;
  reminders: TvReminder[];
  onToggleReminder: (reminder: TvReminder) => void;
  hasDesktopBridge: boolean;
  activeProfileName?: string;
  tasteGenres?: string[];
}

const FAV_CHANNELS_KEY = 'kino.tv.favoriteChannels.v1';

const GENRE_KEYWORDS: Record<string, string[]> = {
  Crime: ['crime', 'misdaad', 'detective', 'murder', 'moord', 'police', 'politie', 'thriller', 'krimi'],
  Drama: ['drama', 'serie', 'series', 'fiction', 'fictie'],
  Comedy: ['comedy', 'komedie', 'humor', 'sitcom'],
  Documentary: ['docu', 'documentary', 'documentaire', 'history', 'geschiedenis', 'nature', 'natuur'],
  Action: ['action', 'actie', 'adventure', 'avontuur', 'sci-fi'],
  Thriller: ['thriller', 'suspense', 'mystery', 'mysterie'],
  Mystery: ['mystery', 'mysterie', 'detective', 'crime'],
  Romance: ['romance', 'romantiek', 'love', 'liefde'],
  Sport: ['sport', 'football', 'voetbal', 'cycling', 'wielrennen', 'formula', 'f1'],
  Biography: ['bio', 'documentaire', 'docu', 'history'],
  History: ['history', 'geschiedenis', 'war', 'oorlog', 'docu'],
  Fantasy: ['fantasy', 'fantasie', 'sci-fi'],
};

const NETWORK_ACCENT: Record<TvGuideChannel['network'], { dot: string; glow: string }> = {
  'VRT MAX': { dot: '#38BDF8', glow: 'rgba(56,189,248,0.18)' },
  'VTM GO': { dot: '#FB7185', glow: 'rgba(251,113,133,0.18)' },
  Play: { dot: '#C084FC', glow: 'rgba(192,132,252,0.18)' },
  NPO: { dot: '#FB923C', glow: 'rgba(251,146,60,0.18)' },
};

function categoryAccent(categories: string[], title: string): { color: string; label: string | null } {
  const hay = `${categories.join(' ')} ${title}`.toLowerCase();
  if (/(sport|voetbal|football|wielren|cycling|tennis|f1|formula|match|koers|athlet)/i.test(hay)) {
    return { color: '#34D399', label: 'Sport' };
  }
  if (/(film|movie|cinema|bioscoop)/i.test(hay)) {
    return { color: '#F59E0B', label: 'Film' };
  }
  if (/(nieuws|news|journaal|actua|debat|weer)/i.test(hay)) {
    return { color: '#60A5FA', label: 'News' };
  }
  if (/(docu|geschiedenis|history|natuur|nature|wetenschap|science)/i.test(hay)) {
    return { color: '#2DD4BF', label: 'Docu' };
  }
  if (/(kids|kind|jeugd|animat|ketnet)/i.test(hay)) {
    return { color: '#F472B6', label: 'Kids' };
  }
  if (/(muziek|music|concert|radio)/i.test(hay)) {
    return { color: '#A78BFA', label: 'Music' };
  }
  if (/(serie|drama|thriller|misdaad|crime|fictie|fiction)/i.test(hay)) {
    return { color: '#FBBF24', label: 'Series' };
  }
  return { color: '#94A3B8', label: categories[0] ?? null };
}

const HOUR_WIDTH_PX = 280; // crisp spacious timeline (~4.67px/min)
const DAY_HOURS = Array.from({ length: 24 }, (_, i) => i);
const TOTAL_TIMELINE_WIDTH = HOUR_WIDTH_PX * 24;

function getBrusselsDayBounds(dateKey: string): { startMs: number; endMs: number } {
  const [y, m, d] = dateKey.split('-').map(Number);
  const approxUtc = Date.UTC(y, m - 1, d, 0, 0, 0);
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Europe/Brussels',
      timeZoneName: 'shortOffset',
    });
    const parts = formatter.formatToParts(new Date(approxUtc + 12 * 3600 * 1000));
    const offsetStr = parts.find((p) => p.type === 'timeZoneName')?.value || 'GMT+1';
    const match = offsetStr.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
    if (match) {
      const sign = match[1] === '+' ? 1 : -1;
      const hrs = Number(match[2] || 0);
      const mins = Number(match[3] || 0);
      const offsetMs = sign * (hrs * 60 + mins) * 60 * 1000;
      const startMs = approxUtc - offsetMs;
      return { startMs, endMs: startMs + 24 * 60 * 60 * 1000 };
    }
  } catch {
    // Fallback CET (+1)
  }
  const startMs = approxUtc - 3600 * 1000;
  return { startMs, endMs: startMs + 24 * 60 * 60 * 1000 };
}

function getTodayBrusselsKey(nowMs: number): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Brussels',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(nowMs));
  } catch {
    return new Date(nowMs).toISOString().slice(0, 10);
  }
}

function formatDayChip(dateKey: string, todayKey: string): { top: string; bottom: string } {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dateObj = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const [ty, tm, td] = todayKey.split('-').map(Number);
  const todayObj = new Date(Date.UTC(ty, tm - 1, td, 12, 0, 0));
  const diffDays = Math.round((dateObj.getTime() - todayObj.getTime()) / (24 * 3600 * 1000));
  const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }).format(dateObj);
  const dateShort = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(dateObj);
  if (diffDays === -1) return { top: 'Yesterday', bottom: dateShort };
  if (diffDays === 0) return { top: 'Today', bottom: dateShort };
  if (diffDays === 1) return { top: 'Tomorrow', bottom: dateShort };
  return { top: weekday, bottom: dateShort };
}

function formatTime(ms: number): string {
  try {
    return new Intl.DateTimeFormat('nl-BE', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Europe/Brussels',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(11, 16);
  }
}

function formatDurationMinutes(startMs: number, stopMs: number): string {
  const mins = Math.max(1, Math.round((stopMs - startMs) / 60000));
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const r = mins % 60;
    return r > 0 ? `${h}h ${r}m` : `${h}h`;
  }
  return `${mins}m`;
}

function formatRemainingMinutes(nowMs: number, stopMs: number): string {
  const mins = Math.max(1, Math.ceil((stopMs - nowMs) / 60000));
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const r = mins % 60;
    return r > 0 ? `${h}h ${r}m left` : `${h}h left`;
  }
  return `${mins}m left`;
}

function liveProgress(nowMs: number, startMs: number, stopMs: number): number {
  if (stopMs <= startMs) return 0;
  return Math.min(1, Math.max(0.02, (nowMs - startMs) / (stopMs - startMs)));
}

export function TvGids({
  onOpenChannel,
  reminders,
  onToggleReminder,
  hasDesktopBridge,
  activeProfileName,
  tasteGenres = [],
}: TvGidsProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const todayKey = useMemo(() => getTodayBrusselsKey(nowMs), [nowMs]);
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [availableDates, setAvailableDates] = useState<string[]>([]);
  const [channels, setChannels] = useState<TvGuideChannel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [networkFilter, setNetworkFilter] = useState<'All' | TvGuideChannel['network']>('All');
  const [onlyTasteMatches, setOnlyTasteMatches] = useState(false);
  const [favChannelIds, setFavChannelIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem(FAV_CHANNELS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? (parsed as string[]) : [];
    } catch {
      return [];
    }
  });
  const [selectedProgram, setSelectedProgram] = useState<{
    channel: TvGuideChannel;
    program: TvGuideProgram;
  } | null>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const onAirRef = useRef<HTMLDivElement>(null);
  const didAutoScrollRef = useRef<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchTvGuide(selectedDate)
      .then((res) => {
        if (!active) return;
        if (!res || res.channels.length === 0) {
          setError('Unable to load the Belgian TV schedule right now.');
          return;
        }
        setAvailableDates(res.availableDates);
        setSelectedDate(res.selectedDate);
        setChannels(res.channels);
      })
      .catch(() => {
        if (active) setError('Unable to load the Belgian TV schedule right now.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedDate]);

  const dayBounds = useMemo(() => getBrusselsDayBounds(selectedDate), [selectedDate]);
  const isToday = selectedDate === todayKey;

  const nowOffsetPx = useMemo(() => {
    if (nowMs < dayBounds.startMs || nowMs > dayBounds.endMs) return null;
    return ((nowMs - dayBounds.startMs) / 3600000) * HOUR_WIDTH_PX;
  }, [nowMs, dayBounds]);

  useEffect(() => {
    if (loading || !timelineRef.current || didAutoScrollRef.current === selectedDate) return;
    const el = timelineRef.current;
    const targetPx = isToday && nowOffsetPx !== null ? Math.max(0, nowOffsetPx - 260) : 19 * HOUR_WIDTH_PX;
    el.scrollLeft = targetPx;
    didAutoScrollRef.current = selectedDate;
  }, [loading, selectedDate, isToday, nowOffsetPx]);

  useEffect(() => {
    if (!selectedProgram) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedProgram(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedProgram]);

  const jumpHours = (deltaHours: number) => {
    timelineRef.current?.scrollBy({ left: deltaHours * HOUR_WIDTH_PX, behavior: 'smooth' });
  };

  const jumpToNow = () => {
    if (!isToday) {
      didAutoScrollRef.current = null;
      setSelectedDate(todayKey);
      return;
    }
    if (timelineRef.current && nowOffsetPx !== null) {
      timelineRef.current.scrollTo({ left: Math.max(0, nowOffsetPx - 260), behavior: 'smooth' });
    }
  };

  const jumpToHour = (hour: number) => {
    timelineRef.current?.scrollTo({ left: Math.max(0, hour * HOUR_WIDTH_PX - 120), behavior: 'smooth' });
  };

  useEffect(() => {
    try {
      window.localStorage.setItem(FAV_CHANNELS_KEY, JSON.stringify(favChannelIds));
    } catch {
      // Ignore storage error
    }
  }, [favChannelIds]);

  const toggleFavoriteChannel = (channelId: string) => {
    setFavChannelIds((prev) =>
      prev.includes(channelId) ? prev.filter((id) => id !== channelId) : [channelId, ...prev],
    );
  };

  const tasteKeywords = useMemo(() => {
    const out = new Set<string>();
    for (const genre of tasteGenres.slice(0, 4)) {
      out.add(genre.toLowerCase());
      for (const kw of GENRE_KEYWORDS[genre] ?? []) {
        out.add(kw);
      }
    }
    return [...out];
  }, [tasteGenres]);

  const isProgramTasteMatch = (prog: TvGuideProgram): boolean => {
    if (tasteKeywords.length === 0) return false;
    const haystack = `${prog.title} ${prog.categories.join(' ')} ${prog.description}`.toLowerCase();
    return tasteKeywords.some((kw) => haystack.includes(kw));
  };

  const filteredChannels = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = channels.filter((ch) => {
      if (networkFilter !== 'All' && ch.network !== networkFilter) return false;
      if (onlyTasteMatches && !ch.programs.some(isProgramTasteMatch)) return false;
      if (!q) return true;
      if (ch.name.toLowerCase().includes(q)) return true;
      return ch.programs.some(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.categories.some((c) => c.toLowerCase().includes(q)),
      );
    });
    const favSet = new Set(favChannelIds);
    return [...list].sort((a, b) => {
      const aFav = favSet.has(a.id) ? 0 : 1;
      const bFav = favSet.has(b.id) ? 0 : 1;
      return aFav - bFav;
    });
  }, [channels, networkFilter, query, favChannelIds, onlyTasteMatches, tasteKeywords]);

  // "On Air Now" highlight cards across filtered channels
  const onAirNow = useMemo(() => {
    if (!isToday) return [];
    const items: Array<{ channel: TvGuideChannel; program: TvGuideProgram; next: TvGuideProgram | null }> = [];
    for (const ch of filteredChannels) {
      const liveIdx = ch.programs.findIndex((p) => nowMs >= p.startMs && nowMs < p.stopMs);
      if (liveIdx >= 0) {
        items.push({
          channel: ch,
          program: ch.programs[liveIdx],
          next: ch.programs[liveIdx + 1] ?? null,
        });
      }
    }
    return items.slice(0, 12);
  }, [filteredChannels, isToday, nowMs]);

  const isReminderSet = (programId: string) => reminders.some((r) => r.id === programId);

  const nowTimeLabel = formatTime(nowMs);
  const primeStartPx = 20 * HOUR_WIDTH_PX;
  const primeWidthPx = 3 * HOUR_WIDTH_PX;

  return (
    <div className="space-y-6">
      {/* Live "On Air Now" Broadcast Strip */}
      {isToday && !loading && !error && onAirNow.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="kino-live-dot shrink-0" aria-hidden="true" />
              <h3 className="font-display text-sm md:text-base font-semibold tracking-tight text-[#F5F6F8]">
                On Air Right Now
              </h3>
              <span className="text-xs text-[#6F7788] font-mono tabular-nums">
                {nowTimeLabel} CET · {onAirNow.length} broadcasts
              </span>
            </div>
            <div className="hidden sm:flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onAirRef.current?.scrollBy({ left: -560, behavior: 'smooth' })}
                aria-label="Scroll live broadcasts left"
                className="kino-btn-glass w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onAirRef.current?.scrollBy({ left: 560, behavior: 'smooth' })}
                aria-label="Scroll live broadcasts right"
                className="kino-btn-glass w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div
            ref={onAirRef}
            className="flex gap-3.5 overflow-x-auto no-scrollbar pb-1 snap-x snap-mandatory"
          >
            {onAirNow.map(({ channel, program, next }) => {
              const logo = resolveTvLogo(channel.name, channel.id);
              const accent = NETWORK_ACCENT[channel.network];
              const cat = categoryAccent(program.categories, program.title);
              const pct = liveProgress(nowMs, program.startMs, program.stopMs);
              return (
                <article
                  key={`${channel.id}-${program.id}`}
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    onOpenChannel({
                      name: channel.name,
                      url: channel.liveUrl,
                      autoSelect: channel.autoSelect,
                    })
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenChannel({
                        name: channel.name,
                        url: channel.liveUrl,
                        autoSelect: channel.autoSelect,
                      });
                    }
                  }}
                  style={{
                    background: `radial-gradient(ellipse 90% 80% at 8% 0%, ${accent.glow} 0%, rgba(14,17,25,0.96) 58%, rgba(9,11,16,0.98) 100%)`,
                  }}
                  className="kino-tile group snap-start shrink-0 w-[272px] sm:w-[292px] rounded-2xl p-4 flex flex-col justify-between gap-3 cursor-pointer hover:-translate-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ChannelLogo
                        logoUrl={logo?.logoUrl}
                        logoPlate={logo?.logoPlate}
                        name={channel.name}
                        monogram={channel.monogram}
                        size="xs"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#F5F6F8] truncate">{channel.name}</p>
                        <p className="text-[10px] font-mono text-[#7C8596] truncate">
                          {channel.network}
                          {cat.label ? ` · ${cat.label}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-red-400 tabular-nums">
                        {formatRemainingMinutes(nowMs, program.stopMs)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedProgram({ channel, program });
                        }}
                        aria-label={`Details for ${program.title}`}
                        title="Program details"
                        className="w-6 h-6 rounded-full bg-white/[0.06] hover:bg-white/[0.16] text-[#A4ACBC] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Info className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <h4 className="font-display text-base font-bold tracking-tight text-white leading-snug line-clamp-1">
                      {program.title}
                    </h4>
                    <p className="text-[11px] font-mono text-[#8A93A2] tabular-nums">
                      {formatTime(program.startMs)} – {formatTime(program.stopMs)}
                      {next ? ` · Next: ${next.title}` : ''}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="h-1 w-full rounded-full bg-white/[0.1] overflow-hidden">
                      <div
                        className="h-full w-full origin-left rounded-full"
                        style={{
                          transform: `scaleX(${pct})`,
                          background: `linear-gradient(90deg, ${accent.dot}, #F5F6F8)`,
                        }}
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* Sculpted Command Deck Controls */}
      <div className="kino-panel rounded-2xl p-4 md:p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          {/* Date switcher strip */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            <span className="w-8 h-8 rounded-xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-[#A4ACBC] shrink-0">
              <Calendar className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="flex items-center gap-1 p-1 rounded-2xl kino-segmented">
              {(availableDates.length > 0 ? availableDates : [selectedDate]).map((d) => {
                const active = d === selectedDate;
                const chip = formatDayChip(d, todayKey);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      didAutoScrollRef.current = null;
                      setSelectedDate(d);
                    }}
                    className={`px-3.5 py-1.5 rounded-xl text-left transition-all whitespace-nowrap shrink-0 cursor-pointer flex flex-col items-center leading-tight ${
                      active
                        ? 'kino-segment-active'
                        : 'text-[#A4ACBC] hover:text-[#F5F6F8] hover:bg-white/[0.06]'
                    }`}
                  >
                    <span className={`text-[11px] font-semibold ${active ? 'text-[#06070A]' : 'text-[#F5F6F8]'}`}>
                      {chip.top}
                    </span>
                    <span className={`text-[10px] font-mono tabular-nums ${active ? 'text-[#06070A]/65' : 'text-[#7C8596]'}`}>
                      {chip.bottom}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Precision Time Jump Cluster */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => jumpHours(-3)}
              className="kino-btn-glass inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer"
              aria-label="Go back 3 hours"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="font-mono">−3h</span>
            </button>
            <button
              type="button"
              onClick={jumpToNow}
              className="kino-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-red-500" aria-hidden="true" />
              <span>Now · {nowTimeLabel}</span>
            </button>
            <button
              type="button"
              onClick={() => jumpToHour(20)}
              className="kino-btn-glass inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
              <span>Prime 20:00</span>
            </button>
            <button
              type="button"
              onClick={() => jumpHours(3)}
              className="kino-btn-glass inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer"
              aria-label="Go forward 3 hours"
            >
              <span className="font-mono">+3h</span>
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="h-px bg-white/[0.06]" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Network switcher with subtle brand accent dots */}
          <div className="flex items-center gap-1 p-1 rounded-xl kino-segmented overflow-x-auto no-scrollbar max-w-full">
            {(['All', 'VRT MAX', 'VTM GO', 'Play', 'NPO'] as const).map((net) => {
              const active = networkFilter === net;
              const accent = net !== 'All' ? NETWORK_ACCENT[net] : null;
              return (
                <button
                  key={net}
                  type="button"
                  onClick={() => setNetworkFilter(net)}
                  className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    active ? 'kino-segment-active font-semibold' : 'text-[#A4ACBC] hover:text-[#F5F6F8] hover:bg-white/[0.06]'
                  }`}
                >
                  {accent && (
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: active ? '#06070A' : accent.dot }}
                    />
                  )}
                  <span>{net}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {tasteGenres.length > 0 && (
              <button
                type="button"
                onClick={() => setOnlyTasteMatches((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 border transition-all cursor-pointer ${
                  onlyTasteMatches
                    ? 'bg-gradient-to-b from-amber-400/25 to-amber-500/15 text-amber-200 border-amber-300/45 shadow-[0_0_20px_-6px_rgba(251,191,36,0.45)]'
                    : 'kino-btn-glass border-white/[0.1]'
                }`}
              >
                <span>{activeProfileName ? `Picks for ${activeProfileName}` : 'Taste Picks'}</span>
              </button>
            )}

            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-[#7C8596] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search shows, films, channels..."
                aria-label="Search TV Gids"
                className="kino-input w-full pl-9 pr-8 py-2 rounded-xl text-xs text-[#F5F6F8] placeholder:text-[#6F7788]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8A93A2] hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Category micro-legend for effortless scanning */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#7C8596]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {[
              { color: '#60A5FA', label: 'News' },
              { color: '#FBBF24', label: 'Series & Drama' },
              { color: '#F59E0B', label: 'Film' },
              { color: '#34D399', label: 'Sport' },
              { color: '#2DD4BF', label: 'Docu' },
              { color: '#F472B6', label: 'Kids' },
            ].map((item) => (
              <span key={item.label} className="inline-flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />
                <span>{item.label}</span>
              </span>
            ))}
          </div>
          <span className="font-mono tabular-nums text-[#6F7788]">
            {filteredChannels.length} {filteredChannels.length === 1 ? 'channel' : 'channels'}
            {reminders.length > 0 ? ` · ${reminders.length} reminder${reminders.length === 1 ? '' : 's'}` : ''}
          </span>
        </div>
      </div>

      {/* Flagship EPG Timeline Grid */}
      {loading ? (
        <div className="kino-panel h-[500px] rounded-2xl flex flex-col items-center justify-center gap-3">
          <Tv className="w-6 h-6 text-[#6F7788] animate-pulse" aria-hidden="true" />
          <p className="text-sm text-[#A4ACBC]">Loading Belgian broadcast schedule…</p>
        </div>
      ) : error ? (
        <div className="kino-panel p-12 rounded-2xl text-center space-y-2">
          <p className="text-base font-semibold text-[#F5F6F8]">{error}</p>
          <p className="text-xs text-[#8A93A2]">Check your connection and try refreshing the schedule.</p>
        </div>
      ) : filteredChannels.length === 0 ? (
        <div className="kino-panel p-12 rounded-2xl text-center space-y-3">
          <p className="text-base font-semibold text-[#F5F6F8]">No broadcasts match your filter</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setNetworkFilter('All');
              setOnlyTasteMatches(false);
            }}
            className="kino-btn-glass px-4 py-2 rounded-full text-xs font-medium cursor-pointer"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="kino-panel rounded-2xl overflow-hidden">
          <div className="flex">
            {/* Sticky Left Channel Rail */}
            <div className="w-36 sm:w-56 shrink-0 bg-gradient-to-b from-[#11141E] to-[#0B0D14] border-r border-white/[0.09] z-10 shadow-[10px_0_24px_-16px_rgba(0,0,0,0.9)]">
              <div className="h-12 px-3.5 flex items-center justify-between border-b border-white/[0.09] bg-[#0D1018]">
                <span className="text-[10px] font-mono tracking-wider uppercase text-[#7C8596]">
                  Channel
                </span>
                <span className="text-[11px] font-mono tabular-nums text-[#C5CBD6]">
                  {nowTimeLabel}
                </span>
              </div>

              {filteredChannels.map((ch) => {
                const pinned = favChannelIds.includes(ch.id);
                const resolvedLogo = resolveTvLogo(ch.name, ch.id);
                const accent = NETWORK_ACCENT[ch.network];
                const currentProg = isToday
                  ? ch.programs.find((p) => nowMs >= p.startMs && nowMs < p.stopMs)
                  : null;
                return (
                  <div
                    key={ch.id}
                    className="relative w-full h-[96px] px-3 border-b border-white/[0.06] flex items-center gap-2 hover:bg-white/[0.045] transition-colors group"
                  >
                    <span
                      aria-hidden="true"
                      className="w-1 h-8 rounded-full shrink-0 opacity-75"
                      style={{ backgroundColor: accent.dot }}
                    />
                    <button
                      type="button"
                      onClick={() => onOpenChannel({ name: ch.name, url: ch.liveUrl, autoSelect: ch.autoSelect })}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <ChannelLogo
                        logoUrl={resolvedLogo?.logoUrl}
                        logoPlate={resolvedLogo?.logoPlate}
                        name={ch.name}
                        monogram={ch.monogram}
                        size="xs"
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-xs sm:text-[13px] font-semibold text-[#F5F6F8] truncate group-hover:text-white">
                          {ch.name}
                        </p>
                        <p className="text-[10px] text-[#7C8596] truncate">
                          {currentProg ? currentProg.title : ch.network}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleFavoriteChannel(ch.id)}
                      aria-label={pinned ? `Unpin ${ch.name}` : `Pin ${ch.name} to top`}
                      title={pinned ? 'Pinned favorite' : 'Pin channel to top'}
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition-all cursor-pointer shrink-0 ${
                        pinned
                          ? 'bg-amber-400/15 text-amber-300'
                          : 'text-[#5E6676] opacity-60 group-hover:opacity-100 hover:bg-white/[0.08] hover:text-amber-200'
                      }`}
                    >
                      <Pin className={`w-3.5 h-3.5 ${pinned ? 'fill-current' : ''}`} aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Scrollable Multi-Tick Timeline */}
            <div ref={timelineRef} className="flex-1 overflow-x-auto kino-scrollbar relative bg-[#07090E]">
              <div style={{ width: `${TOTAL_TIMELINE_WIDTH}px` }} className="relative">
                {/* Soft Prime-Time Highlight Band (20:00 – 23:00) */}
                <div
                  aria-hidden="true"
                  style={{ left: `${primeStartPx}px`, width: `${primeWidthPx}px` }}
                  className="absolute top-0 bottom-0 bg-gradient-to-b from-amber-400/[0.05] via-amber-400/[0.025] to-transparent border-x border-amber-300/[0.07] pointer-events-none z-0"
                />

                {/* Hour & 15-Minute Ruler Header */}
                <div className="h-12 flex border-b border-white/[0.09] bg-gradient-to-b from-[#121622] to-[#0D1018] relative z-10">
                  {DAY_HOURS.map((hour) => {
                    const isPrime = hour >= 20 && hour < 23;
                    return (
                      <div
                        key={hour}
                        style={{ width: `${HOUR_WIDTH_PX}px` }}
                        className={`shrink-0 px-3 flex flex-col justify-end pb-1.5 border-r border-white/[0.08] relative ${
                          isPrime ? 'bg-amber-400/[0.04]' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                          <span className={`font-semibold ${isPrime ? 'text-amber-200' : 'text-[#D6DCE6]'}`}>
                            {String(hour).padStart(2, '0')}:00
                          </span>
                          {hour === 20 && (
                            <span className="text-[9px] font-mono uppercase tracking-wider text-amber-300/80">
                              Prime Time
                            </span>
                          )}
                          <span className="text-[10px] text-[#616979]">{String(hour).padStart(2, '0')}:30</span>
                        </div>
                        {/* 15-minute ruler tick marks */}
                        <div className="absolute bottom-0 inset-x-0 flex items-end justify-between pointer-events-none px-0" aria-hidden="true">
                          <span className="w-px h-2 bg-white/30" />
                          <span className="w-px h-1 bg-white/12" />
                          <span className="w-px h-1.5 bg-white/20" />
                          <span className="w-px h-1 bg-white/12" />
                          <span className="w-px h-0" />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Live Glowing Playhead */}
                {nowOffsetPx !== null && (
                  <div
                    aria-hidden="true"
                    style={{ left: `${nowOffsetPx}px` }}
                    className="absolute top-0 bottom-0 w-[2px] bg-gradient-to-b from-red-500 via-red-500/80 to-red-500/35 shadow-[0_0_14px_rgba(239,68,68,0.85)] z-20 pointer-events-none"
                  >
                    <span className="inline-flex items-center gap-1 -translate-x-1/2 mt-1.5 px-2 py-0.5 rounded-full bg-gradient-to-b from-red-500 to-red-600 border border-red-300/50 shadow-[0_4px_14px_rgba(239,68,68,0.55)] text-[10px] font-mono font-semibold text-white whitespace-nowrap">
                      {nowTimeLabel}
                    </span>
                  </div>
                )}

                {/* Channel Rows */}
                {filteredChannels.map((ch) => {
                  const netAccent = NETWORK_ACCENT[ch.network];
                  return (
                    <div
                      key={ch.id}
                      className="h-[96px] relative border-b border-white/[0.06]"
                    >
                      {/* Half-hour vertical guides */}
                      <div className="absolute inset-0 flex pointer-events-none" aria-hidden="true">
                        {DAY_HOURS.map((hour) => (
                          <div
                            key={hour}
                            style={{ width: `${HOUR_WIDTH_PX}px` }}
                            className="shrink-0 flex border-r border-white/[0.055]"
                          >
                            <div className="w-1/2 border-r border-white/[0.025]" />
                          </div>
                        ))}
                      </div>

                      {ch.programs.map((prog) => {
                        const clampedStart = Math.max(prog.startMs, dayBounds.startMs);
                        const clampedEnd = Math.min(prog.stopMs, dayBounds.endMs);
                        if (clampedEnd <= clampedStart) return null;

                        const leftPx = ((clampedStart - dayBounds.startMs) / 3600000) * HOUR_WIDTH_PX;
                        const widthPx = Math.max(46, ((clampedEnd - clampedStart) / 3600000) * HOUR_WIDTH_PX - 4);
                        const isLive = nowMs >= prog.startMs && nowMs < prog.stopMs;
                        const isPast = nowMs >= prog.stopMs;
                        const reminded = isReminderSet(prog.id);
                        const matchesSearch =
                          query.trim().length > 0 &&
                          (prog.title.toLowerCase().includes(query.trim().toLowerCase()) ||
                            prog.description.toLowerCase().includes(query.trim().toLowerCase()));
                        const matchesTaste = !isPast && isProgramTasteMatch(prog);
                        const cat = categoryAccent(prog.categories, prog.title);
                        const progPct = isLive ? liveProgress(nowMs, prog.startMs, prog.stopMs) : 0;

                        const watchChannelNow = () =>
                          onOpenChannel({
                            name: ch.name,
                            url: ch.liveUrl,
                            autoSelect: ch.autoSelect,
                          });

                        return (
                          <div
                            key={prog.id}
                            role="button"
                            tabIndex={0}
                            onClick={watchChannelNow}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                watchChannelNow();
                              }
                            }}
                            title={`Watch ${ch.name} — ${prog.title}`}
                            style={{
                              left: `${leftPx}px`,
                              width: `${widthPx}px`,
                              ...(isLive
                                ? {
                                    background: `linear-gradient(180deg, rgba(38,44,62,0.96) 0%, rgba(20,24,36,0.98) 100%)`,
                                    boxShadow: `inset 0 1px 0 rgba(255,255,255,0.22), 0 8px 20px -10px ${netAccent.glow}`,
                                  }
                                : matchesSearch
                                  ? {
                                      background: `linear-gradient(180deg, rgba(42,52,78,0.95) 0%, rgba(24,30,46,0.96) 100%)`,
                                    }
                                  : matchesTaste
                                    ? {
                                        background: `linear-gradient(180deg, rgba(44,39,26,0.94) 0%, rgba(24,22,16,0.96) 100%)`,
                                      }
                                    : undefined),
                            }}
                            className={`absolute top-1.5 bottom-1.5 rounded-xl px-3.5 py-2.5 text-left overflow-hidden transition-all duration-150 cursor-pointer flex flex-col justify-between group/prog ${
                              isLive
                                ? 'border border-indigo-400/50 z-10 hover:border-indigo-300/80'
                                : matchesSearch
                                  ? 'border border-indigo-300/55 hover:border-indigo-200/80'
                                  : matchesTaste
                                    ? 'border border-amber-300/40 hover:border-amber-200/70'
                                    : isPast
                                      ? 'bg-[#0E1118]/75 border border-white/[0.045] opacity-55 hover:opacity-95 hover:bg-[#161A25]'
                                      : 'bg-gradient-to-b from-[#171B26] to-[#11141E] border border-white/[0.085] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:border-indigo-300/40 hover:from-[#1E2433] hover:to-[#151926]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2 min-w-0">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  aria-hidden="true"
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: isLive ? '#EF4444' : cat.color }}
                                />
                                <span className={`font-display text-sm sm:text-[15px] font-bold tracking-tight leading-tight truncate ${isLive ? 'text-white' : 'text-[#F5F7FB]'}`}>
                                  {prog.title}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0 pt-0.5">
                                {reminded && (
                                  <Bell className="w-3.5 h-3.5 text-indigo-300" aria-label="Reminder set" />
                                )}
                                {widthPx > 92 && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedProgram({ channel: ch, program: prog });
                                    }}
                                    aria-label={`Details and reminder for ${prog.title}`}
                                    title="Details & reminders"
                                    className="w-6 h-6 rounded-full bg-white/[0.06] hover:bg-white/[0.18] text-[#A4ACBC] hover:text-white flex items-center justify-center opacity-0 group-hover/prog:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
                                  >
                                    <Info className="w-3 h-3" aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-[#8A93A2] truncate">
                              <div className="flex items-center gap-1.5 truncate">
                                {isLive && (
                                  <span className="inline-flex items-center gap-1 text-red-400 font-semibold">
                                    <Play className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                                    <span>LIVE</span>
                                  </span>
                                )}
                                <span>{formatTime(prog.startMs)}–{formatTime(prog.stopMs)}</span>
                                {prog.episodeNum && widthPx > 165 && (
                                  <span className="text-[#A4ACBC] truncate">· {prog.episodeNum}</span>
                                )}
                              </div>
                              {widthPx > 110 && (
                                <span className="text-[#6F7788] shrink-0">
                                  {formatDurationMinutes(prog.startMs, prog.stopMs)}
                                </span>
                              )}
                            </div>

                            {/* Real-time bottom progress rail for currently airing shows */}
                            {isLive && (
                              <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/[0.12]">
                                <div
                                  className="h-full w-full origin-left"
                                  style={{
                                    transform: `scaleX(${progPct})`,
                                    background: `linear-gradient(90deg, ${netAccent.dot}, #EF4444)`,
                                  }}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cinematic Program Detail Dialog */}
      {selectedProgram && (() => {
        const { channel, program } = selectedProgram;
        const isLive = nowMs >= program.startMs && nowMs < program.stopMs;
        const isPast = nowMs >= program.stopMs;
        const reminded = isReminderSet(program.id);
        const accent = NETWORK_ACCENT[channel.network];
        const cat = categoryAccent(program.categories, program.title);
        const chLogo = resolveTvLogo(channel.name, channel.id);

        return (
          <div
            className="kino-backdrop-in fixed inset-0 z-50 bg-black/80 backdrop-blur-lg flex items-center justify-center p-4"
            onClick={() => setSelectedProgram(null)}
            role="dialog"
            aria-modal="true"
            aria-label={program.title}
          >
            <div
              className="kino-modal-in kino-panel w-full max-w-xl rounded-3xl overflow-hidden shadow-[0_32px_90px_-12px_rgba(0,0,0,0.95)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className="relative h-48 w-full overflow-hidden flex items-center justify-center"
                style={{
                  background: `radial-gradient(ellipse 95% 95% at 50% 35%, ${accent.glow} 0%, ${channel.tone[0]} 45%, #090B10 100%)`,
                }}
              >
                {program.iconUrl ? (
                  <img
                    src={program.iconUrl}
                    alt={program.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                ) : (
                  <ChannelLogo
                    logoUrl={chLogo?.logoUrl}
                    logoPlate={chLogo?.logoPlate}
                    name={channel.name}
                    monogram={channel.monogram}
                    size="lg"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0D0F16] via-[#0D0F16]/45 to-transparent" />
                <button
                  type="button"
                  onClick={() => setSelectedProgram(null)}
                  aria-label="Close program details"
                  className="kino-btn-glass absolute top-4 right-4 w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
                {isLive && (
                  <div className="absolute inset-x-0 bottom-0 h-1 bg-white/[0.14]">
                    <div
                      className="h-full w-full origin-left"
                      style={{
                        transform: `scaleX(${liveProgress(nowMs, program.startMs, program.stopMs)})`,
                        background: `linear-gradient(90deg, ${accent.dot}, #EF4444)`,
                      }}
                    />
                  </div>
                )}
              </div>

              <div className="p-6 space-y-5 -mt-4 relative">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#A4ACBC] font-mono tabular-nums">
                    <ChannelLogo
                      logoUrl={chLogo?.logoUrl}
                      logoPlate={chLogo?.logoPlate}
                      name={channel.name}
                      monogram={channel.monogram}
                      size="xs"
                      className="!w-7 !h-5 !rounded !p-0.5"
                    />
                    <span className="text-[#F5F6F8] font-sans font-semibold">{channel.name}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatTime(program.startMs)} – {formatTime(program.stopMs)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDurationMinutes(program.startMs, program.stopMs)}</span>
                    {isLive && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1.5 text-red-400 font-semibold">
                          <span className="kino-live-dot" aria-hidden="true" />
                          <span>LIVE · {formatRemainingMinutes(nowMs, program.stopMs)}</span>
                        </span>
                      </>
                    )}
                    {isPast && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Aired</span>
                      </>
                    )}
                  </div>
                  <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F6F8] text-balance leading-tight">
                    {program.title}
                  </h3>
                  {(program.episodeNum || program.categories.length > 0 || program.year) && (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#8A93A2]">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: cat.color }}
                        aria-hidden="true"
                      />
                      <span>
                        {[program.episodeNum, program.year, ...program.categories].filter(Boolean).join(' · ')}
                      </span>
                    </div>
                  )}
                </div>

                <p className="text-sm text-[#C8CFDC] leading-relaxed">
                  {program.description || 'Broadcast details are unavailable for this slot.'}
                </p>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenChannel({
                        name: channel.name,
                        url: channel.liveUrl,
                        autoSelect: channel.autoSelect,
                      });
                      setSelectedProgram(null);
                    }}
                    className="kino-btn-accent inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold cursor-pointer"
                  >
                    {isPast ? (
                      <RotateCcw className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                    )}
                    <span>
                      {isLive ? `Watch ${channel.name} Live` : isPast ? `Open ${channel.name} Catch-Up` : `Open ${channel.name}`}
                    </span>
                  </button>

                  {!isPast && !isLive && (() => {
                    const existingReminder = reminders.find((r) => r.id === program.id);
                    const autoSwitchOn = Boolean(existingReminder?.autoSwitch);
                    return (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            onToggleReminder({
                              id: program.id,
                              channelId: channel.id,
                              channelName: channel.name,
                              liveUrl: channel.liveUrl,
                              autoSelect: channel.autoSelect,
                              programTitle: program.title,
                              startIso: program.startIso,
                              startMs: program.startMs,
                              autoSwitch: existingReminder ? existingReminder.autoSwitch : false,
                            })
                          }
                          className="kino-btn-glass inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-medium cursor-pointer"
                        >
                          {reminded ? (
                            <BellOff className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <Bell className="w-4 h-4" aria-hidden="true" />
                          )}
                          <span>{reminded ? 'Remove Reminder' : 'Remind Me'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (reminded) {
                              onToggleReminder(existingReminder!);
                            }
                            onToggleReminder({
                              id: program.id,
                              channelId: channel.id,
                              channelName: channel.name,
                              liveUrl: channel.liveUrl,
                              autoSelect: channel.autoSelect,
                              programTitle: program.title,
                              startIso: program.startIso,
                              startMs: program.startMs,
                              autoSwitch: !autoSwitchOn,
                            });
                          }}
                          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-medium transition-all cursor-pointer ${
                            autoSwitchOn
                              ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/45 shadow-[0_0_20px_-6px_rgba(52,211,153,0.45)]'
                              : 'kino-btn-glass'
                          }`}
                        >
                          <Clock className="w-4 h-4" aria-hidden="true" />
                          <span>{autoSwitchOn ? 'Auto-Switch On' : 'Auto-Switch at Start'}</span>
                        </button>
                      </>
                    );
                  })()}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
