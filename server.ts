import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function readCliArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  const prefix = `${flag}=`;
  const inline = process.argv.find((arg) => arg.startsWith(prefix));
  return inline ? inline.slice(prefix.length) : undefined;
}

const PORT = Number(readCliArg('--port') || process.env.PORT) || 3000;
const HOST = readCliArg('--host') || '0.0.0.0';
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const OCR_MODEL_CHAIN = [
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-3.5-flash-lite',
] as const;
const PER_CALL_TIMEOUT_MS = 7500;
const TOTAL_REQUEST_BUDGET_MS = 9200;
const MIN_REMAINING_BUDGET_MS = 1200;

type OcrDateLabel = 'TODAY' | 'YESTERDAY' | 'SPECIFIC_DATE' | 'RANGE' | 'UNKNOWN';
type OcrDateMismatchReason = 'OLD_DATE' | 'FUTURE_DATE' | 'RANGE' | 'OTHER';

interface OcrVerifyResponse {
  deviceType: 'watch_photo' | 'app_screenshot';
  steps: number | null;
  detectedDateText: string;
  dateStatus: 'MATCH' | 'MISMATCH' | 'UNREADABLE';
  dateLabel?: OcrDateLabel;
  specificDate?: string | null;
  dateDiffDays?: number | null;
  mismatchReason?: OcrDateMismatchReason;
  screenshotTime?: string | null;
  inferredYesterdayFromClock?: boolean;
  targetLogDate?: string;
  matchedDay?: 'today' | 'yesterday';
  confidence: number;
}

