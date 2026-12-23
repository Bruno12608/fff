import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import { getKinoDesktop } from '@/src/lib/desktop';
import { auth, googleProvider } from '@/src/lib/firebase';

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

// Cache OAuth access token strictly in memory — never in localStorage or sessionStorage.
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export class GmailAuthError extends Error {
  constructor(message = 'Your Gmail session expired. Please sign in again.') {
    super(message);
    this.name = 'GmailAuthError';
  }
}

export interface GmailCodeMessage {
  id: string;
  threadId: string;
  from: string;
  senderName: string;
  subject: string;
  snippet: string;
  bodyText: string;
  dateMs: number;
  codes: string[];
  confirmLinks: Array<{ label: string; url: string; host: string }>;
}

function syncConnectedEmailToNative(email: string | null): void {
  try {
    void getKinoDesktop()?.setConnectedEmail?.(email);
  } catch {
    // Ignore native bridge sync errors
  }
}

export function initGmailAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void,
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      syncConnectedEmailToNative(user.email ?? null);
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      syncConnectedEmailToNative(null);
      onAuthFailure?.();
    }
  });
}

export async function connectGmail(): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain a Gmail access token. Please try again.');
    }
    cachedAccessToken = credential.accessToken;
    syncConnectedEmailToNative(result.user.email ?? null);
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export async function getGmailAccessToken(): Promise<string | null> {
  return cachedAccessToken;
}

export function clearGmailToken(): void {
  cachedAccessToken = null;
}

export async function disconnectGmail(): Promise<void> {
  cachedAccessToken = null;
  syncConnectedEmailToNative(null);
  await auth.signOut();
}

function decodeBase64Url(input: string): string {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

interface GmailMimePart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailMimePart[];
}

interface GmailHeader {
  name?: string;
  value?: string;
}

interface GmailMessagePayload {
  mimeType?: string;
  headers?: GmailHeader[];
  body?: { data?: string };
  parts?: GmailMimePart[];
}

interface GmailMessageResponse {
  id: string;
  threadId: string;
  snippet?: string;
  internalDate?: string;
  payload?: GmailMessagePayload;
}

function extractBodyContent(part?: GmailMimePart): { text: string; html: string } {
  if (!part) return { text: '', html: '' };
  let text = '';
  let html = '';

  if (part.mimeType === 'text/plain' && part.body?.data) {
    text += `\n${decodeBase64Url(part.body.data)}`;
  } else if (part.mimeType === 'text/html' && part.body?.data) {
    html += `\n${decodeBase64Url(part.body.data)}`;
  }

  if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      const sub = extractBodyContent(child);
      if (sub.text) text += `\n${sub.text}`;
      if (sub.html) html += `\n${sub.html}`;
    }
  }
  return { text, html };
}

function htmlToPlainText(html: string): string {
  if (!html) return '';
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style, noscript').forEach((el) => el.remove());
    return (doc.body?.textContent || '').replace(/\s+/g, ' ').trim();
  } catch {
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
}

function extractSafeLinksFromHtml(html: string, plainText: string): Array<{ label: string; url: string; host: string }> {
  const candidates: Array<{ label: string; url: string; host: string }> = [];
  const seen = new Set<string>();

  const ACTION_URL_PATTERN =
    /(verify|verif|confirm|bevestig|activat|activeer|magic|sign-?in|log-?in|inlog|aanmeld|reset|auth|token|validate|callback|onboard|register|registreer)/i;
  const IGNORED_HOST_PATTERN =
    /(unsubscribe|fonts\.googleapis|gstatic\.com|w3\.org|schema\.org|doubleclick|facebook\.com\/tr|googleusercontent\.com\/proxy)/i;

  const pushIfValid = (rawUrl: string, rawLabel?: string) => {
    const cleaned = rawUrl.trim().replace(/[),.;>'"]+$/, '');
    if (!cleaned || seen.has(cleaned)) return;
    let parsed: URL;
    try {
      parsed = new URL(cleaned);
    } catch {
      return;
    }
    if (parsed.protocol !== 'https:') return;
    if (IGNORED_HOST_PATTERN.test(parsed.href)) return;
    if (/\.(png|jpe?g|gif|svg|webp|css|js|ico|woff2?)(\?|$)/i.test(parsed.pathname)) return;
    if (!ACTION_URL_PATTERN.test(`${parsed.pathname}${parsed.search} ${rawLabel ?? ''}`)) return;

    seen.add(cleaned);
    const labelClean = (rawLabel ?? '').replace(/\s+/g, ' ').trim();
    candidates.push({
      label: labelClean && labelClean.length <= 42 ? labelClean : 'Open confirmation link',
      url: parsed.href,
      host: parsed.hostname.replace(/^www\./, ''),
    });
  };

  if (html) {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, 'text/html');
      doc.querySelectorAll('a[href]').forEach((anchor) => {
        const href = anchor.getAttribute('href') || '';
        const text = anchor.textContent || '';
        pushIfValid(href, text);
      });
    } catch {
      // Ignore malformed HTML
    }
  }

  const urlRegex = /https:\/\/[^\s<>"']+/gi;
  const matches = plainText.match(urlRegex) || [];
  for (const m of matches) {
    pushIfValid(m);
  }

  return candidates.slice(0, 3);
}

