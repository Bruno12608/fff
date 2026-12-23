import { Check, CheckCircle2, FileText, Heart, Loader2, Sparkles, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MediaImage } from '@/src/components/MediaImage';
import { itemKey } from '@/src/data/catalog';
import { PROFILES, getProfileById } from '@/src/data/profiles';
import { buildProgressKey } from '@/src/hooks/useLibrary';
import { paletteForTitle } from '@/src/lib/api';
import {
  parseNetflixHistoryInput,
  resolveNetflixEntriesInBatches,
  type ParsedNetflixExport,
  type ResolvedNetflixMatch,
} from '@/src/lib/netflixImport';
import type { MediaItem, ProfileId, WatchProgressEntry } from '@/src/types/media';

interface NetflixImportModalProps {
  open: boolean;
  initialProfileId: ProfileId;
  getProfileStats: (profileId: ProfileId) => {
    historyCount: number;
    likedCount: number;
    watchlistCount: number;
  };
  onImport: (
    profileId: ProfileId,
    entries: WatchProgressEntry[],
    autoLikedKeys: string[],
  ) => Promise<{ added: number; total: number }>;
  onClose: () => void;
}

type Stage = 'input' | 'matching' | 'review' | 'saving' | 'done';

export function NetflixImportModal({
  open,
  initialProfileId,
  getProfileStats,
  onImport,
  onClose,
}: NetflixImportModalProps) {
  const [targetProfileId, setTargetProfileId] = useState<ProfileId>(initialProfileId);
  const [stage, setStage] = useState<Stage>('input');
  const [inputMode, setInputMode] = useState<'file' | 'paste'>('file');
  const [fileName, setFileName] = useState<string | null>(null);
  const [rawText, setRawText] = useState('');
  const [maxTitles, setMaxTitles] = useState<40 | 80 | 120>(80);
  const [autoLikeBinge, setAutoLikeBinge] = useState(true);
  const [dragOver, setDragOver] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  const [matchProgress, setMatchProgress] = useState({ done: 0, total: 0, matched: 0 });
  const [matchedResults, setMatchedResults] = useState<ResolvedNetflixMatch[]>([]);
  const [unmatchedTitles, setUnmatchedTitles] = useState<string[]>([]);
  const [showUnmatched, setShowUnmatched] = useState(false);
  const [importSummary, setImportSummary] = useState<{ added: number; total: number; likedCount: number } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (open) {
      setTargetProfileId(initialProfileId);
    } else {
      abortRef.current?.abort();
    }
  }, [open, initialProfileId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        abortRef.current?.abort();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const parsed: ParsedNetflixExport | null = useMemo(() => {
    if (!rawText.trim()) return null;
    return parseNetflixHistoryInput(rawText);
  }, [rawText]);

  const targetProfile = getProfileById(targetProfileId);

  const topDetectedGenres = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of matchedResults) {
      const weight = m.episodesWatched >= 5 ? 2.5 : m.episodesWatched >= 2 ? 1.6 : 1;
      for (const g of m.item.genres) {
        counts.set(g, (counts.get(g) ?? 0) + weight);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([g]) => g)
      .slice(0, 4);
  }, [matchedResults]);

  const resetForNextProfile = (nextId?: ProfileId) => {
    abortRef.current?.abort();
    setStage('input');
    setRawText('');
    setFileName(null);
    setParseError(null);
    setMatchedResults([]);
    setUnmatchedTitles([]);
    setShowUnmatched(false);
    setImportSummary(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (nextId) {
      setTargetProfileId(nextId);
    } else {
      const emptyProfile = PROFILES.find(
        (p) => p.id !== targetProfileId && getProfileStats(p.id).historyCount === 0,
      );
      if (emptyProfile) setTargetProfileId(emptyProfile.id);
    }
  };

  const handleReadFile = async (file: File | undefined) => {
    if (!file) return;
    setParseError(null);
    if (file.size > 8 * 1024 * 1024) {
      setParseError('File is too large. Please upload a Netflix Viewing History CSV under 8 MB.');
      return;
    }
    try {
      const text = await file.text();
      setFileName(file.name);
      setRawText(text);
    } catch {
      setParseError('Could not read that file. Try selecting the CSV again.');
    }
  };

  const handleStartMatching = async () => {
    if (!parsed || parsed.uniqueTitles.length === 0) {
      setParseError('Upload a Netflix CSV file or paste at least one title first.');
      return;
    }
    setParseError(null);
    const toResolve = parsed.uniqueTitles.slice(0, maxTitles);
    setStage('matching');
    setMatchProgress({ done: 0, total: toResolve.length, matched: 0 });
    setMatchedResults([]);
    setUnmatchedTitles([]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await resolveNetflixEntriesInBatches(
        toResolve,
        (done, total, matched) => setMatchProgress({ done, total, matched }),
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setMatchedResults(res.matched);
      setUnmatchedTitles(res.unmatched);
      setStage('review');
    } catch {
      if (controller.signal.aborted) return;
      setParseError('Matching was interrupted. Please try again.');
      setStage('input');
    }
  };

  const handleSaveToProfile = async () => {
    if (matchedResults.length === 0) return;
    setStage('saving');

    const entries: WatchProgressEntry[] = matchedResults.map((m) => {
      const kind = m.item.kind;
      const key = buildProgressKey(kind, m.item.id, 1, 1);
      return {
        key,
        kind,
        id: m.item.id,
        title: m.item.title,
        year: m.item.year,
        genres: m.item.genres.slice(0, 6),
        synopsis: (m.item.synopsis || '').slice(0, 600),
        tone: paletteForTitle(kind, m.item.id),
        posterUrl: m.item.posterUrl ?? null,
        backdropUrl: m.item.backdropUrl ?? null,
        season: 1,
        episode: 1,
        episodeTitle: kind === 'movie' ? null : `${m.episodesWatched} ep watched on Netflix`,
        position: 0,
        duration: 0,
        completed: true,
        updatedAt: Math.max(1, Math.floor(m.lastWatchedMs || Date.now())),
      };
    });

    const autoLikedKeys = autoLikeBinge
      ? matchedResults
          .filter((m) => m.item.kind !== 'movie' && m.episodesWatched >= 5)
          .map((m) => itemKey(m.item.kind, m.item.id))
      : [];

    const summary = await onImport(targetProfileId, entries, autoLikedKeys);
    setImportSummary({ ...summary, likedCount: autoLikedKeys.length });
    setStage('done');
  };

  if (!open) return null;

  const progressPct =
    matchProgress.total > 0 ? Math.round((matchProgress.done / matchProgress.total) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050608]/90 backdrop-blur-xl overflow-y-auto p-4 md:p-8 flex items-start justify-center"
      onClick={() => {
        abortRef.current?.abort();
        onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Import Netflix Watch History"
    >
      <div
        className="w-full max-w-3xl rounded-3xl bg-[#0E1016] border border-white/[0.12] overflow-hidden shadow-2xl my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-6 md:p-7 border-b border-white/[0.08] flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs text-[#A1A8B6]">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Smart Taste Setup</span>
            </div>
            <h2 className="font-display text-2xl font-bold text-[#F5F6F8]">
              Import Netflix History
            </h2>
            <p className="text-sm text-[#8A93A2]">
              Seed each person&apos;s profile so recommendations, Match Tonight, and episode calendars learn their taste immediately.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              abortRef.current?.abort();
              onClose();
            }}
            aria-label="Close import modal"
            className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-[#F5F6F8] shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 md:p-7 space-y-6">
          {/* Profile Selector */}
          <div className="space-y-2.5">
            <p className="text-xs font-medium text-[#A1A8B6]">
              1. Choose household profile
            </p>
            <div className="flex flex-wrap gap-2">
              {PROFILES.map((profile) => {
                const active = profile.id === targetProfileId;
                const stats = getProfileStats(profile.id);
                const disabled = stage === 'matching' || stage === 'saving';
                return (
                  <button
                    key={profile.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setTargetProfileId(profile.id)}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-full text-xs font-medium transition-all border cursor-pointer disabled:opacity-50 ${
                      active
                        ? 'bg-[#F5F6F8] text-[#07080B] border-white'
                        : 'bg-white/[0.05] text-[#C5CBD6] border-white/[0.08] hover:bg-white/[0.12]'
                    }`}
                  >
                    <span
                      className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${profile.tone[0]}, ${profile.tone[1]})`,
                      }}
                    >
                      {profile.initials}
                    </span>
                    <span>{profile.name}</span>
                    <span
                      className={`text-[10px] font-mono ${
                        active ? 'text-[#07080B]/70' : 'text-[#8A93A2]'
                      }`}
                    >
                      {stats.historyCount}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Stage: Input */}
          {stage === 'input' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-medium text-[#A1A8B6]">
                  2. Add {targetProfile.name}&apos;s viewing history
                </p>
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => setInputMode('file')}
                    className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                      inputMode === 'file' ? 'bg-white/[0.16] text-[#F5F6F8]' : 'text-[#8A93A2] hover:text-[#F5F6F8]'
                    }`}
                  >
                    CSV File
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('paste')}
                    className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                      inputMode === 'paste' ? 'bg-white/[0.16] text-[#F5F6F8]' : 'text-[#8A93A2] hover:text-[#F5F6F8]'
                    }`}
                  >
                    Paste List
                  </button>
                </div>
              </div>

              {inputMode === 'file' ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    const file = e.dataTransfer.files?.[0];
                    void handleReadFile(file);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`rounded-2xl border border-dashed p-8 text-center cursor-pointer transition-colors space-y-2.5 ${
                    dragOver
                      ? 'border-white bg-white/[0.08]'
                      : 'border-white/20 bg-white/[0.03] hover:bg-white/[0.06]'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.txt,text/csv,text/plain"
                    className="hidden"
                    onChange={(e) => void handleReadFile(e.target.files?.[0])}
                  />
                  <div className="w-11 h-11 rounded-full bg-white/[0.08] flex items-center justify-center mx-auto text-[#F5F6F8]">
                    {fileName ? <FileText className="w-5 h-5" aria-hidden="true" /> : <Upload className="w-5 h-5" aria-hidden="true" />}
                  </div>
                  <p className="text-sm font-medium text-[#F5F6F8]">
                    {fileName ? fileName : 'Drop NetflixViewingHistory.csv here or click to browse'}
                  </p>
                  <p className="text-xs text-[#8A93A2] max-w-md mx-auto leading-relaxed">
                    On Netflix.com: <span className="text-[#C5CBD6]">Account → Profiles → {targetProfile.name} → Viewing Activity → Download all</span>
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <textarea
                    value={rawText}
                    onChange={(e) => {
                      setFileName(null);
                      setRawText(e.target.value);
                    }}
                    rows={6}
                    placeholder={'One title per line (or paste CSV rows):\nDark: Season 3: The Paradise\nSeverance\nInception\nStranger Things: Season 4: Chapter Nine'}
                    className="w-full p-4 rounded-2xl bg-[#07080B] border border-white/[0.12] text-xs font-mono text-[#E5E7EB] placeholder:text-[#5B6474] focus:outline-none focus:border-white/30 resize-y"
                  />
                  <p className="text-xs text-[#8A93A2]">
                    Supports exported CSV rows or plain movie/show titles (one per line).
                  </p>
                </div>
              )}

              {parseError && (
                <p className="text-xs text-red-300">{parseError}</p>
              )}

              {/* Parsed Preview & Options */}
              {parsed && parsed.uniqueTitles.length > 0 && (
                <div className="p-4 rounded-2xl bg-[#141822] border border-white/[0.08] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#F5F6F8]">
                        {parsed.totalRows} entries → {parsed.uniqueTitles.length} unique titles detected
                      </p>
                      <p className="text-xs text-[#8A93A2]">
                        Episodes grouped automatically. Most recent &amp; binged titles prioritized first.
                      </p>
                    </div>
                    <div className="flex items-center gap-1 p-1 rounded-lg bg-white/[0.06]">
                      {([40, 80, 120] as const).map((cap) => (
                        <button
                          key={cap}
                          type="button"
                          onClick={() => setMaxTitles(cap)}
                          className={`px-2.5 py-1 rounded-md text-xs font-mono cursor-pointer transition-colors ${
                            maxTitles === cap ? 'bg-[#F5F6F8] text-[#07080B] font-semibold' : 'text-[#A1A8B6] hover:text-[#F5F6F8]'
                          }`}
                        >
                          {cap}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="flex items-center gap-2.5 text-xs text-[#C5CBD6] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoLikeBinge}
                      onChange={(e) => setAutoLikeBinge(e.target.checked)}
                      className="w-4 h-4 accent-[#F5F6F8] cursor-pointer"
                    />
                    <span>Auto-like binged series (5+ episodes watched) for stronger recommendations</span>
                  </label>

                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                    {parsed.uniqueTitles.slice(0, 18).map((u) => (
                      <span
                        key={`${u.title}-${u.lastWatchedMs}`}
                        className="text-[11px] px-2.5 py-1 rounded-full bg-white/[0.06] text-[#C5CBD6]"
                      >
                        {u.title}
                        {u.episodesWatched > 1 ? ` (${u.episodesWatched} ep)` : ''}
                      </span>
                    ))}
                    {parsed.uniqueTitles.length > 18 && (
                      <span className="text-[11px] px-2.5 py-1 text-[#8A93A2]">
                        +{parsed.uniqueTitles.length - 18} more
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-full text-xs font-medium text-[#A1A8B6] hover:text-[#F5F6F8] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!parsed || parsed.uniqueTitles.length === 0}
                  onClick={() => void handleStartMatching()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#F5F6F8] text-[#07080B] text-xs font-semibold hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    Match {parsed ? Math.min(maxTitles, parsed.uniqueTitles.length) : 0} Titles
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Stage: Matching */}
          {stage === 'matching' && (
            <div className="py-10 space-y-5 text-center">
              <Loader2 className="w-8 h-8 animate-spin text-[#F5F6F8] mx-auto" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-base font-semibold text-[#F5F6F8]">
                  Matching {targetProfile.name}&apos;s titles with IkBetaalJustNiksNET catalog...
                </p>
                <p className="text-xs text-[#8A93A2]">
                  {matchProgress.done} of {matchProgress.total} checked · {matchProgress.matched} matched with posters &amp; genres
                </p>
              </div>
              <div className="max-w-sm mx-auto h-2 rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full bg-[#F5F6F8] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  abortRef.current?.abort();
                  setStage('input');
                }}
                className="text-xs text-[#8A93A2] hover:text-[#F5F6F8] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Stage: Review */}
          {stage === 'review' && (
            <div className="space-y-5">
              <div className="p-4 rounded-2xl bg-[#141822] border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#F5F6F8]">
                    Matched {matchedResults.length} titles for {targetProfile.name}
                  </p>
                  <p className="text-xs text-[#8A93A2]">
                    {topDetectedGenres.length > 0
                      ? `Top tastes detected: ${topDetectedGenres.join(' · ')}`
                      : 'Ready to power smart recommendations & Match Tonight'}
                  </p>
                </div>
                {unmatchedTitles.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowUnmatched((v) => !v)}
                    className="text-xs text-[#A1A8B6] hover:text-[#F5F6F8] underline cursor-pointer self-start sm:self-center"
                  >
                    {unmatchedTitles.length} skipped
                  </button>
                )}
              </div>

              {showUnmatched && unmatchedTitles.length > 0 && (
                <div className="p-3 rounded-xl bg-white/[0.04] border border-white/[0.06] text-xs text-[#8A93A2] max-h-24 overflow-y-auto">
                  Skipped (no exact catalog match): {unmatchedTitles.join(', ')}
                </div>
              )}

              {matchedResults.length > 0 ? (
                <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-3 max-h-[300px] overflow-y-auto pr-1">
                  {matchedResults.map((m) => {
                    const cardItem: MediaItem = {
                      ...m.item,
                      tone: paletteForTitle(m.item.kind, m.item.id),
                    };
                    const binged = m.item.kind !== 'movie' && m.episodesWatched >= 5 && autoLikeBinge;
                    return (
                      <div key={`${m.item.kind}-${m.item.id}`} className="space-y-1">
                        <div className="relative aspect-[2/3] rounded-lg overflow-hidden bg-[#111319]">
                          <MediaImage item={cardItem} variant="poster" className="w-full h-full" />
                          {binged && (
                            <span
                              title="Auto-liked (5+ episodes)"
                              className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#07080B]/80 flex items-center justify-center text-rose-400"
                            >
                              <Heart className="w-3 h-3 fill-current" aria-hidden="true" />
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-medium text-[#F5F6F8] truncate">{m.item.title}</p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-[#8A93A2] text-center py-6">
                  No exact catalog matches found for this batch. Try uploading a standard Netflix CSV export or pasting titles.
                </p>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setStage('input')}
                  className="px-4 py-2 rounded-full text-xs font-medium text-[#A1A8B6] hover:text-[#F5F6F8] cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={matchedResults.length === 0}
                  onClick={() => void handleSaveToProfile()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#F5F6F8] text-[#07080B] text-xs font-semibold hover:bg-white disabled:opacity-40 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Import {matchedResults.length} Titles to {targetProfile.name}</span>
                </button>
              </div>
            </div>
          )}

          {/* Stage: Saving */}
          {stage === 'saving' && (
            <div className="py-10 space-y-4 text-center">
              <Loader2 className="w-8 h-8 animate-spin text-[#F5F6F8] mx-auto" aria-hidden="true" />
              <p className="text-sm font-medium text-[#F5F6F8]">
                Saving watch history &amp; syncing {targetProfile.name}&apos;s profile...
              </p>
            </div>
          )}

          {/* Stage: Done */}
          {stage === 'done' && importSummary && (
            <div className="py-8 space-y-5 text-center">
              <CheckCircle2 className="w-11 h-11 text-emerald-400 mx-auto" aria-hidden="true" />
              <div className="space-y-1.5">
                <h3 className="font-display text-xl font-bold text-[#F5F6F8]">
                  {targetProfile.name}&apos;s taste profile is ready
                </h3>
                <p className="text-sm text-[#A1A8B6]">
                  Added {importSummary.added} new titles ({importSummary.total} total in history
                  {importSummary.likedCount > 0 ? ` · ${importSummary.likedCount} binged shows liked` : ''}).
                </p>
                <p className="text-xs text-[#8A93A2]">
                  Home recommendations, Match Tonight, and the Episode Calendar updated immediately.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => resetForNextProfile()}
                  className="px-4 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-xs font-medium text-[#F5F6F8] cursor-pointer"
                >
                  Import Another Profile
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 rounded-full bg-[#F5F6F8] text-[#07080B] hover:bg-white text-xs font-semibold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