const EN_MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function stripDiacriticsBasic(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

function formatIsoYmd(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function computeCalendarDiffDays(todayIso: string, targetIso: string): number | null {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayIso);
  const m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(targetIso);
  if (!m1 || !m2) return null;
  const t1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const t2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  return Math.round((t1 - t2) / 86400000);
}

function inferClosestYearIso(todayIso: string, month: number, day: number): string | null {
  const todayYear = Number(todayIso.slice(0, 4)) || new Date().getUTCFullYear();
  let bestIso: string | null = null;
  let bestAbs = Infinity;
  for (const candidateYear of [todayYear - 1, todayYear, todayYear + 1]) {
    const iso = formatIsoYmd(candidateYear, month, day);
    if (!iso) continue;
    const diff = computeCalendarDiffDays(todayIso, iso);
    if (diff === null) continue;
    const absDiff = Math.abs(diff);
    if (absDiff < bestAbs) {
      bestAbs = absDiff;
      bestIso = iso;
    }
  }
  return bestIso;
}

function isDateRangeText(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || /^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const norm = stripDiacriticsBasic(trimmed).toLowerCase();
  // Vietnamese range: "28 thg 12 - 03 thg 1", "28 - 31 thg 12"
  if (
    /\b\d{1,2}\s*(?:thg|thang)\.?\s*\d{1,2}(?:\s*,?\s*\d{4})?\s*(?:-|–|—|~|den|to)\s*\d{1,2}\s*(?:thg|thang)\.?\s*\d{1,2}/.test(
      norm
    )
  ) {
    return true;
  }
  if (/\b\d{1,2}\s*(?:-|–|—|~|den|to)\s*\d{1,2}\s*(?:thg|thang)\.?\s*\d{1,2}/.test(norm)) {
    return true;
  }
  // Slash range: "28/12 - 03/01"
  if (
    /\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\s*(?:-|–|—|~|den|to)\s*\d{1,2}\/\d{1,2}/.test(norm)
  ) {
    return true;
  }
  // English month range: "Dec 28 - Jan 3", "28 Dec - 3 Jan", "Dec 28 - 31"
  const enMon = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*';
  if (
    new RegExp(
      `\\b${enMon}\\.?\\s+\\d{1,2}(?:,?\\s*\\d{4})?\\s*(?:-|–|—|~|to)\\s*(?:${enMon}\\.?\\s+)?\\d{1,2}\\b`
    ).test(norm)
  ) {
    return true;
  }
  if (
    new RegExp(
      `\\b\\d{1,2}(?:\\s+${enMon}\\.?)?\\s*(?:-|–|—|~|to)\\s*\\d{1,2}\\s+${enMon}\\.?\\b`
    ).test(norm)
  ) {
    return true;
  }
  // ISO range: "2026-12-28 - 2027-01-03"
  if (/\d{4}-\d{2}-\d{2}\s*(?:-|–|—|~|den|to)\s*\d{4}-\d{2}-\d{2}/.test(norm)) {
    return true;
  }
  return false;
}

function parseFlexibleDateToIso(raw: string | null | undefined, todayIso: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || isDateRangeText(trimmed)) return null;

  // 1) Strict ISO YYYY-MM-DD (or YYYY/MM/DD)
  const isoMatch = /\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/.exec(trimmed);
  if (isoMatch) {
    return formatIsoYmd(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  // 2) Japanese/Chinese: "2026年12月31日" or "12月31日"
  const cjkFull = /(20\d{2})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/.exec(trimmed);
  if (cjkFull) {
    return formatIsoYmd(Number(cjkFull[1]), Number(cjkFull[2]), Number(cjkFull[3]));
  }
  const cjkShort = /(\d{1,2})\s*月\s*(\d{1,2})\s*日/.exec(trimmed);
  if (cjkShort) {
    return inferClosestYearIso(todayIso, Number(cjkShort[1]), Number(cjkShort[2]));
  }

  const norm = stripDiacriticsBasic(trimmed).toLowerCase();

  // 3) Vietnamese Apple Health / iOS: "ngay 31 thg 12, 2026", "31 thg 12 2026", "31 thang 12 nam 2026", "31 thg 12"
  const viMatch =
    /(?:ngay\s+)?(\d{1,2})\s*(?:thg|thang)\.?\s*(\d{1,2})(?:(?:\s*,?\s*|\s+nam\s+)(20\d{2}))?\b/.exec(
      norm
    );
  if (viMatch) {
    const day = Number(viMatch[1]);
    const month = Number(viMatch[2]);
    if (viMatch[3]) {
      return formatIsoYmd(Number(viMatch[3]), month, day);
    }
    return inferClosestYearIso(todayIso, month, day);
  }

  // 4) English: "Dec 31, 2026" / "December 31 2026" / "Dec 31"
  const enMonPattern =
    '(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)';
  const enMdy = new RegExp(`\\b${enMonPattern}\\.?\\s+(\\d{1,2})(?:,?\\s*(20\\d{2}))?\\b`).exec(
    norm
  );
  if (enMdy) {
    const month = EN_MONTH_MAP[enMdy[1]];
    const day = Number(enMdy[2]);
    if (month) {
      return enMdy[3]
        ? formatIsoYmd(Number(enMdy[3]), month, day)
        : inferClosestYearIso(todayIso, month, day);
    }
  }

  // 5) English: "31 Dec 2026" / "31 Dec, 2026" / "31 Dec"
  const enDmy = new RegExp(`\\b(\\d{1,2})\\s+${enMonPattern}\\.?(?:,?\\s*(20\\d{2}))?\\b`).exec(
    norm
  );
  if (enDmy) {
    const day = Number(enDmy[1]);
    const month = EN_MONTH_MAP[enDmy[2]];
    if (month) {
      return enDmy[3]
        ? formatIsoYmd(Number(enDmy[3]), month, day)
        : inferClosestYearIso(todayIso, month, day);
    }
  }

  // 6) Numeric DD/MM/YYYY or DD/MM (guard against "3.16 km" by excluding distance/unit suffix)
  const dmyFull = /\b(\d{1,2})[/.](\d{1,2})[/.](20\d{2}|\d{2})\b/.exec(norm);
  if (dmyFull) {
    const a = Number(dmyFull[1]);
    const b = Number(dmyFull[2]);
    const yr = dmyFull[3].length === 2 ? 2000 + Number(dmyFull[3]) : Number(dmyFull[3]);
    if (a > 12 && b <= 12) return formatIsoYmd(yr, b, a);
    if (b > 12 && a <= 12) return formatIsoYmd(yr, a, b);
    return formatIsoYmd(yr, b, a);
  }
  const dmyShort = /\b(\d{1,2})\/(\d{1,2})\b/.exec(norm);
  if (dmyShort) {
    const a = Number(dmyShort[1]);
    const b = Number(dmyShort[2]);
    if (a > 12 && b <= 12) return inferClosestYearIso(todayIso, b, a);
    if (b > 12 && a <= 12) return inferClosestYearIso(todayIso, a, b);
    return inferClosestYearIso(todayIso, b, a);
  }

  return null;
}

function parseClockTimeHHMM(raw: unknown): { formatted: string; minutes: number } | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  if (!cleaned || cleaned === 'NULL' || cleaned === 'NONE' || cleaned === 'N/A') return null;
  const m = /^(\d{1,2})[:h.](\d{2})(?:\s*(AM|PM|SA|CH))?$/i.exec(cleaned);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2]);
  const meridiem = m[3]?.toUpperCase();
  if (!Number.isFinite(hour) || !Number.isFinite(minute) || minute < 0 || minute > 59) return null;
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    if ((meridiem === 'PM' || meridiem === 'CH') && hour < 12) hour += 12;
    if ((meridiem === 'AM' || meridiem === 'SA') && hour === 12) hour = 0;
  } else if (hour < 0 || hour > 23) {
    return null;
  }
  return {
    formatted: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    minutes: hour * 60 + minute,
  };
}

function getCurrentClockMinutesInTz(timezone: string): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone || 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    if (Number.isFinite(h) && Number.isFinite(m)) {
      return h * 60 + m;
    }
  } catch {
    // Fallback to Asia/Ho_Chi_Minh UTC+7
  }
  const nowUtc = new Date();
  const vnTotal = ((nowUtc.getUTCHours() + 7) % 24) * 60 + nowUtc.getUTCMinutes();
  return vnTotal;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('AI_REQUEST_TIMEOUT'));
    }, timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function getGeminiApiKeys(): string[] {
  const rawCandidates: Array<string | undefined> = [
    process.env.GEMINI_API_KEY,
    process.env.API_KEY_2,
    process.env.API_KEY_3,
    process.env.GEMINI_API_KEY_2,
    process.env.GEMINI_API_KEY_3,
    process.env.GEMINI_API_KEY_4,
    process.env.GEMINI_API_KEY_5,
    ...(process.env.GEMINI_API_KEYS ? process.env.GEMINI_API_KEYS.split(',') : []),
  ];
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const raw of rawCandidates) {
    const key = raw?.trim();
    if (!key || key === 'MY_GEMINI_API_KEY' || seen.has(key)) continue;
    seen.add(key);
    keys.push(key);
  }
  return keys;
}