function extractVerificationCodes(subject: string, bodyText: string, snippet: string): string[] {
  const combined = `${subject}\n${snippet}\n${bodyText}`.slice(0, 8000);
  const found = new Set<string>();

  const isLikelyNoise = (code: string) => {
    if (/^20[2-3]\d$/.test(code)) return true; // Years 2020-2039
    if (/^0{4,}$/.test(code)) return true;
    return false;
  };

  // High-confidence codes right next to English/Dutch verification keywords
  const keywordRegex =
    /(?:verification|verify|security|one[- ]time|passcode|login|sign[- ]?in|otp|pin|code|verificatie(?:code)?|bevestigings(?:code)?|toegangs(?:code)?|beveiligings(?:code)?|eenmalig(?:e)?(?:\s+code)?|inlog(?:code)?|aanmeld(?:code)?|wachtwoord)[^\d\n]{0,36}\b(\d{4,8})\b/gi;
  let match: RegExpExecArray | null;
  while ((match = keywordRegex.exec(combined)) !== null) {
    const code = match[1];
    if (!isLikelyNoise(code)) found.add(code);
  }

  // Also capture formatted 3+3 numeric codes like "123 456" or "123-456" near a code keyword
  const splitCodeRegex =
    /(?:code|otp|verificatie|bevestig|verification)[^\d\n]{0,28}\b(\d{3})[\s-](\d{3})\b/gi;
  while ((match = splitCodeRegex.exec(combined)) !== null) {
    found.add(`${match[1]}${match[2]}`);
  }

  // Standalone 6-digit OTP when subject/body mentions verification/account setup
  if (
    found.size === 0 &&
    /(code|verif|otp|confirm|bevestig|login|inlog|aanmeld|account|activer)/i.test(combined)
  ) {
    const fallbackRegex = /(?:^|[\s:(\[])(\d{6})(?:$|[\s.)\]!?,])/gm;
    while ((match = fallbackRegex.exec(combined)) !== null) {
      const code = match[1];
      if (!isLikelyNoise(code)) found.add(code);
    }
  }

  return Array.from(found).slice(0, 4);
}

function getHeader(headers: GmailHeader[] | undefined, name: string): string {
  const target = name.toLowerCase();
  return headers?.find((h) => h.name?.toLowerCase() === target)?.value?.trim() || '';
}

function parseSenderName(from: string): string {
  const angleIdx = from.indexOf('<');
  if (angleIdx > 0) {
    return from.slice(0, angleIdx).replace(/^["']|["']$/g, '').trim() || from;
  }
  return from.replace(/<|>/g, '').trim();
}

export const CODES_QUERY =
  'newer_than:14d (code OR verification OR verify OR otp OR passcode OR confirm OR bevestig OR activeer OR verificatie OR inloggen OR aanmelden OR vrt OR vtm OR dpgmedia OR play OR goplay)';

export async function fetchGmailMessages(
  accessToken: string,
  options: { mode: 'codes' | 'all'; query?: string; maxResults?: number } = { mode: 'codes' },
): Promise<GmailCodeMessage[]> {
  const trimmedSearch = options.query?.trim() ?? '';
  const effectiveQuery = trimmedSearch
    ? trimmedSearch
    : options.mode === 'codes'
      ? CODES_QUERY
      : 'in:inbox';

  const maxResults = Math.min(25, Math.max(1, options.maxResults ?? 18));
  const listParams = new URLSearchParams({
    maxResults: String(maxResults),
    q: effectiveQuery,
  });

  const listResp = await fetch(`${GMAIL_API_BASE}/messages?${listParams.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (listResp.status === 401) {
    cachedAccessToken = null;
    throw new GmailAuthError();
  }
  if (!listResp.ok) {
    const errText = await listResp.text().catch(() => '');
    throw new Error(
      listResp.status === 403
        ? 'Gmail permission was denied. Please reconnect and allow read access to Gmail.'
        : `Could not load Gmail messages (${listResp.status}). ${errText.slice(0, 120)}`,
    );
  }

  const listData = (await listResp.json()) as { messages?: Array<{ id: string }> };
  const ids = (listData.messages || []).map((m) => m.id).filter(Boolean);
  if (ids.length === 0) return [];

  const details = await Promise.all(
    ids.map(async (id) => {
      const resp = await fetch(
        `${GMAIL_API_BASE}/messages/${encodeURIComponent(id)}?format=full`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );
      if (resp.status === 401) {
        cachedAccessToken = null;
        throw new GmailAuthError();
      }
      if (!resp.ok) return null;
      return (await resp.json()) as GmailMessageResponse;
    }),
  );

  const parsed: GmailCodeMessage[] = [];
  for (const msg of details) {
    if (!msg) continue;
    const headers = msg.payload?.headers;
    const subject = getHeader(headers, 'Subject') || '(No subject)';
    const from = getHeader(headers, 'From') || 'Unknown sender';
    const snippet = (msg.snippet || '').trim();
    const { text, html } = extractBodyContent(msg.payload);
    const plainFromText = text.replace(/\s+/g, ' ').trim();
    const plainFromHtml = htmlToPlainText(html);
    const bodyText = plainFromText || plainFromHtml || snippet;
    const dateMs = Number(msg.internalDate) || Date.parse(getHeader(headers, 'Date')) || 0;

    parsed.push({
      id: msg.id,
      threadId: msg.threadId,
      from,
      senderName: parseSenderName(from),
      subject,
      snippet,
      bodyText: bodyText.slice(0, 1200),
      dateMs,
      codes: extractVerificationCodes(subject, bodyText, snippet),
      confirmLinks: extractSafeLinksFromHtml(html, `${text}\n${snippet}`),
    });
  }

  parsed.sort((a, b) => b.dateMs - a.dateMs);
  return parsed;
}
