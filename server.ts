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

type OcrDateLabel = 'TODAY' | 'YESTERDAY' | 'SPECIFIC_DATE' | 'UNKNOWN';

interface OcrVerifyResponse {
  deviceType: 'watch_photo' | 'app_screenshot';
  steps: number | null;
  detectedDateText: string;
  dateStatus: 'MATCH' | 'MISMATCH' | 'UNREADABLE';
  dateLabel?: OcrDateLabel;
  specificDate?: string | null;
  screenshotTime?: string | null;
  inferredYesterdayFromClock?: boolean;
  targetLogDate?: string;
  matchedDay?: 'today' | 'yesterday';
  confidence: number;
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
        'DATE & dateLabel:',
        '- Never read "3.16 km" as date.',
        '- If image literally displays "Hôm nay"/"Today"/"今日"/"今天": dateLabel="TODAY", specificDate=null.',
        '- If image literally displays "Hôm qua"/"Yesterday"/"昨日"/"昨天": dateLabel="YESTERDAY", specificDate=null.',
        '- If image displays an explicit calendar date (e.g. "28/12", "Dec 28", "2026-12-28"): dateLabel="SPECIFIC_DATE", specificDate="<date string>".',
        '- Otherwise: dateLabel="UNKNOWN", specificDate=null.',
        '- TODAY -> MATCH/"today"; YESTERDAY -> MATCH/"yesterday"; 2+ days old or future -> MISMATCH/"other"; none visible -> UNREADABLE/"unknown".',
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
            enum: ['TODAY', 'YESTERDAY', 'SPECIFIC_DATE', 'UNKNOWN'],
            description:
              'TODAY if image literally displays "Hôm nay"/"Today"/"今日"/"今天"; YESTERDAY if "Hôm qua"/"Yesterday"; SPECIFIC_DATE if an explicit calendar date is shown; otherwise UNKNOWN.',
          },
          specificDate: {
            type: Type.STRING,
            nullable: true,
            description: 'Explicit calendar date string if dateLabel is SPECIFIC_DATE, otherwise null.',
          },
          appGoalSteps: { type: Type.INTEGER, nullable: true },
          goalPercent: { type: Type.NUMBER, nullable: true },
          steps: {
            type: Type.INTEGER,
            nullable: true,
            description: 'Exact total daily step count integer (e.g. 19142).',
          },
          detectedDateText: { type: Type.STRING },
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

      let validStatus: OcrVerifyResponse['dateStatus'] =
        parsed.dateStatus === 'MATCH' ||
        parsed.dateStatus === 'MISMATCH' ||
        parsed.dateStatus === 'UNREADABLE'
          ? parsed.dateStatus
          : 'UNREADABLE';

      let matchedDay: 'today' | 'yesterday' | undefined =
        parsed.matchedDay === 'today' || parsed.matchedDay === 'yesterday'
          ? parsed.matchedDay
          : validStatus === 'MATCH'
          ? 'today'
          : undefined;

      const detectedDateText =
        typeof parsed.detectedDateText === 'string' ? parsed.detectedDateText.trim().slice(0, 80) : '';

      const parsedStatusBarClock = parseClockTimeHHMM(parsed.screenshotTime);
      const screenshotTime = parsedStatusBarClock ? parsedStatusBarClock.formatted : null;

      let dateLabel: OcrDateLabel =
        parsed.dateLabel === 'TODAY' ||
        parsed.dateLabel === 'YESTERDAY' ||
        parsed.dateLabel === 'SPECIFIC_DATE' ||
        parsed.dateLabel === 'UNKNOWN'
          ? parsed.dateLabel
          : 'UNKNOWN';

      const specificDate =
        typeof parsed.specificDate === 'string' && parsed.specificDate.trim().length > 0
          ? parsed.specificDate.trim().slice(0, 40)
          : null;

      // Deterministic Today + Yesterday post-check across watch faces and app headers
      let isRelativeTodayKeyword = false;
      if (detectedDateText) {
        const norm = detectedDateText.toLowerCase();
        isRelativeTodayKeyword =
          norm.includes('hôm nay') ||
          norm.includes('hom nay') ||
          norm.includes('today') ||
          norm.includes('今日') ||
          norm.includes('今天');

        const isRelativeYesterdayKeyword =
          norm.includes('hôm qua') ||
          norm.includes('hom qua') ||
          norm.includes('yesterday') ||
          norm.includes('昨日') ||
          norm.includes('昨天');

        const matchesToday =
          isRelativeTodayKeyword ||
          norm.includes(todayDate) ||
          norm.includes(`${todayDay}/${todayMonth}`) ||
          norm.includes(`${todayMonth}/${todayDay}`) ||
          norm.includes(dm) ||
          norm.includes(md) ||
          norm.includes(`${todayDay} thg ${todayMonth}`) ||
          norm.includes(`${todayMonth}月${todayDay}日`) ||
          (norm.includes(`${todayDay}日`) && norm.includes(jaWeekday)) ||
          (norm.includes(enWeekday.toLowerCase()) && norm.includes(String(todayDay))) ||
          (norm.includes(viWeekdayFull.toLowerCase()) &&
            (norm.includes(String(todayDay)) || !/\d/.test(norm.replace(/thứ\s*\d/i, '')))) ||
          (norm.includes(viWeekdayShort.toLowerCase()) && norm.includes(String(todayDay)));

        const matchesYesterday =
          isRelativeYesterdayKeyword ||
          norm.includes(yesterdayDate) ||
          norm.includes(`${yDay}/${yMonth}`) ||
          norm.includes(`${yMonth}/${yDay}`) ||
          norm.includes(ydm) ||
          norm.includes(ymd) ||
          norm.includes(`${yDay} thg ${yMonth}`) ||
          norm.includes(`${yMonth}月${yDay}日`) ||
          (norm.includes(`${yDay}日`) && norm.includes(yJaWeekday)) ||
          (norm.includes(yEnWeekday.toLowerCase()) && norm.includes(String(yDay))) ||
          (norm.includes(yViWeekdayFull.toLowerCase()) &&
            (norm.includes(String(yDay)) || !/\d/.test(norm.replace(/thứ\s*\d/i, '')))) ||
          (norm.includes(yViWeekdayShort.toLowerCase()) && norm.includes(String(yDay)));

        if (isRelativeTodayKeyword && dateLabel === 'UNKNOWN') {
          dateLabel = 'TODAY';
        } else if (isRelativeYesterdayKeyword && dateLabel === 'UNKNOWN') {
          dateLabel = 'YESTERDAY';
        }

        if (matchesToday) {
          validStatus = 'MATCH';
          matchedDay = 'today';
        } else if (matchesYesterday) {
          validStatus = 'MATCH';
          matchedDay = 'yesterday';
        }
      }

      // Status Bar Clock Inference (Asia/Ho_Chi_Minh):
      // If screenshot shows relative "Hôm nay"/"Today" (dateLabel === 'TODAY') AND Status Bar clock
      // is more than 5 minutes in the future relative to actual upload time (e.g. 23:14 uploaded at 08:00),
      // the screenshot was taken last night -> automatically assign to yesterdayDate!
      let inferredYesterdayFromClock = false;
      const isTodayRelativeScreenshot =
        dateLabel === 'TODAY' || (isRelativeTodayKeyword && dateLabel !== 'SPECIFIC_DATE');
      if (isTodayRelativeScreenshot && parsedStatusBarClock) {
        if (parsedStatusBarClock.minutes > uploadNowMinutes + 5) {
          validStatus = 'MATCH';
          matchedDay = 'yesterday';
          inferredYesterdayFromClock = true;
        } else {
          validStatus = 'MATCH';
          matchedDay = 'today';
        }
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
        specificDate,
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