function fisherYatesShuffle<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

let cachedGenAiModule: Promise<typeof import('@google/genai')> | null = null;
function loadGenAiModule() {
  if (!cachedGenAiModule) {
    cachedGenAiModule = import('@google/genai');
  }
  return cachedGenAiModule;
}

async function createGeminiClient(apiKey: string) {
  const { GoogleGenAI } = await loadGenAiModule();
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function classifyGeminiError(
  err: unknown
): 'rate_limit' | 'unavailable' | 'not_found' | 'auth' | 'timeout' | 'other' {
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toUpperCase();
  if (msg.includes('TIMEOUT') || msg.includes('ABORT')) {
    return 'timeout';
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('QUOTA')) {
    return 'rate_limit';
  }
  if (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('OVERLOADED')) {
    return 'unavailable';
  }
  if (msg.includes('404') || msg.includes('NOT_FOUND')) {
    return 'not_found';
  }
  if (
    msg.includes('403') ||
    msg.includes('401') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('API_KEY_INVALID')
  ) {
    return 'auth';
  }
  return 'other';
}

async function createServer() {
  const app = express();
  // Client compresses AI Vision uploads to <= 768px (~75KB-100KB); cap body safely at 6mb
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req, res) => {
    const keys = getGeminiApiKeys();
    res.json({ ok: true, ocrReady: keys.length > 0, keyPoolSize: keys.length });
  });

  app.post('/api/ocr/verify-steps', async (req, res) => {
    try {
      const body = req.body as {
        imageDataUrl?: unknown;
        todayDate?: unknown;
        timezone?: unknown;
        uploadHour?: unknown;
        uploadMinute?: unknown;
      };

      if (typeof body.imageDataUrl !== 'string' || !body.imageDataUrl.startsWith('data:image/')) {
        res.status(400).json({ error: 'Invalid image payload' });
        return;
      }

      if (body.imageDataUrl.length > 4_500_000) {
        res.status(413).json({ error: 'Ảnh vượt giới hạn dung lượng', code: 'PAYLOAD_TOO_LARGE' });
        return;
      }

      const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(
        body.imageDataUrl.trim()
      );
      if (!match) {
        res.status(400).json({ error: 'Malformed base64 image data URL' });
        return;
      }

      const mimeType = match[1].toLowerCase();
      const base64Data = match[2];
      if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        res.status(400).json({ error: 'Unsupported image MIME type' });
        return;
      }

      const todayDate =
        typeof body.todayDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.todayDate)
          ? body.todayDate
          : new Date().toISOString().slice(0, 10);
      const timezone =
        typeof body.timezone === 'string' && body.timezone.length <= 64
          ? body.timezone
          : 'Asia/Ho_Chi_Minh';

      const hasValidClientClock =
        typeof body.uploadHour === 'number' &&
        Number.isInteger(body.uploadHour) &&
        body.uploadHour >= 0 &&
        body.uploadHour <= 23 &&
        typeof body.uploadMinute === 'number' &&
        Number.isInteger(body.uploadMinute) &&
        body.uploadMinute >= 0 &&
        body.uploadMinute <= 59;
      const uploadNowMinutes = hasValidClientClock
        ? (body.uploadHour as number) * 60 + (body.uploadMinute as number)
        : getCurrentClockMinutesInTz(timezone);

      const [yearStr, monthStr, dayStr] = todayDate.split('-');
      const todayYear = Number(yearStr);
      const todayMonth = Number(monthStr);
      const todayDay = Number(dayStr);
      const todayUtc = new Date(Date.UTC(todayYear, todayMonth - 1, todayDay));
      const dow = todayUtc.getUTCDay();

      const yesterdayUtc = new Date(todayUtc.getTime() - 86400000);
      const yYear = yesterdayUtc.getUTCFullYear();
      const yMonth = yesterdayUtc.getUTCMonth() + 1;
      const yDay = yesterdayUtc.getUTCDate();
      const yYearStr = String(yYear);
      const yMonthStr = String(yMonth).padStart(2, '0');
      const yDayStr = String(yDay).padStart(2, '0');
      const yesterdayDate = `${yYearStr}-${yMonthStr}-${yDayStr}`;
      const yDow = yesterdayUtc.getUTCDay();

      const enWeekdays = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
      const enMonths = [
        'Jan',
        'Feb',
        'Mar',
        'Apr',
        'May',
        'Jun',
        'Jul',
        'Aug',
        'Sep',
        'Oct',
        'Nov',
        'Dec',
      ];
      const jaWeekdays = ['日', '月', '火', '水', '木', '金', '土'];
      const zhWeekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
      const viWeekdayFull = dow === 0 ? 'Chủ Nhật' : `Thứ ${dow + 1}`;
      const viWeekdayShort = dow === 0 ? 'CN' : `T${dow + 1}`;
      const viWeekdayAlt = dow === 0 ? 'CN' : `Th ${dow + 1}`;
      const enWeekday = enWeekdays[dow];
      const enMonth = enMonths[todayMonth - 1] || '';
      const jaWeekday = jaWeekdays[dow];
      const zhWeekday = zhWeekdays[dow];

      const yViWeekdayFull = yDow === 0 ? 'Chủ Nhật' : `Thứ ${yDow + 1}`;
      const yViWeekdayShort = yDow === 0 ? 'CN' : `T${yDow + 1}`;
      const yViWeekdayAlt = yDow === 0 ? 'CN' : `Th ${yDow + 1}`;
      const yEnWeekday = enWeekdays[yDow];
      const yEnMonth = enMonths[yMonth - 1] || '';
      const yJaWeekday = jaWeekdays[yDow];
      const yZhWeekday = zhWeekdays[yDow];

      const dmy = `${dayStr}/${monthStr}/${yearStr}`;
      const dm = `${dayStr}/${monthStr}`;
      const md = `${monthStr}/${dayStr}`;

      const ydmy = `${yDayStr}/${yMonthStr}/${yYearStr}`;
      const ydm = `${yDayStr}/${yMonthStr}`;
      const ymd = `${yMonthStr}/${yDayStr}`;

      const apiKeys = getGeminiApiKeys();
      if (apiKeys.length === 0) {
        res.status(500).json({
          error: 'Thiếu GEMINI_API_KEY trên máy chủ',
          code: 'MISSING_API_KEY',
        });
        return;
      }

      const systemInstruction =
        'Fast precision OCR for "The Walking Wacom" step challenge. Never merge clock or date digits into steps. Classify watch_photo vs app_screenshot, extract the exact daily step count integer, ALWAYS read the phone top Status Bar clock (screenshotTime in 24h HH:mm), and verify visible date label against TODAY or YESTERDAY. Output ONLY valid JSON.';

      const prompt = [
        `VALID DATES (${timezone}) — BOTH MATCH:`,
        `TODAY ("today"): ${todayDate} | ${dmy} | ${dm} | ${md} | ${todayDay}/${todayMonth} | ${todayMonth}/${todayDay} | Hôm nay | Today | 今日 | 今天 | ${todayDay} thg ${todayMonth} | ${viWeekdayFull} ${todayDay} | ${viWeekdayShort} ${todayDay} | ${viWeekdayAlt} | ${enWeekday} ${todayDay} | ${enMonth} ${todayDay} | ${todayDay}日 ${jaWeekday} | ${zhWeekday} ${todayDay}`,
        `YESTERDAY ("yesterday"): ${yesterdayDate} | ${ydmy} | ${ydm} | ${ymd} | ${yDay}/${yMonth} | ${yMonth}/${yDay} | Hôm qua | Yesterday | 昨日 | 昨天 | ${yDay} thg ${yMonth} | ${yViWeekdayFull} ${yDay} | ${yViWeekdayShort} ${yDay} | ${yViWeekdayAlt} | ${yEnWeekday} ${yDay} | ${yEnMonth} ${yDay} | ${yDay}日 ${yJaWeekday} | ${yZhWeekday} ${yDay}`,
        '',
        'PHONE STATUS BAR CLOCK (screenshotTime — CRITICAL, DO NOT MISS):',
        '- Look at the VERY TOP EDGE (Status Bar) at the top-left or top-right corner of the phone screenshot (same row as signal bars, 5G/Wi-Fi, Dynamic Island/notch, battery icon).',
        '- Read that exact system clock in 24-hour "HH:mm" format (e.g. "23:14", "08:05", "09:21"; convert 12h AM/PM to 24h, e.g. "11:14 PM" -> "23:14").',
        '- STRICT RULE: NEVER confuse screenshotTime with chart X-axis hour ticks ("00", "06", "12", "18", "00:00", "06:00", "12:00", "18:00", "12 AM", "6 AM", "12 PM", "6 PM") along the step graph.',
        '- Only return null if the phone status bar is completely cropped out or this is a physical watch_photo.',
        '',
        'WATCH PHOTO (deviceType="watch_photo") — including Garmin/smartwatch with custom photo or galaxy wallpaper:',
        '- Ignore giant digital clock at bottom/center (e.g. "21:04", "06:48", "19:14", stacked "20"/"47"); record in detectedClockTime ONLY, NEVER in steps.',
        '- Put calendar date (e.g. "16/12", "12/10", "Thứ 4 9", "12/09 WED") in detectedDateText ONLY, NEVER merge date + clock into steps.',
        '- Locate the white/light-blue footprint icon (👣) or shoe icon (👟) and extract ONLY the integer directly BELOW or NEXT to it (e.g. "👣 5571" -> 5571, "👣6517" -> 6517, "👣5,280" -> 5280).',
        '- Ignore HR (❤️/bpm), battery/goal %, VO2, temp, kcal, distance.',
        '',
        'APP SCREENSHOT (deviceType="app_screenshot") — Garmin Connect, Samsung/Apple/Huawei Health, Mi Fitness, Zepp:',
        '- Standalone 100..100000 integers (with "." or "," separators) are valid even without "bước"/"steps".',
        '- 2-number stacked ring (e.g. 6.517 above 4.700): TOP bright number -> steps, bottom smaller goal -> appGoalSteps, "% mục tiêu" -> goalPercent.',
        '- Fraction (5.662/10.000): numerator BEFORE "/" -> steps, denominator -> appGoalSteps.',
        '- Apple Health: number under "TỔNG"/"TOTAL" -> steps; ignore "Điểm nổi bật"/"Highlights" averages & sub-sessions.',
        '- Ignore km, m, kcal/Calo, phút, %, bpm, chart Y-axis ticks (6k, 3k) and chart X-axis ticks (00, 06, 12, 18).',
        '',
        'DATE & dateLabel (STRICT — NEVER DEFAULT TO TODAY WHEN A SPECIFIC DATE IS SHOWN):',
        '- Never read "3.16 km" as date.',
        '- APPLE HEALTH / iOS (Month/Week/Day tabs): ALWAYS read the date line right beneath TỔNG / TOTAL / Steps!',
        '  * Vietnamese: "ngày DD thg MM, YYYY" or "DD thg MM, YYYY" (e.g. "ngày 31 thg 12, 2026" -> dateLabel="SPECIFIC_DATE", specificDate="2026-12-31", detectedDateText="ngày 31 thg 12, 2026").',
        '  * English: "MMM DD, YYYY" or "DD MMM YYYY" (e.g. "Dec 31, 2026" or "31 Dec 2026" -> dateLabel="SPECIFIC_DATE", specificDate="2026-12-31").',
        '- Whenever ANY explicit calendar date accompanies the step total, you MUST set dateLabel="SPECIFIC_DATE" and normalize specificDate to "YYYY-MM-DD".',
        '- MULTI-DAY RANGE (Week/Month summary, e.g. "28 thg 12 – 03 thg 1", "Dec 28 - Jan 3", "28/12 - 03/01"): MUST set dateLabel="RANGE", specificDate="<nearest YYYY-MM-DD visible or null>", dateStatus="MISMATCH", matchedDay="other".',
        '- ONLY set dateLabel="TODAY" (specificDate=null) when the screenshot literally says "Hôm nay"/"Today"/"今日"/"今天" AND has NO explicit calendar date for the step total.',
        '- Set dateLabel="YESTERDAY" (specificDate=null) when the screenshot literally says "Hôm qua"/"Yesterday"/"昨日"/"昨天".',
        '- If NO date text is visible anywhere on the image: MUST set dateLabel="UNKNOWN", specificDate=null, dateStatus="UNREADABLE", matchedDay="unknown" (NEVER guess TODAY!).',
        '- Date evaluation: TODAY -> MATCH/"today"; YESTERDAY -> MATCH/"yesterday"; 2+ days old, future, or RANGE -> MISMATCH/"other"; none visible -> UNREADABLE/"unknown".',
      ].join('\n');

      interface RawGeminiOcrPayload {
        deviceType?: 'watch_photo' | 'app_screenshot';
        detectedClockTime?: string;
        screenshotTime?: string | null;
        dateLabel?: OcrDateLabel;
        specificDate?: string | null;
        appGoalSteps?: number | null;
        goalPercent?: number | null;
        steps?: number | null;
        detectedDateText?: string;
        dateStatus?: 'MATCH' | 'MISMATCH' | 'UNREADABLE';
        matchedDay?: 'today' | 'yesterday' | 'other' | 'unknown';
        confidence?: number;
      }

      const { Type } = await loadGenAiModule();
      const responseSchema = {
        type: Type.OBJECT,
        properties: {
          deviceType: {
            type: Type.STRING,
            enum: ['watch_photo', 'app_screenshot'],
          },
          detectedClockTime: {
            type: Type.STRING,
            description: 'Large watch-face clock for watch_photo, or empty string.',
          },
          screenshotTime: {
            type: Type.STRING,
            nullable: true,
            description:
              'Exact 24h phone Status Bar clock (HH:mm, e.g. "23:14", "08:05") at the very top-left or top-right corner of the screenshot next to Wi-Fi/5G/battery icons. NEVER read chart X-axis hour ticks (00, 06, 12, 18). Null only if status bar is absent/cropped or watch_photo.',
          },
          dateLabel: {
            type: Type.STRING,
            enum: ['TODAY', 'YESTERDAY', 'SPECIFIC_DATE', 'RANGE', 'UNKNOWN'],
            description:
              'SPECIFIC_DATE if ANY explicit date (e.g. "ngày 31 thg 12, 2026", "Dec 31, 2026", "31/12/2026") is shown with the step count; RANGE if a multi-day span (e.g. "28 thg 12 – 03 thg 1") is shown; TODAY ONLY if screen literally says "Hôm nay"/"Today" with no explicit date; YESTERDAY if "Hôm qua"/"Yesterday"; UNKNOWN if no date is visible.',
          },
          specificDate: {
            type: Type.STRING,
            nullable: true,
            description:
              'Calendar date normalized strictly to "YYYY-MM-DD" (e.g. "2026-12-31") when dateLabel is SPECIFIC_DATE (or nearest date when RANGE); null otherwise.',
          },
          appGoalSteps: { type: Type.INTEGER, nullable: true },
          goalPercent: { type: Type.NUMBER, nullable: true },
          steps: {
            type: Type.INTEGER,
            nullable: true,
            description: 'Exact total daily step count integer (e.g. 19142).',
          },
          detectedDateText: {
            type: Type.STRING,
            description: 'Verbatim date string visible near the step count (e.g. "ngày 31 thg 12, 2026", "Hôm nay", "28 thg 12 – 03 thg 1"), or empty string if absent.',
          },
          dateStatus: {
            type: Type.STRING,
            enum: ['MATCH', 'MISMATCH', 'UNREADABLE'],
          },
          matchedDay: {
            type: Type.STRING,
            enum: ['today', 'yesterday', 'other', 'unknown'],
          },
          confidence: { type: Type.NUMBER },
        },
        required: [
          'deviceType',
          'detectedClockTime',
          'screenshotTime',
          'dateLabel',
          'specificDate',
          'steps',
          'detectedDateText',
          'dateStatus',
          'matchedDay',
          'confidence',
        ],
      };

      // Fisher-Yates random shuffle per request so traffic balances evenly across all keys
      const orderedKeys = fisherYatesShuffle(apiKeys);
      const keyCount = orderedKeys.length;
      const rawAttemptPlan: Array<{ model: (typeof OCR_MODEL_CHAIN)[number]; keyIdx: number }> = [
        { model: OCR_MODEL_CHAIN[0], keyIdx: 0 },
        { model: OCR_MODEL_CHAIN[1], keyIdx: 1 % keyCount },
        { model: OCR_MODEL_CHAIN[0], keyIdx: 2 % keyCount },
        { model: OCR_MODEL_CHAIN[2], keyIdx: 0 },
      ];
      const seenAttempts = new Set<string>();
      const attemptPlan = rawAttemptPlan.filter((item) => {
        const sig = `${item.model}:${item.keyIdx}`;
        if (seenAttempts.has(sig)) return false;
        seenAttempts.add(sig);
        return true;
      });

      const startedAt = Date.now();
      const invalidKeyIndexes = new Set<number>();
      const unavailableModels = new Set<string>();
      let rawText = '';
      let lastError: unknown = null;

      for (const attempt of attemptPlan) {
        if (unavailableModels.has(attempt.model) || invalidKeyIndexes.has(attempt.keyIdx)) continue;
        const remainingMs = TOTAL_REQUEST_BUDGET_MS - (Date.now() - startedAt);
        if (remainingMs < MIN_REMAINING_BUDGET_MS) break;

        const callTimeoutMs = Math.min(PER_CALL_TIMEOUT_MS, remainingMs);
        const ai = await createGeminiClient(orderedKeys[attempt.keyIdx]);

        try {
          const response = await withTimeout(
            ai.models.generateContent({
              model: attempt.model,
              contents: {
                parts: [
                  {
                    inlineData: {
                      mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
                      data: base64Data,
                    },
                  },
                  { text: prompt },
                ],
              },
              config: {
                systemInstruction,
                temperature: 0,
                maxOutputTokens: 260,
                ...(attempt.model.startsWith('gemini-2.5-')
                  ? { thinkingConfig: { thinkingBudget: 0 } }
                  : {}),
                responseMimeType: 'application/json',
                responseSchema,
              },
            }),
            callTimeoutMs
          );

          const candidateText = (response.text ?? '').trim();
          if (candidateText) {
            rawText = candidateText;
            break;
          }
        } catch (err) {
          lastError = err;
          const kind = classifyGeminiError(err);
          if (kind === 'not_found') {
            unavailableModels.add(attempt.model);
          } else if (kind === 'auth') {
            invalidKeyIndexes.add(attempt.keyIdx);
          }
        }
      }

      if (!rawText) {
        throw lastError ?? new Error('Gemini API returned empty OCR response');
      }

      let parsed: RawGeminiOcrPayload = {};
      try {
        parsed = JSON.parse(rawText) as RawGeminiOcrPayload;
      } catch {
        res.status(502).json({ error: 'Malformed AI OCR response' });
        return;
      }

      const deviceType: OcrVerifyResponse['deviceType'] =
        parsed.deviceType === 'watch_photo' || parsed.deviceType === 'app_screenshot'
          ? parsed.deviceType
          : 'app_screenshot';

      let validSteps =
        typeof parsed.steps === 'number' &&
        Number.isFinite(parsed.steps) &&
        parsed.steps >= 100 &&
        parsed.steps <= 200000
          ? Math.round(parsed.steps)
          : null;

      const appGoalSteps =
        typeof parsed.appGoalSteps === 'number' &&
        Number.isFinite(parsed.appGoalSteps) &&
        parsed.appGoalSteps >= 500 &&
        parsed.appGoalSteps <= 200000
          ? Math.round(parsed.appGoalSteps)
          : null;

      const goalPercent =
        typeof parsed.goalPercent === 'number' &&
        Number.isFinite(parsed.goalPercent) &&
        parsed.goalPercent > 0 &&
        parsed.goalPercent <= 1000
          ? parsed.goalPercent
          : null;

      // Guard against accidental watch-face clock digit match (e.g. clock "19:14" read as 1914)
      const clockDigits =
        typeof parsed.detectedClockTime === 'string'
          ? parsed.detectedClockTime.replace(/\D/g, '')
          : '';
      if (
        deviceType === 'watch_photo' &&
        validSteps !== null &&
        clockDigits.length >= 4 &&
        String(validSteps) === clockDigits.slice(0, String(validSteps).length)
      ) {
        validSteps = null;
      }

      // Deterministic Percentage Cross-Check:
      // On Garmin Connect ("129% mục tiêu", 5891 over 4560), auto-correct if steps & appGoalSteps were swapped.
      if (validSteps && validSteps > 0 && appGoalSteps && appGoalSteps > 0 && goalPercent) {
        const errAsIs = Math.abs((validSteps / appGoalSteps) * 100 - goalPercent);
        const errSwapped = Math.abs((appGoalSteps / validSteps) * 100 - goalPercent);
        if (errAsIs > 8 && errSwapped <= 4) {
          validSteps = appGoalSteps;
        }
      }

      const detectedDateText =
        typeof parsed.detectedDateText === 'string' ? parsed.detectedDateText.trim().slice(0, 80) : '';

      const parsedStatusBarClock = parseClockTimeHHMM(parsed.screenshotTime);
      const screenshotTime = parsedStatusBarClock ? parsedStatusBarClock.formatted : null;

      let dateLabel: OcrDateLabel =
        parsed.dateLabel === 'TODAY' ||
        parsed.dateLabel === 'YESTERDAY' ||
        parsed.dateLabel === 'SPECIFIC_DATE' ||
        parsed.dateLabel === 'RANGE' ||
        parsed.dateLabel === 'UNKNOWN'
          ? parsed.dateLabel
          : 'UNKNOWN';

      const rawSpecificDate =
        typeof parsed.specificDate === 'string' && parsed.specificDate.trim().length > 0
          ? parsed.specificDate.trim().slice(0, 40)
          : null;

      // Deterministic date evaluation (Asia/Ho_Chi_Minh):
      // Priority: 1) RANGE -> MISMATCH; 2) SPECIFIC_DATE (exact diffDays) -> MATCH/MISMATCH;
      //           3) Relative YESTERDAY -> MATCH; 4) Relative TODAY (+ Status Bar clock check) -> MATCH;
      //           5) UNKNOWN -> UNREADABLE (NEVER auto-fallback to TODAY!)
      const isRangeDetected =
        dateLabel === 'RANGE' ||
        isDateRangeText(detectedDateText) ||
        isDateRangeText(rawSpecificDate);

      let specificDateIso =
        !isRangeDetected
          ? parseFlexibleDateToIso(rawSpecificDate, todayDate) ||
            parseFlexibleDateToIso(detectedDateText, todayDate)
          : null;

      const normDetected = stripDiacriticsBasic(detectedDateText).toLowerCase();
      const isRelativeTodayKeyword =
        normDetected.includes('hom nay') ||
        normDetected.includes('today') ||
        detectedDateText.includes('今日') ||
        detectedDateText.includes('今天');
      const isRelativeYesterdayKeyword =
        normDetected.includes('hom qua') ||
        normDetected.includes('yesterday') ||
        detectedDateText.includes('昨日') ||
        detectedDateText.includes('昨天');

      // Watch-face weekday + day-of-month fallback (e.g. "WED 31", "Thứ 5 1", "31日 水") when no month/year
      if (!isRangeDetected && !specificDateIso && detectedDateText) {
        const lowerText = detectedDateText.toLowerCase();
        const matchesTodayWatch =
          (lowerText.includes(`${todayDay}日`) && lowerText.includes(jaWeekday)) ||
          (lowerText.includes(enWeekday.toLowerCase()) && lowerText.includes(String(todayDay))) ||
          (lowerText.includes(viWeekdayFull.toLowerCase()) &&
            (lowerText.includes(String(todayDay)) ||
              !/\d/.test(lowerText.replace(/thứ\s*\d/i, '')))) ||
          (lowerText.includes(viWeekdayShort.toLowerCase()) && lowerText.includes(String(todayDay)));
        const matchesYesterdayWatch =
          (lowerText.includes(`${yDay}日`) && lowerText.includes(yJaWeekday)) ||
          (lowerText.includes(yEnWeekday.toLowerCase()) && lowerText.includes(String(yDay))) ||
          (lowerText.includes(yViWeekdayFull.toLowerCase()) &&
            (lowerText.includes(String(yDay)) ||
              !/\d/.test(lowerText.replace(/thứ\s*\d/i, '')))) ||
          (lowerText.includes(yViWeekdayShort.toLowerCase()) && lowerText.includes(String(yDay)));
        if (matchesTodayWatch) {
          specificDateIso = todayDate;
        } else if (matchesYesterdayWatch) {
          specificDateIso = yesterdayDate;
        }
      }

      let validStatus: OcrVerifyResponse['dateStatus'] = 'UNREADABLE';
      let matchedDay: 'today' | 'yesterday' | undefined = undefined;
      let dateDiffDays: number | null = null;
      let mismatchReason: OcrDateMismatchReason | undefined = undefined;
      let inferredYesterdayFromClock = false;

      if (isRangeDetected) {
        dateLabel = 'RANGE';
        validStatus = 'MISMATCH';
        matchedDay = undefined;
        mismatchReason = 'RANGE';
      } else if (specificDateIso) {
        dateLabel = 'SPECIFIC_DATE';
        const diffDays = computeCalendarDiffDays(todayDate, specificDateIso);
        dateDiffDays = diffDays;
        if (diffDays === 0) {
          validStatus = 'MATCH';
          matchedDay = 'today';
        } else if (diffDays === 1) {
          validStatus = 'MATCH';
          matchedDay = 'yesterday';
        } else if (diffDays !== null && diffDays >= 2) {
          validStatus = 'MISMATCH';
          matchedDay = undefined;
          mismatchReason = 'OLD_DATE';
        } else if (diffDays !== null && diffDays < 0) {
          validStatus = 'MISMATCH';
          matchedDay = undefined;
          mismatchReason = 'FUTURE_DATE';
        } else {
          validStatus = 'MISMATCH';
          matchedDay = undefined;
          mismatchReason = 'OTHER';
        }
      } else if (dateLabel === 'YESTERDAY' || isRelativeYesterdayKeyword) {
        dateLabel = 'YESTERDAY';
        validStatus = 'MATCH';
        matchedDay = 'yesterday';
        dateDiffDays = 1;
      } else if (dateLabel === 'TODAY' || isRelativeTodayKeyword) {
        dateLabel = 'TODAY';
        if (parsedStatusBarClock && parsedStatusBarClock.minutes > uploadNowMinutes + 5) {
          validStatus = 'MATCH';
          matchedDay = 'yesterday';
          dateDiffDays = 1;
          inferredYesterdayFromClock = true;
        } else {
          validStatus = 'MATCH';
          matchedDay = 'today';
          dateDiffDays = 0;
        }
      } else if (parsed.dateStatus === 'MISMATCH') {
        validStatus = 'MISMATCH';
        matchedDay = undefined;
        mismatchReason = 'OTHER';
      } else {
        // Safe fallback: NEVER default UNKNOWN to TODAY!
        dateLabel = 'UNKNOWN';
        validStatus = 'UNREADABLE';
        matchedDay = undefined;
      }

      const targetLogDate =
        validStatus === 'MATCH'
          ? matchedDay === 'yesterday'
            ? yesterdayDate
            : todayDate
          : undefined;

      const validConfidence =
        typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
          ? Math.max(0, Math.min(1, parsed.confidence))
          : 0.5;

      const result: OcrVerifyResponse = {
        deviceType,
        steps: validSteps,
        detectedDateText,
        dateStatus: validStatus,
        dateLabel,
        specificDate: specificDateIso ?? (isRangeDetected ? rawSpecificDate : null),
        dateDiffDays,
        ...(mismatchReason ? { mismatchReason } : {}),
        screenshotTime,
        inferredYesterdayFromClock,
        ...(targetLogDate ? { targetLogDate } : {}),
        ...(validStatus === 'MATCH' && matchedDay ? { matchedDay } : {}),
        confidence: validConfidence,
      };

      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'OCR verification failed';
      console.error('[OCR API] Error:', msg);
      const upper = msg.toUpperCase();
      if (upper.includes('TIMEOUT') || upper.includes('ABORT')) {
        res.status(504).json({
          error: 'AI phản hồi quá lâu (Timeout)',
          code: 'TIMEOUT',
        });
        return;
      }
      if (upper.includes('429') || upper.includes('RESOURCE_EXHAUSTED') || upper.includes('QUOTA')) {
        res.status(429).json({
          error: 'Quá tải lượt gọi Gemini API',
          code: 'RATE_LIMITED',
        });
        return;
      }
      if (upper.includes('403') || upper.includes('PERMISSION_DENIED') || upper.includes('API_KEY_INVALID')) {
        res.status(403).json({
          error: 'GEMINI_API_KEY không hợp lệ hoặc bị từ chối',
          code: 'INVALID_API_KEY',
        });
        return;
      }
      if (upper.includes('404') || upper.includes('NOT_FOUND')) {
        res.status(404).json({
          error: 'Model Gemini Vision không khả dụng',
          code: 'MODEL_NOT_FOUND',
        });
        return;
      }
      if (upper.includes('503') || upper.includes('UNAVAILABLE') || upper.includes('OVERLOADED')) {
        res.status(503).json({
          error: 'Máy chủ Gemini AI tạm quá tải',
          code: 'UPSTREAM_UNAVAILABLE',
        });
        return;
      }
      res.status(500).json({
        error: 'Máy chủ AI gặp sự cố tạm thời, vui lòng thử lại',
        code: 'OCR_SERVER_ERROR',
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });

    // When HMR is disabled in middleware mode, CSS imports still request /@vite/client
    // for updateStyle/removeStyle. Serve a clean shim without opening any WebSocket.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
let lastInsertedStyle;
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return \`\${pathname}?\${queryToInject}\${search ? '&' + search.slice(1) : ''}\${hash || ''}\`;
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`[The Walking Wacom] Server listening on http://${HOST}:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
