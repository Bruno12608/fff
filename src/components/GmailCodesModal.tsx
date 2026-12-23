import type { User } from 'firebase/auth';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Inbox,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  GmailAuthError,
  connectGmail,
  disconnectGmail,
  fetchGmailMessages,
  initGmailAuth,
  type GmailCodeMessage,
} from '@/src/lib/gmail';

interface GmailCodesModalProps {
  open: boolean;
  onClose: () => void;
}

function formatRelativeTime(ms: number): string {
  if (!ms) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return new Date(ms).toLocaleDateString();
}

export function GmailCodesModal({ open, onClose }: GmailCodesModalProps) {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [mode, setMode] = useState<'codes' | 'all'>('codes');
  const [query, setQuery] = useState('');
  const [messages, setMessages] = useState<GmailCodeMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const searchTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    const unsubscribe = initGmailAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      },
    );
    return unsubscribe;
  }, []);

  const loadMessages = useCallback(
    async (activeToken: string, activeMode: 'codes' | 'all', searchText: string) => {
      setLoading(true);
      setError(null);
      try {
        const items = await fetchGmailMessages(activeToken, {
          mode: activeMode,
          query: searchText,
          maxResults: 20,
        });
        setMessages(items);
      } catch (err) {
        if (err instanceof GmailAuthError) {
          setToken(null);
          setNeedsAuth(true);
          setMessages([]);
          setAuthNotice(err.message);
        } else {
          setError(err instanceof Error ? err.message : 'Failed to load Gmail messages.');
        }
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!open || needsAuth || !token) return;
    if (searchTimeoutRef.current) window.clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = window.setTimeout(() => {
      void loadMessages(token, mode, query);
    }, query ? 320 : 0);
    return () => {
      if (searchTimeoutRef.current) window.clearTimeout(searchTimeoutRef.current);
    };
  }, [open, needsAuth, token, mode, query, loadMessages]);

  useEffect(() => {
    if (!open || needsAuth || !token || !autoRefresh) return;
    const id = window.setInterval(() => {
      void loadMessages(token, mode, query);
    }, 15000);
    return () => window.clearInterval(id);
  }, [open, needsAuth, token, autoRefresh, mode, query, loadMessages]);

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

  const handleSignIn = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    setError(null);
    try {
      const result = await connectGmail();
      setUser(result.user);
      setToken(result.accessToken);
      setNeedsAuth(false);
    } catch (err) {
      console.error('Gmail sign-in failed:', err);
      setAuthNotice('Sign-in was cancelled or blocked. Please allow pop-ups and try again.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      await disconnectGmail();
    } finally {
      setUser(null);
      setToken(null);
      setMessages([]);
      setNeedsAuth(true);
      setError(null);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => {
        setCopiedCode((cur) => (cur === code ? null : cur));
      }, 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gmail-modal-title"
      onClick={onClose}
    >
      <div
        className="kino-panel w-full max-w-2xl max-h-[86vh] rounded-3xl border border-white/[0.12] bg-[#0B0E16]/98 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-6 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-white/[0.08] border border-white/[0.12] flex items-center justify-center shrink-0">
              <Mail className="w-4 h-4 text-[#F5F6F8]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="gmail-modal-title"
                className="font-display text-base md:text-lg font-semibold text-[#F5F6F8] truncate"
              >
                Gmail Codes &amp; Confirmations
              </h2>
              <p className="text-xs text-[#8A93A2] truncate">
                {user?.email && !needsAuth
                  ? `Connected to ${user.email}`
                  : 'Read-only inbox lookup for verification codes & sign-up links'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Gmail codes"
            className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center text-[#D1D6E0] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        {isCheckingAuth ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 py-16">
            <div className="w-7 h-7 rounded-full border-2 border-white/20 border-t-white animate-spin" />
            <p className="text-xs text-[#8A93A2]">Checking Gmail connection…</p>
          </div>
        ) : needsAuth ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-8 py-14 space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-white/[0.06] border border-white/[0.1] flex items-center justify-center">
              <KeyRound className="w-6 h-6 text-[#F5F6F8]" aria-hidden="true" />
            </div>
            <div className="space-y-2 max-w-md">
              <h3 className="font-display text-xl font-semibold text-[#F5F6F8]">
                Connect Your Gmail Inbox
              </h3>
              <p className="text-sm text-[#A4ACBC] leading-relaxed">
                Sign in with Google to let Kino read incoming emails for one-time login codes and
                account confirmation links—read-only, never sending or deleting anything.
              </p>
            </div>

            {authNotice && (
              <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-400/25 rounded-xl px-4 py-2.5 max-w-md">
                {authNotice}
              </p>
            )}

            <button
              type="button"
              onClick={handleSignIn}
              disabled={isLoggingIn}
              className="inline-flex items-center gap-3 px-5 py-2.5 rounded-full bg-white text-[#1F1F1F] hover:bg-[#F1F3F4] active:bg-[#E8EAED] text-sm font-medium shadow-md transition-colors cursor-pointer disabled:opacity-60"
            >
              <svg
                version="1.1"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 48 48"
                className="w-5 h-5 shrink-0"
                aria-hidden="true"
              >
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
                <path fill="none" d="M0 0h48v48H0z" />
              </svg>
              <span>{isLoggingIn ? 'Connecting…' : 'Sign in with Google'}</span>
            </button>

            <p className="text-[11px] text-[#707887] max-w-sm">
              Your access stays in memory only and resets when you refresh or sign out.
            </p>
          </div>
        ) : (
          <>
            {/* Controls */}
            <div className="shrink-0 px-6 py-3.5 border-b border-white/[0.08] space-y-3 bg-[#080A10]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  className="kino-segmented flex items-center gap-1 p-1 rounded-xl"
                  role="group"
                  aria-label="Email filter"
                >
                  <button
                    type="button"
                    onClick={() => setMode('codes')}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                      mode === 'codes'
                        ? 'kino-segment-active font-semibold'
                        : 'text-[#A4ACBC] hover:text-[#F5F6F8]'
                    }`}
                  >
                    Codes &amp; Logins
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('all')}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                      mode === 'all'
                        ? 'kino-segment-active font-semibold'
                        : 'text-[#A4ACBC] hover:text-[#F5F6F8]'
                    }`}
                  >
                    Recent Inbox
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAutoRefresh((v) => !v)}
                    aria-pressed={autoRefresh}
                    className={`px-2.5 py-1.5 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                      autoRefresh
                        ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                        : 'bg-white/[0.05] border-white/[0.1] text-[#8A93A2]'
                    }`}
                  >
                    Auto 15s
                  </button>
                  <button
                    type="button"
                    onClick={() => token && void loadMessages(token, mode, query)}
                    disabled={loading}
                    aria-label="Refresh emails"
                    className="kino-btn-glass w-8 h-8 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDisconnect()}
                    aria-label="Disconnect Gmail"
                    title="Sign out"
                    className="kino-btn-glass inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-medium text-[#C5CBD6] hover:text-white cursor-pointer"
                  >
                    <LogOut className="w-3 h-3" aria-hidden="true" />
                    <span className="hidden sm:inline">Sign out</span>
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#707887]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter Gmail (e.g. VTM, VRT, Play, verification)"
                  aria-label="Search Gmail messages"
                  className="kino-input w-full pl-9 pr-3 py-2 rounded-xl text-xs text-[#F5F6F8] placeholder:text-[#707887]"
                />
              </div>
            </div>

            {/* Message list */}
            <div className="kino-scrollbar flex-1 overflow-y-auto px-6 py-4 space-y-3">
              {error && (
                <div className="rounded-2xl border border-red-400/25 bg-red-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-red-200">{error}</p>
                  <button
                    type="button"
                    onClick={() => token && void loadMessages(token, mode, query)}
                    className="kino-btn-glass px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              )}

              {loading && messages.length === 0 ? (
                <div className="space-y-3" aria-label="Loading emails">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4 space-y-2.5 animate-pulse"
                    >
                      <div className="flex justify-between gap-4">
                        <div className="h-3.5 w-36 rounded bg-white/[0.1]" />
                        <div className="h-3 w-12 rounded bg-white/[0.08]" />
                      </div>
                      <div className="h-4 w-3/4 rounded bg-white/[0.1]" />
                      <div className="h-3 w-full rounded bg-white/[0.06]" />
                    </div>
                  ))}
                </div>
              ) : messages.length === 0 && !error ? (
                <div className="py-16 flex flex-col items-center justify-center text-center space-y-2">
                  <Inbox className="w-8 h-8 text-[#596170]" aria-hidden="true" />
                  <p className="text-sm font-medium text-[#D1D6E0]">No matching emails found</p>
                  <p className="text-xs text-[#7F8796] max-w-xs">
                    {mode === 'codes'
                      ? 'No verification codes or login links from the last 14 days. Try switching to Recent Inbox or clearing your filter.'
                      : 'Your inbox search returned no messages.'}
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  const isExpanded = expandedId === msg.id;
                  return (
                    <article
                      key={msg.id}
                      className="rounded-2xl border border-white/[0.08] bg-white/[0.035] hover:bg-white/[0.055] transition-colors p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-xs font-medium text-[#9AA4B5] truncate">
                            {msg.senderName}
                          </p>
                          <h3 className="text-sm font-semibold text-[#F5F6F8] leading-snug">
                            {msg.subject}
                          </h3>
                        </div>
                        <span className="text-[11px] font-mono text-[#7C8596] whitespace-nowrap shrink-0">
                          {formatRelativeTime(msg.dateMs)}
                        </span>
                      </div>

                      {(msg.codes.length > 0 || msg.confirmLinks.length > 0) && (
                        <div className="flex flex-wrap items-center gap-2">
                          {msg.codes.map((code) => {
                            const isCopied = copiedCode === code;
                            return (
                              <button
                                key={code}
                                type="button"
                                onClick={() => void handleCopyCode(code)}
                                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-mono font-semibold tracking-wider transition-colors cursor-pointer ${
                                  isCopied
                                    ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                                    : 'bg-amber-400/15 border-amber-400/35 text-amber-200 hover:bg-amber-400/25'
                                }`}
                              >
                                <span>{code}</span>
                                {isCopied ? (
                                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                              </button>
                            );
                          })}

                          {msg.confirmLinks.map((link) => (
                            <a
                              key={link.url}
                              href={link.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={link.host}
                              className="kino-btn-glass inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-[#E4E8F0] hover:text-white"
                            >
                              <span>{link.label}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                            </a>
                          ))}
                        </div>
                      )}

                      <p className="text-xs text-[#9AA4B5] leading-relaxed">
                        {isExpanded ? msg.bodyText : msg.snippet}
                      </p>

                      {msg.bodyText && msg.bodyText.length > msg.snippet.length + 20 && (
                        <button
                          type="button"
                          onClick={() => setExpandedId((cur) => (cur === msg.id ? null : msg.id))}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#A9B2C3] hover:text-white cursor-pointer"
                        >
                          {isExpanded ? (
                            <>
                              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Show less</span>
                            </>
                          ) : (
                            <>
                              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Read message</span>
                            </>
                          )}
                        </button>
                      )}
                    </article>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
