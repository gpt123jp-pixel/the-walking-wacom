import {
  OcrDateLabel,
  OcrDateMismatchReason,
  OcrDateStatus,
  OcrDeviceType,
  OcrVerificationResult,
} from '../types/wacom';
import { getPreviousDateKey, releaseCanvas } from './scoring';

export const AI_DISCONNECTED_PREFIX = '⚠️ Mất kết nối AI';

function getCurrentClockInTz(timezone: string): { hour: number; minute: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone || 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    if (Number.isFinite(hour) && Number.isFinite(minute)) {
      return { hour, minute };
    }
  } catch {
    // Fallback to browser local clock
  }
  const now = new Date();
  return { hour: now.getHours(), minute: now.getMinutes() };
}

function parseClockTimeHHMM(raw?: string | null): { formatted: string; minutes: number } | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  if (!cleaned || cleaned === 'NULL' || cleaned === 'NONE' || cleaned === 'N/A') return null;
  const m = /^(\d{1,2})[:h.](\d{2})(?:\s*(AM|PM|SA|CH))?$/i.exec(cleaned);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  const meridiem = m[3]?.toUpperCase();
  if (!Number.isFinite(h) || !Number.isFinite(min) || min < 0 || min > 59) return null;
  if (meridiem) {
    if (h < 1 || h > 12) return null;
    if ((meridiem === 'PM' || meridiem === 'CH') && h < 12) h += 12;
    if ((meridiem === 'AM' || meridiem === 'SA') && h === 12) h = 0;
  } else if (h < 0 || h > 23) {
    return null;
  }
  return {
    formatted: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`,
    minutes: h * 60 + min,
  };
}

interface GeminiFetchResult {
  ok: boolean;
  status: number;
  retryable: boolean;
  errorDetail: string;
  data?: Partial<OcrVerificationResult>;
}

interface OcrLineRecord {
  raw: string;
  norm: string;
  y0: number;
  y1: number;
  height: number;
}

interface HeroCandidate {
  value: number;
  lineIndex: number;
  y0: number;
  height: number;
  hasStepLabel: boolean;
  hasSeparator: boolean;
}

// Module-level deduplication lock: guarantees strictly 1 network request per image payload
let inFlightScanKey: string | null = null;
let inFlightScanPromise: Promise<OcrVerificationResult> | null = null;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function stripDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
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

function formatIsoYmd(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() + 1 !== month ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function computeCalendarDiffDays(todayIso: string, targetIso: string): number | null {
  const tm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayIso.trim());
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(targetIso.trim());
  if (!tm || !dm) return null;
  const todayUtc = Date.UTC(Number(tm[1]), Number(tm[2]) - 1, Number(tm[3]));
  const targetUtc = Date.UTC(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]));
  if (!Number.isFinite(todayUtc) || !Number.isFinite(targetUtc)) return null;
  return Math.round((todayUtc - targetUtc) / 86_400_000);
}

function inferClosestYearIso(todayIso: string, month: number, day: number): string | null {
  const tm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayIso.trim());
  const todayYear = tm ? Number(tm[1]) : new Date().getFullYear();
  let bestIso: string | null = null;
  let bestAbsDiff = Infinity;
  let bestDiff = Infinity;
  for (const candidateYear of [todayYear - 1, todayYear, todayYear + 1]) {
    const iso = formatIsoYmd(candidateYear, month, day);
    if (!iso) continue;
    const diff = computeCalendarDiffDays(todayIso, iso);
    if (diff === null) continue;
    const absDiff = Math.abs(diff);
    if (absDiff < bestAbsDiff || (absDiff === bestAbsDiff && diff >= 0 && bestDiff < 0)) {
      bestAbsDiff = absDiff;
      bestDiff = diff;
      bestIso = iso;
    }
  }
  return bestIso;
}

function isDateRangeText(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const norm = stripDiacritics(raw).toLowerCase().replace(/\s+/g, ' ').trim();
  if (!norm) return false;
  if (/\d{1,2}\s*(?:th[gq9]|thang)\s*\d{1,2}\s*(?:[-–—~]|den|to)\s*\d{1,2}\s*(?:th[gq9]|thang)?\s*\d{0,2}/i.test(norm)) {
    return true;
  }
  if (/(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z.]*\s+\d{1,2}\s*[-–—~]\s*(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z.]*\s+)?\d{1,2}/i.test(norm)) {
    return true;
  }
  if (/\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z.]*\s*[-–—~]\s*\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z.]*/i.test(norm)) {
    return true;
  }
  if (/\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\s*(?:[-–—~]|den|to)\s*\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?/i.test(norm)) {
    return true;
  }
  if (/\b(tuan nay|tuan truoc|thang nay|thang truoc|7 ngay qua|30 ngay qua|this week|last week|this month|last month|last 7 days|past 7 days|weekly total|monthly total|trung binh ngay|daily average)\b/i.test(norm)) {
    return true;
  }
  return false;
}

function parseFlexibleDateToIso(raw: string | null | undefined, todayIso: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || /^(null|none|n\/a|unknown)$/i.test(trimmed)) return null;
  if (isDateRangeText(trimmed)) return null;

  const isoDirect = /\b(20\d{2})[/-](\d{1,2})[/-](\d{1,2})\b/.exec(trimmed);
  if (isoDirect) {
    return formatIsoYmd(Number(isoDirect[1]), Number(isoDirect[2]), Number(isoDirect[3]));
  }

  const norm = stripDiacritics(trimmed)
    .toLowerCase()
    .replace(/\d+[.,]\d+\s*(km|m|kcal|calo|cal|%)/g, ' ')
    .replace(/\d{1,3}[.,]\d{3}\s*\/\s*\d{1,3}[.,]\d{3}/g, ' ')
    .replace(/\b\d{3,6}\s*\/\s*\d{3,6}\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Vietnamese: "ngay 31 thg 12, 2026", "31 thg 12 2026", "31 thang 12 nam 2026", "31 thg 12"
  const viMatch = /(?:ngay\s*)?(\d{1,2})\s*(?:th[gq9]\.?|thang)\s*(\d{1,2})(?:[\s,./-]*(?:nam\s*)?(\d{4}))?/.exec(norm);
  if (viMatch) {
    const d = Number(viMatch[1]);
    const m = Number(viMatch[2]);
    const y = viMatch[3] ? Number(viMatch[3]) : null;
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      return y ? formatIsoYmd(y, m, d) : inferClosestYearIso(todayIso, m, d);
    }
  }

  // English: "Dec 31, 2026", "December 31 2026", "Dec 31"
  const enMonthFirst = /\b(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:[\s,]+(\d{4}))?\b/.exec(norm);
  if (enMonthFirst) {
    const m = EN_MONTH_MAP[enMonthFirst[1]];
    const d = Number(enMonthFirst[2]);
    const y = enMonthFirst[3] ? Number(enMonthFirst[3]) : null;
    if (m && d >= 1 && d <= 31) {
      return y ? formatIsoYmd(y, m, d) : inferClosestYearIso(todayIso, m, d);
    }
  }

  // English: "31 Dec 2026", "31 December, 2026", "31 Dec"
  const enDayFirst = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\.?(?:[\s,]+(\d{4}))?\b/.exec(norm);
  if (enDayFirst) {
    const d = Number(enDayFirst[1]);
    const m = EN_MONTH_MAP[enDayFirst[2]];
    const y = enDayFirst[3] ? Number(enDayFirst[3]) : null;
    if (m && d >= 1 && d <= 31) {
      return y ? formatIsoYmd(y, m, d) : inferClosestYearIso(todayIso, m, d);
    }
  }

  // Numeric DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, or DD/MM
  const numeric = /(?:^|[^0-9.])(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?(?=$|[^0-9.])/.exec(norm);
  if (numeric) {
    const a = Number(numeric[1]);
    const b = Number(numeric[2]);
    const rawYear = numeric[3] ? Number(numeric[3]) : null;
    const normYear = rawYear !== null ? (rawYear < 100 ? 2000 + rawYear : rawYear) : null;
    if (a >= 1 && a <= 31 && b >= 1 && b <= 31 && (a <= 12 || b <= 12)) {
      const asDM = normYear ? formatIsoYmd(normYear, b, a) : inferClosestYearIso(todayIso, b, a);
      const asMD = normYear ? formatIsoYmd(normYear, a, b) : inferClosestYearIso(todayIso, a, b);
      if (asDM && asMD) {
        const diffDM = computeCalendarDiffDays(todayIso, asDM);
        const diffMD = computeCalendarDiffDays(todayIso, asMD);
        if (diffDM === 0 || diffDM === 1) return asDM;
        if (diffMD === 0 || diffMD === 1) return asMD;
        return asDM;
      }
      return asDM || asMD;
    }
  }

  return null;
}

function computePayloadFingerprint(imageDataUrl: string, todayDate: string): string {
  const len = imageDataUrl.length;
  const head = imageDataUrl.slice(0, 64);
  const mid = imageDataUrl.slice(Math.floor(len / 2), Math.floor(len / 2) + 48);
  const tail = imageDataUrl.slice(-48);
  return `${todayDate}:${len}:${head}:${mid}:${tail}`;
}

function formatHttpErrorDetail(status: number, rawBodyText: string): string {
  let serverError = '';
  let serverCode = '';
  try {
    const parsed = JSON.parse(rawBodyText) as { error?: unknown; code?: unknown; message?: unknown };
    if (typeof parsed.error === 'string') serverError = parsed.error.trim();
    else if (typeof parsed.message === 'string') serverError = parsed.message.trim();
    if (typeof parsed.code === 'string') serverCode = parsed.code.trim().toUpperCase();
  } catch {
    serverError = rawBodyText.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  const combinedUpper = `${serverCode} ${serverError}`.toUpperCase();

  if (
    serverCode === 'MISSING_API_KEY' ||
    combinedUpper.includes('GEMINI_API_KEY') ||
    combinedUpper.includes('MISSING API KEY')
  ) {
    return `Lỗi ${status || 500}: Thiếu GEMINI_API_KEY trên Vercel`;
  }
  if (status === 413 || combinedUpper.includes('PAYLOAD_TOO_LARGE') || combinedUpper.includes('TOO LARGE')) {
    return 'Lỗi 413: Ảnh vượt giới hạn dung lượng';
  }
  if (
    status === 429 ||
    combinedUpper.includes('RATE_LIMITED') ||
    combinedUpper.includes('RESOURCE_EXHAUSTED') ||
    combinedUpper.includes('QUOTA')
  ) {
    return 'Lỗi 429: Quá tải lượt gọi';
  }
  if (
    status === 403 ||
    status === 401 ||
    serverCode === 'INVALID_API_KEY' ||
    combinedUpper.includes('API_KEY_INVALID')
  ) {
    return `Lỗi ${status}: API Key không hợp lệ`;
  }
  if (status === 404) {
    if (serverCode === 'MODEL_NOT_FOUND') {
      return 'Lỗi 404: Model AI không khả dụng';
    }
    return 'Lỗi 404: Không tìm thấy API /api/ocr/verify-steps';
  }
  if (status === 503 || combinedUpper.includes('UNAVAILABLE')) {
    return 'Lỗi 503: Máy chủ AI đang quá tải';
  }
  if (status === 502 || status === 504) {
    return `Lỗi ${status}: Máy chủ AI phản hồi quá chậm`;
  }

  const shortReason = serverError ? serverError.slice(0, 68) : 'Lỗi máy chủ xử lý AI';
  return `Lỗi ${status || 500}: ${shortReason}`;
}

async function callGeminiOcrOnce(params: {
  imageDataUrl: string;
  todayDate: string;
  timezone: string;
  uploadHour: number;
  uploadMinute: number;
}): Promise<GeminiFetchResult> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 9500);
  try {
    const res = await fetch('/api/ocr/verify-steps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageDataUrl: params.imageDataUrl,
        todayDate: params.todayDate,
        timezone: params.timezone,
        uploadHour: params.uploadHour,
        uploadMinute: params.uploadMinute,
      }),
      signal: controller.signal,
    });
    window.clearTimeout(timeoutId);

    const rawText = await res.text();
    if (!res.ok) {
      const errorDetail = formatHttpErrorDetail(res.status, rawText);
      const retryable = res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504;
      return { ok: false, status: res.status, retryable, errorDetail };
    }

    try {
      const data = JSON.parse(rawText) as Partial<OcrVerificationResult>;
      return { ok: true, status: res.status, retryable: false, errorDetail: '', data };
    } catch {
      return {
        ok: false,
        status: 502,
        retryable: true,
        errorDetail: 'Lỗi 502: Phản hồi AI không hợp lệ',
      };
    }
  } catch (err) {
    window.clearTimeout(timeoutId);
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      retryable: true,
      errorDetail: isAbort
        ? 'Lỗi Timeout: AI phản hồi quá lâu'
        : 'Lỗi mạng: Không kết nối được máy chủ AI',
    };
  }
}

/**
 * Preprocess dark-mode fitness app screenshots (e.g., Garmin Connect / Samsung Health dark theme)
 * by inverting luminance & boosting contrast on an offscreen canvas so Tesseract reads white-on-black
 * digits like "6.517", "5.891", and "4.700" cleanly.
 */
function preprocessForLocalAppOcr(
  imageDataUrl: string
): Promise<{ canvasDataUrl: string; width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve({ canvasDataUrl: imageDataUrl, width: 0, height: 0 });
    img.onload = () => {
      const maxW = 1024;
      const scale = img.width > maxW ? maxW / img.width : 1;
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      try {
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ canvasDataUrl: imageDataUrl, width: w, height: h });
          return;
        }

        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const pixels = imageData.data;

        let lumaSum = 0;
        const sampleStep = 16;
        let sampleCount = 0;
        for (let i = 0; i < pixels.length; i += sampleStep) {
          lumaSum += 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
          sampleCount += 1;
        }
        const avgLuma = sampleCount > 0 ? lumaSum / sampleCount : 128;
        const isDarkTheme = avgLuma < 115;

        for (let i = 0; i < pixels.length; i += 4) {
          let gray = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
          if (isDarkTheme) gray = 255 - gray;
          gray = Math.max(0, Math.min(255, (gray - 128) * 1.4 + 128));
          pixels[i] = gray;
          pixels[i + 1] = gray;
          pixels[i + 2] = gray;
        }
        ctx.putImageData(imageData, 0, 0);

        resolve({
          canvasDataUrl: canvas.toDataURL('image/png'),
          width: w,
          height: h,
        });
      } finally {
        releaseCanvas(canvas);
      }
    };
    img.src = imageDataUrl;
  });
}

/**
 * Normalize spaced thousand separators produced by Tesseract on bold white app fonts
 * (e.g. "6 . 517" or "6, 517" -> "6.517", standalone "6 517" -> "6.517").
 */
function normalizeThousandSpacing(line: string): string {
  const tightened = line.replace(/(\d{1,2})\s*([.,])\s*(\d{3})(?=$|[^\d])/g, '$1$2$3');
  if (/^[^\da-z]*\d{1,2}\s+\d{3}[^\da-z]*$/i.test(tightened)) {
    return tightened.replace(/(\d{1,2})\s+(\d{3})/, '$1.$2');
  }
  return tightened;
}

function parseStepIntegerToken(raw: string): number | null {
  const cleaned = raw.trim();
  // Formatted thousands: 6.517, 5,891, 12.450, 100.000
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(cleaned)) {
    const val = parseInt(cleaned.replace(/[.,]/g, ''), 10);
    return val >= 100 && val <= 100000 ? val : null;
  }
  // Plain 3-6 digit integer: 520, 3621, 12450
  if (/^\d{3,6}$/.test(cleaned)) {
    const val = parseInt(cleaned, 10);
    return val >= 100 && val <= 100000 ? val : null;
  }
  return null;
}

/**
 * Classify Phone Health App Screenshot (Case A) vs Physical Watch Photo (Case B).
 * - Phone health app screenshots (Garmin Connect, Samsung Health, Apple Health, Mi Fitness,
 *   Huawei Health, Zepp, Strava, Google Fit) carry rich app UI labels and tall portrait ratios.
 * - Physical smartwatch/fitness-band photos (GARMIN bezel, VO2, stacked watch clock, square/camera ratio)
 *   are strictly blocked from local OCR so hours/dates are never concatenated into fake steps.
 */
function classifyLocalScreenshotType(
  normalizedLower: string,
  aspectRatioHOverW: number
): 'app_screenshot' | 'watch_photo' {
  const strongAppPhrases = [
    'muc tieu hang ngay',
    'muc tieu',
    'dong thoi gian',
    'diem noi bat',
    'daily goal',
    'daily timeline',
    'garmin connect',
    'samsung health',
    'apple health',
    'mi fitness',
    'huawei health',
    'google fit',
    'trung binh',
    'khoang cach',
    '% goal',
    '% target',
    'highlights',
    'steps today',
    '1d 7ng',
    '7ng 4t',
    '4t 1n',
  ];

  const hasStrongAppUi =
    strongAppPhrases.some((phrase) => normalizedLower.includes(phrase)) ||
    /\d{1,3}\s*%\s*m[uo]c\s*ti/.test(normalizedLower);

  if (hasStrongAppUi) {
    return 'app_screenshot';
  }

  // Case B — Physical watch face / bezel markers without mobile app chrome
  const hasWatchHardwareMarkers =
    /\b(vo2|forerunner|fenix|instinct|coros|amazfit|epix)\b/.test(normalizedLower) ||
    (/\bgarmin\b/.test(normalizedLower) && !normalizedLower.includes('connect'));

  if (hasWatchHardwareMarkers) {
    return 'watch_photo';
  }

  // Camera photos of watches are usually square/4:3/landscape (< 1.35)
  if (aspectRatioHOverW > 0 && aspectRatioHOverW < 1.32) {
    return 'watch_photo';
  }

  const secondaryMarkers = [
    'hom nay',
    'today',
    'calo',
    'calories',
    'kcal',
    'buoc',
    'steps',
    'tong',
    'total',
    'distance',
    'goal',
    'target',
    'km',
    'phut',
  ];

  let hitCount = 0;
  for (const marker of secondaryMarkers) {
    const re = new RegExp(`(?:^|[^a-z])${marker.replace(/\s+/g, '\\s+')}(?:$|[^a-z])`, 'i');
    if (re.test(normalizedLower)) hitCount += 1;
  }
  // Also count Tesseract Vietnamese-in-eng variants of "Hôm nay" ("hém nay", "h6m nay")
  if (/\bh[o0e6au]m\s+nay\b/.test(normalizedLower) && !normalizedLower.includes('hom nay')) {
    hitCount += 1;
  }

  if (aspectRatioHOverW >= 1.35 && hitCount >= 2) {
    return 'app_screenshot';
  }
  if (hitCount >= 3) {
    return 'app_screenshot';
  }

  return 'watch_photo';
}

/**
 * Local Rule 3: Match multi-day ranges, explicit calendar dates (Vietnamese/English/ISO/numeric),
 * or relative "Hôm nay"/"Today"/"Hôm qua"/"Yesterday" against todayDate (Asia/Ho_Chi_Minh).
 * Explicit calendar dates always take precedence over generic "Hôm nay" so Month-tab screenshots
 * like "ngày 31 thg 12, 2026" are never misclassified as today.
 */
function detectDateFromAppText(
  normalizedLower: string,
  todayDate: string
): {
  detectedDateText: string;
  dateStatus: OcrDateStatus;
  dateLabel: OcrDateLabel;
  specificDate: string | null;
  dateDiffDays: number | null;
  mismatchReason?: OcrDateMismatchReason;
  targetLogDate?: string;
  matchedDay?: 'today' | 'yesterday';
} {
  const yesterdayDate = getPreviousDateKey(todayDate);

  // 1. Multi-day range detection (Week / Month summary screens)
  if (isDateRangeText(normalizedLower)) {
    return {
      detectedDateText: 'Khoảng nhiều ngày',
      dateStatus: 'MISMATCH',
      dateLabel: 'RANGE',
      specificDate: null,
      dateDiffDays: null,
      mismatchReason: 'RANGE',
    };
  }

  // 2. Explicit calendar date detection (takes precedence over relative text)
  const parsedExplicitIso = parseFlexibleDateToIso(normalizedLower, todayDate);
  if (parsedExplicitIso) {
    const diffDays = computeCalendarDiffDays(todayDate, parsedExplicitIso);
    const [y, m, d] = parsedExplicitIso.split('-');
    const displayDMY = `${d}/${m}/${y}`;
    if (diffDays === 0) {
      return {
        detectedDateText: displayDMY,
        dateStatus: 'MATCH',
        dateLabel: 'SPECIFIC_DATE',
        specificDate: parsedExplicitIso,
        dateDiffDays: 0,
        matchedDay: 'today',
        targetLogDate: todayDate,
      };
    }
    if (diffDays === 1) {
      return {
        detectedDateText: displayDMY,
        dateStatus: 'MATCH',
        dateLabel: 'SPECIFIC_DATE',
        specificDate: parsedExplicitIso,
        dateDiffDays: 1,
        matchedDay: 'yesterday',
        targetLogDate: yesterdayDate,
      };
    }
    if (diffDays !== null && diffDays >= 2) {
      return {
        detectedDateText: displayDMY,
        dateStatus: 'MISMATCH',
        dateLabel: 'SPECIFIC_DATE',
        specificDate: parsedExplicitIso,
        dateDiffDays: diffDays,
        mismatchReason: 'OLD_DATE',
      };
    }
    if (diffDays !== null && diffDays < 0) {
      return {
        detectedDateText: displayDMY,
        dateStatus: 'MISMATCH',
        dateLabel: 'SPECIFIC_DATE',
        specificDate: parsedExplicitIso,
        dateDiffDays: diffDays,
        mismatchReason: 'FUTURE_DATE',
      };
    }
  }

  // 3. Relative "Hôm qua" / "Yesterday" -> VALID 1-day backfill
  if (/\b(h[o0e6au]m\s+qua|yesterday)\b/.test(normalizedLower)) {
    const isYesterdayEn =
      /\byesterday\b/.test(normalizedLower) && !/\bh[o0e6au]m\s+qua\b/.test(normalizedLower);
    return {
      detectedDateText: isYesterdayEn ? 'Yesterday' : 'Hôm qua',
      dateStatus: 'MATCH',
      dateLabel: 'YESTERDAY',
      specificDate: yesterdayDate,
      dateDiffDays: 1,
      matchedDay: 'yesterday',
      targetLogDate: yesterdayDate,
    };
  }

  // 4. Relative "Hôm nay" / "Today" (only when no explicit calendar date was found)
  if (/\b(h[o0e6au]m\s+nay|today)\b/.test(normalizedLower)) {
    const isTodayEn = /\btoday\b/.test(normalizedLower) && !/\bh[o0e6au]m\s+nay\b/.test(normalizedLower);
    return {
      detectedDateText: isTodayEn ? 'Today' : 'Hôm nay',
      dateStatus: 'MATCH',
      dateLabel: 'TODAY',
      specificDate: todayDate,
      dateDiffDays: 0,
      matchedDay: 'today',
      targetLogDate: todayDate,
    };
  }

  return {
    detectedDateText: '',
    dateStatus: 'UNREADABLE',
    dateLabel: 'UNKNOWN',
    specificDate: null,
    dateDiffDays: null,
  };
}

/**
 * Local Rules 1 & 2 for Phone Health App Screenshots:
 * - Strictly excludes noise numbers (km, m, calo, kcal, phút, %, clocks, dates, /10.000 denominators,
 *   "Còn ... bước", "mục tiêu", "trung bình", "7 ngày qua", chart axis ticks).
 * - Handles vertically stacked ring pairs (Garmin Connect, Huawei Health, Zepp) using bounding-box
 *   vertical order + font height + bidirectional "% mục tiêu" cross-validation so e.g. 6.517 (top)
 *   is ALWAYS chosen over 4.700 (bottom suggested goal).
 */
function extractStepsFromAppLines(lines: OcrLineRecord[], imgHeight: number): number | null {
  const isExcludedLine = (line: string): boolean =>
    /\b(trung binh|average|avg|7 ngay|last 7|per day|mot ngay trong|truoc do|previous|diem noi bat|highlights|con\s+\d|con lai|remaining)\b/.test(
      line
    );

  // Exclude top phone status bar (clock, battery %, signal icons in top ~5.5% of screen)
  const contentLines = lines.filter((line, idx) => {
    if (imgHeight > 0 && line.y1 > 0 && line.y1 < imgHeight * 0.055) return false;
    if (idx === 0 && /\b\d{1,2}:\d{2}\b/.test(line.norm)) return false;
    return true;
  });

  // 1. Fraction pattern: "4.060/10.000" or "5.662 / 10.000" -> ALWAYS take ONLY numerator BEFORE "/"
  for (const line of contentLines) {
    if (isExcludedLine(line.norm)) continue;
    const normalizedLine = normalizeThousandSpacing(line.norm);
    const fracMatch = /(\d{1,3}(?:[.,]\d{3})+|\d{3,6})\s*\/\s*(\d{1,3}(?:[.,]\d{3})+|\d{3,6})/.exec(
      normalizedLine
    );
    if (fracMatch) {
      const numerator = parseStepIntegerToken(fracMatch[1]);
      if (numerator !== null) return numerator;
    }
  }

  // 2. Apple Health "TỔNG" / "TOTAL" hero number (strictly ignoring Highlights/averages)
  for (let i = 0; i < contentLines.length; i += 1) {
    if (/\b(tong|total)\b/.test(contentLines[i].norm) && !isExcludedLine(contentLines[i].norm)) {
      for (let j = i; j <= Math.min(i + 2, contentLines.length - 1); j += 1) {
        if (isExcludedLine(contentLines[j].norm)) break;
        const cleaned = normalizeThousandSpacing(contentLines[j].norm)
          .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
          .replace(/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/g, ' ');
        const matches = cleaned.match(/\d{1,3}(?:[.,]\d{3})+|\b\d{3,6}\b/g) || [];
        for (const token of matches) {
          const val = parseStepIntegerToken(token);
          if (val !== null) return val;
        }
      }
    }
  }

  // Extract optional goal completion percentage (e.g. "138% mục tiêu", "129% mục tiêu", "138% goal")
  // Accepts both explicit keyword match AND standalone "%" in the middle hero band (away from status bar)
  let goalPercent: number | null = null;
  for (const line of contentLines) {
    const explicitPct = /(\d{1,3})\s*%\s*(?:m[uo]c\s*ti|goal|target)/.exec(line.norm);
    if (explicitPct) {
      const pct = Number(explicitPct[1]);
      if (pct >= 1 && pct <= 999) {
        goalPercent = pct;
        break;
      }
    }
  }
  if (goalPercent === null) {
    for (const line of contentLines) {
      const inHeroBand = imgHeight <= 0 || (line.y0 >= imgHeight * 0.12 && line.y0 <= imgHeight * 0.68);
      if (!inHeroBand) continue;
      if (/\b(dong thoi gian|daily timeline|diem noi bat|highlights)\b/.test(line.norm)) break;
      const standalonePct = /\b(\d{2,3})\s*%/.exec(line.norm);
      if (standalonePct) {
        const pct = Number(standalonePct[1]);
        if (pct >= 5 && pct <= 999) {
          goalPercent = pct;
          break;
        }
      }
    }
  }

  // 3. Collect clean standalone hero candidates in upper section before timeline/highlights
  const heroCandidates: HeroCandidate[] = [];

  for (let i = 0; i < contentLines.length; i += 1) {
    const lineObj = contentLines[i];
    const line = lineObj.norm;
    if (isExcludedLine(line)) continue;
    if (/\b(dong thoi gian|daily timeline|diem noi bat|highlights|lich su|history)\b/.test(line)) {
      break;
    }

    const nextLine = contentLines[i + 1]?.norm || '';
    const prevLine = contentLines[i - 1]?.norm || '';

    // Exclude metrics row sitting directly above "Khoảng cách | Calo" (e.g. "4,0 km  1.232")
    if (/\b(calo|calories|kcal|khoang cach|distance)\b/.test(nextLine)) continue;
    if (/\b(calo|calories|kcal|khoang cach|distance|km|phut|min|bpm)\b/.test(line)) continue;
    // Exclude sub-session lines right after minutes ("17 phút" / "520 bước")
    if (/\b(phut|min)\b/.test(prevLine) && /\b(buoc|steps)\b/.test(line)) continue;
    // Exclude explicit goal / target lines ("Mục tiêu: 10.000", "Target 8.000", "138% mục tiêu")
    if (/\b(m[uo]c\s*ti\w*|goal|target)\b/.test(line)) continue;

    // Strip times (18:58), dates (10/12, 10-12), percentages (138%), chart ticks (6k, 4,5k), units
    const normalizedLine = normalizeThousandSpacing(line);
    const sanitized = normalizedLine
      .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
      .replace(/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/g, ' ')
      .replace(/\d+(?:[.,]\d+)?\s*(?:%|k\b|km\b|m\b|kcal\b|calo\b|cal\b|phut\b|min\b|bpm\b)/g, ' ')
      // Strip any stray "/10.000" denominator fragment
      .replace(/\/\s*\d{1,3}(?:[.,]\d{3})+|\s*\/\s*\d{3,6}/g, ' ');

    const hasStepLabel =
      /\b(buoc|steps)\b/.test(line) && !/\b(m[uo]c\s*ti\w*|goal|target|con|remaining)\b/.test(line);
    const tokens = sanitized.match(/\d{1,3}(?:[.,]\d{3})+|\b\d{3,6}\b/g) || [];

    for (const token of tokens) {
      const val = parseStepIntegerToken(token);
      if (val !== null) {
        // Ignore bare calendar years standing alone (2020..2035)
        if (val >= 2020 && val <= 2035 && !/[.,]/.test(token)) continue;
        heroCandidates.push({
          value: val,
          lineIndex: i,
          y0: lineObj.y0,
          height: lineObj.height,
          hasStepLabel,
          hasSeparator: /[.,]/.test(token),
        });
      }
    }
  }

  if (heroCandidates.length === 0) return null;
  if (heroCandidates.length === 1) return heroCandidates[0].value;

  // Sort strictly top-to-bottom by visual Y coordinate so stacked ring numbers are always ordered [top, bottom]
  const sorted = [...heroCandidates].sort((a, b) => a.y0 - b.y0 || a.lineIndex - b.lineIndex);

  // Rule 2A: Bidirectional "% mục tiêu" cross-validation (e.g. 6.517 / 4.700 ≈ 138%, 5.891 / 4.560 ≈ 129%)
  if (goalPercent !== null && goalPercent > 0) {
    const pool = sorted.slice(0, 5);
    let bestMatchValue: number | null = null;
    let bestError = Infinity;

    for (let i = 0; i < pool.length; i += 1) {
      for (let j = i + 1; j < pool.length; j += 1) {
        const top = pool[i];
        const bottom = pool[j];
        if (top.value === bottom.value) continue;

        // Check top as actual, bottom as goal
        if (bottom.value > 0) {
          const errTop = Math.abs((top.value / bottom.value) * 100 - goalPercent);
          if (errTop <= 7 && errTop < bestError) {
            bestError = errTop;
            bestMatchValue = top.value;
          }
        }
        // Also check reverse (in case OCR reordered lines or goal was above): bottom as actual, top as goal
        if (top.value > 0) {
          const errBottom = Math.abs((bottom.value / top.value) * 100 - goalPercent);
          if (errBottom <= 7 && errBottom < bestError) {
            bestError = errBottom;
            bestMatchValue = bottom.value;
          }
        }
      }
    }

    if (bestMatchValue !== null) {
      return bestMatchValue;
    }
  }

  // Rule 2B: Vertically stacked progress-ring pair (Garmin Connect / Huawei Health / Zepp)
  // Top hero number (6.517) sits directly above smaller suggested goal (4.700) in larger font.
  const first = sorted[0];
  const second = sorted[1];
  const areStackedPair =
    !first.hasStepLabel &&
    !second.hasStepLabel &&
    (second.lineIndex - first.lineIndex <= 2 ||
      (imgHeight > 0 && Math.abs(second.y0 - first.y0) <= imgHeight * 0.18));

  if (areStackedPair) {
    // If goalPercent >= 100% is visible, actual steps MUST be >= goal
    if (goalPercent !== null && goalPercent >= 100) {
      return Math.max(first.value, second.value);
    }
    // Prefer the visually larger font (hero number inside progress ring is significantly taller than grey goal)
    if (first.height > 0 && second.height > 0) {
      if (first.height >= second.height * 1.15) return first.value;
      if (second.height >= first.height * 1.15) return second.value;
    }
    // Otherwise ALWAYS pick the top/larger hero number (never the smaller suggested goal below)
    if (first.value >= second.value) return first.value;
    return first.value;
  }

  // Explicit step-labeled candidate ("3.387 bước") if not a stacked ring
  const labeled = sorted.find((c) => c.hasStepLabel);
  if (labeled) return labeled.value;

  // Fallback: pick tallest hero number if one clearly dominates visually, otherwise topmost candidate
  const tallest = sorted.reduce((best, cur) => (cur.height > best.height ? cur : best), sorted[0]);
  if (tallest.height > 0 && tallest.height >= sorted[0].height * 1.25) {
    return tallest.value;
  }
  return sorted[0].value;
}

/**
 * Smart local OCR fallback (Tesseract.js):
 * - Case A (Phone Health App Screenshots): runs strict 3-rule local parser & GMT+7 today-date matcher.
 * - Case B (Physical Sports Watch Photos): locked (returns null) so clock/date digits are never merged.
 */
async function runLocalAppScreenshotOcr(params: {
  imageDataUrl: string;
  todayDate: string;
}): Promise<{ result: OcrVerificationResult | null; classifiedAs: OcrDeviceType }> {
  try {
    const { canvasDataUrl, width, height } = await preprocessForLocalAppOcr(params.imageDataUrl);
    const aspectRatioHOverW = width > 0 ? height / width : 1;

    const Tesseract = await import('tesseract.js');
    const ocrOutput = await Tesseract.recognize(canvasDataUrl, 'eng');
    const rawText = ocrOutput?.data?.text || '';
    if (!rawText.trim()) {
      return { result: null, classifiedAs: aspectRatioHOverW < 1.32 ? 'watch_photo' : 'app_screenshot' };
    }

    const normalizedLower = stripDiacritics(rawText).toLowerCase();
    const deviceClass = classifyLocalScreenshotType(normalizedLower, aspectRatioHOverW);
    if (deviceClass === 'watch_photo') {
      return { result: null, classifiedAs: 'watch_photo' };
    }

    // Build structured lines with bounding boxes when Tesseract provides them
    const tesseractLines = (
      ocrOutput?.data as unknown as {
        lines?: Array<{ text?: string; bbox?: { x0: number; y0: number; x1: number; y1: number } }>;
      }
    )?.lines;

    let structuredLines: OcrLineRecord[] = [];
    if (Array.isArray(tesseractLines) && tesseractLines.length > 0) {
      structuredLines = tesseractLines
        .map((l) => {
          const text = (l.text || '').trim();
          const y0 = l.bbox?.y0 ?? 0;
          const y1 = l.bbox?.y1 ?? 0;
          return {
            raw: text,
            norm: stripDiacritics(text).toLowerCase(),
            y0,
            y1,
            height: Math.max(0, y1 - y0),
          };
        })
        .filter((l) => Boolean(l.raw));
    }

    if (structuredLines.length === 0) {
      structuredLines = rawText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((text, idx) => ({
          raw: text,
          norm: stripDiacritics(text).toLowerCase(),
          y0: idx * 40,
          y1: idx * 40 + 30,
          height: 0,
        }));
    }

    const steps = extractStepsFromAppLines(structuredLines, height);
    if (steps === null || steps <= 0) {
      return { result: null, classifiedAs: 'app_screenshot' };
    }

    const {
      detectedDateText,
      dateStatus,
      dateLabel,
      specificDate,
      dateDiffDays,
      mismatchReason,
      targetLogDate,
      matchedDay,
    } = detectDateFromAppText(normalizedLower, params.todayDate);

    return {
      classifiedAs: 'app_screenshot',
      result: {
        deviceType: 'app_screenshot',
        steps,
        detectedDateText,
        dateStatus,
        dateLabel,
        specificDate,
        dateDiffDays,
        ...(mismatchReason ? { mismatchReason } : {}),
        ...(targetLogDate ? { targetLogDate } : {}),
        ...(matchedDay ? { matchedDay } : {}),
        confidence: 0.8,
        source: 'tesseract',
        aiUnavailable: false,
      },
    };
  } catch (err) {
    console.warn('[OCR Local App Fallback] Failed:', err);
    return { result: null, classifiedAs: 'watch_photo' };
  }
}

function parseGeminiOcrData(
  data: Partial<OcrVerificationResult>,
  todayDate: string,
  uploadMinutes: number
): OcrVerificationResult {
  const yesterdayDate = getPreviousDateKey(todayDate);
  const deviceType: OcrDeviceType =
    data.deviceType === 'watch_photo' || data.deviceType === 'app_screenshot'
      ? data.deviceType
      : 'app_screenshot';

  const steps =
    typeof data.steps === 'number' && Number.isFinite(data.steps) && data.steps > 0
      ? Math.round(data.steps)
      : null;

  const detectedDateText =
    typeof data.detectedDateText === 'string' ? data.detectedDateText.trim() : '';

  const rawDateLabel: OcrDateLabel =
    data.dateLabel === 'TODAY' ||
    data.dateLabel === 'YESTERDAY' ||
    data.dateLabel === 'SPECIFIC_DATE' ||
    data.dateLabel === 'RANGE' ||
    data.dateLabel === 'UNKNOWN'
      ? data.dateLabel
      : 'UNKNOWN';

  const rawSpecificDate =
    typeof data.specificDate === 'string' && data.specificDate.trim()
      ? data.specificDate.trim()
      : null;

  const parsedStatusBarClock = parseClockTimeHHMM(data.screenshotTime);
  const screenshotTime = parsedStatusBarClock ? parsedStatusBarClock.formatted : null;

  const confidence =
    typeof data.confidence === 'number' && Number.isFinite(data.confidence)
      ? Math.max(0, Math.min(1, data.confidence))
      : 0.9;

  let dateLabel: OcrDateLabel = rawDateLabel;
  let dateStatus: OcrDateStatus = 'UNREADABLE';
  let specificDate: string | null = null;
  let dateDiffDays: number | null = null;
  let mismatchReason: OcrDateMismatchReason | undefined;
  let matchedDay: 'today' | 'yesterday' | undefined;
  let targetLogDate: string | undefined;
  let inferredYesterdayFromClock = false;

  const normDate = stripDiacritics(detectedDateText).toLowerCase();

  // Priority 1: Multi-day RANGE (Week / Month / multi-day span) -> STRICT MISMATCH (lock submit)
  if (
    rawDateLabel === 'RANGE' ||
    data.mismatchReason === 'RANGE' ||
    isDateRangeText(detectedDateText) ||
    isDateRangeText(rawSpecificDate)
  ) {
    dateLabel = 'RANGE';
    dateStatus = 'MISMATCH';
    mismatchReason = 'RANGE';
  } else {
    // Priority 2: Explicit calendar date (specificDate OR detectedDateText) evaluated by exact diffDays
    const parsedSpecificIso =
      parseFlexibleDateToIso(rawSpecificDate, todayDate) ||
      parseFlexibleDateToIso(detectedDateText, todayDate);

    if (parsedSpecificIso) {
      dateLabel = 'SPECIFIC_DATE';
      specificDate = parsedSpecificIso;
      dateDiffDays = computeCalendarDiffDays(todayDate, parsedSpecificIso);
      if (dateDiffDays === 0) {
        dateStatus = 'MATCH';
        matchedDay = 'today';
        targetLogDate = todayDate;
      } else if (dateDiffDays === 1) {
        dateStatus = 'MATCH';
        matchedDay = 'yesterday';
        targetLogDate = yesterdayDate;
      } else if (dateDiffDays !== null && dateDiffDays >= 2) {
        dateStatus = 'MISMATCH';
        mismatchReason = 'OLD_DATE';
      } else if (dateDiffDays !== null && dateDiffDays < 0) {
        dateStatus = 'MISMATCH';
        mismatchReason = 'FUTURE_DATE';
      } else {
        dateStatus = 'UNREADABLE';
      }
    } else if (
      // Priority 3: Relative "Hôm qua" / "Yesterday"
      rawDateLabel === 'YESTERDAY' ||
      /\b(hom qua|yesterday)\b/.test(normDate) ||
      detectedDateText.includes('昨日') ||
      detectedDateText.includes('昨天')
    ) {
      dateLabel = 'YESTERDAY';
      dateStatus = 'MATCH';
      matchedDay = 'yesterday';
      targetLogDate = yesterdayDate;
      specificDate = yesterdayDate;
      dateDiffDays = 1;
    } else if (
      // Priority 4: Relative "Hôm nay" / "Today" (ONLY when no explicit calendar date exists)
      rawDateLabel === 'TODAY' ||
      /\b(hom nay|today)\b/.test(normDate) ||
      detectedDateText.includes('今日') ||
      detectedDateText.includes('今天')
    ) {
      dateLabel = 'TODAY';
      const isYesterdayByClock =
        Boolean(data.inferredYesterdayFromClock) ||
        Boolean(parsedStatusBarClock && parsedStatusBarClock.minutes > uploadMinutes + 5);
      if (isYesterdayByClock) {
        dateStatus = 'MATCH';
        matchedDay = 'yesterday';
        targetLogDate = yesterdayDate;
        specificDate = yesterdayDate;
        dateDiffDays = 1;
        inferredYesterdayFromClock = true;
      } else {
        dateStatus = 'MATCH';
        matchedDay = 'today';
        targetLogDate = todayDate;
        specificDate = todayDate;
        dateDiffDays = 0;
      }
    } else if (data.dateStatus === 'MISMATCH') {
      // Priority 5: Preserve explicit server MISMATCH even if date string couldn't be parsed locally
      dateStatus = 'MISMATCH';
      mismatchReason = data.mismatchReason ?? 'OTHER';
      if (typeof data.dateDiffDays === 'number' && Number.isFinite(data.dateDiffDays)) {
        dateDiffDays = data.dateDiffDays;
      }
    } else {
      // Priority 6: Safe fallback for UNKNOWN — NEVER silently default to TODAY / MATCH!
      dateLabel = 'UNKNOWN';
      dateStatus = 'UNREADABLE';
      specificDate = null;
      dateDiffDays = null;
    }
  }

  return {
    deviceType,
    steps,
    detectedDateText,
    dateStatus,
    dateLabel,
    specificDate,
    dateDiffDays,
    ...(mismatchReason ? { mismatchReason } : {}),
    screenshotTime,
    inferredYesterdayFromClock,
    ...(targetLogDate ? { targetLogDate } : {}),
    ...(dateStatus === 'MATCH' && matchedDay ? { matchedDay } : {}),
    confidence,
    source: 'gemini',
    aiUnavailable: false,
  };
}

async function callGeminiWithFastRetry(params: {
  imageDataUrl: string;
  todayDate: string;
  timezone: string;
  uploadHour: number;
  uploadMinute: number;
}): Promise<GeminiFetchResult> {
  const firstAttempt = await callGeminiOcrOnce(params);
  if (firstAttempt.ok || !firstAttempt.retryable) {
    return firstAttempt;
  }
  // At most 1 quick retry after 350ms on transient gateway/network glitch
  await sleep(350);
  return callGeminiOcrOnce(params);
}

async function executeVerificationFlow(params: {
  imageDataUrl: string;
  todayDate: string;
  timezone: string;
  onStatusChange?: (statusText: string) => void;
}): Promise<OcrVerificationResult> {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const uploadClock = getCurrentClockInTz(params.timezone || 'Asia/Ho_Chi_Minh');
  const uploadMinutes = uploadClock.hour * 60 + uploadClock.minute;

  let lastErrorDetail = 'Lỗi mạng: Thiết bị đang ngoại tuyến';

  if (isOnline) {
    // Strictly 1 scan pass per selected image (no slow automatic Pass-2 Center Crop cascade)
    const attemptResult = await callGeminiWithFastRetry({
      ...params,
      uploadHour: uploadClock.hour,
      uploadMinute: uploadClock.minute,
    });

    if (attemptResult.ok && attemptResult.data) {
      return parseGeminiOcrData(attemptResult.data, params.todayDate, uploadMinutes);
    }

    lastErrorDetail = attemptResult.errorDetail || 'Lỗi không xác định từ máy chủ AI';
  }

  // Gemini API unavailable after fast server failover:
  // - Case A: Phone fitness app screenshots -> smart local Tesseract OCR fallback
  // - Case B: Physical watch photos -> locked (aiUnavailable=true) with "🔄 Thử quét AI lại" button
  const { result: localAppResult, classifiedAs } = await runLocalAppScreenshotOcr({
    imageDataUrl: params.imageDataUrl,
    todayDate: params.todayDate,
  });

  if (localAppResult && localAppResult.steps && localAppResult.steps > 0) {
    return {
      ...localAppResult,
      fallbackNotice: `Gemini AI tạm bận (${lastErrorDetail}) — đã tự động đọc cục bộ từ ảnh app điện thoại`,
    };
  }

  return {
    deviceType: classifiedAs,
    steps: null,
    detectedDateText: '',
    dateStatus: 'UNREADABLE',
    confidence: 0,
    source: 'gemini',
    aiUnavailable: true,
    errorMessage: `${AI_DISCONNECTED_PREFIX} (${lastErrorDetail})`,
  };
}

/**
 * Primary Gemini Vision OCR via `/api/ocr/verify-steps`:
 * - Guarantees strictly 1 scan pass per selected image via in-flight deduplication (no slow Pass-2 crop loop).
 * - Server rotates all 3 API keys with ultra-fast `gemini-2.5-flash-lite` -> `gemini-2.5-flash` (`thinkingBudget: 0`).
 * - Falls back to local OCR for phone fitness app screenshots while locking watch photos to prevent clock/date merging.
 */
export function verifyStepScreenshot(params: {
  imageDataUrl: string;
  todayDate: string; // YYYY-MM-DD
  timezone: string;
  onStatusChange?: (statusText: string) => void;
}): Promise<OcrVerificationResult> {
  const fingerprint = computePayloadFingerprint(params.imageDataUrl, params.todayDate);
  if (inFlightScanPromise && inFlightScanKey === fingerprint) {
    return inFlightScanPromise;
  }

  inFlightScanKey = fingerprint;
  const runPromise = executeVerificationFlow(params).finally(() => {
    if (inFlightScanKey === fingerprint) {
      inFlightScanKey = null;
      inFlightScanPromise = null;
    }
  });

  inFlightScanPromise = runPromise;
  return runPromise;
}
