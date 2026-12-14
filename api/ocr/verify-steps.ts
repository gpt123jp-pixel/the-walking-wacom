import { GoogleGenAI, Type } from '@google/genai';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const OCR_MODEL_CHAIN = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3.5-flash-lite',
] as const;
const SERVER_RETRY_DELAYS_MS = [0, 1500, 3000] as const;

interface VercelLikeRequest {
  method?: string;
  body?: unknown;
}

interface VercelLikeResponse {
  status: (code: number) => VercelLikeResponse;
  json: (payload: unknown) => void;
  setHeader?: (name: string, value: string) => void;
}

interface OcrVerifyResponse {
  deviceType: 'watch_photo' | 'app_screenshot';
  steps: number | null;
  detectedDateText: string;
  dateStatus: 'MATCH' | 'MISMATCH' | 'UNREADABLE';
  targetLogDate?: string;
  matchedDay?: 'today' | 'yesterday';
  confidence: number;
}

interface RawGeminiOcrPayload {
  deviceType?: 'watch_photo' | 'app_screenshot';
  detectedClockTime?: string;
  appGoalSteps?: number | null;
  goalPercent?: number | null;
  steps?: number | null;
  detectedDateText?: string;
  dateStatus?: 'MATCH' | 'MISMATCH' | 'UNREADABLE';
  matchedDay?: 'today' | 'yesterday' | 'other' | 'unknown';
  confidence?: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function classifyGeminiError(err: unknown): 'rate_limit' | 'unavailable' | 'not_found' | 'auth' | 'other' {
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toUpperCase();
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

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' });
    return;
  }

  try {
    let rawBody: Record<string, unknown> = {};
    if (typeof req.body === 'string') {
      try {
        const parsedBody: unknown = JSON.parse(req.body);
        rawBody =
          parsedBody && typeof parsedBody === 'object'
            ? (parsedBody as Record<string, unknown>)
            : {};
      } catch {
        res.status(400).json({ error: 'Malformed JSON body', code: 'INVALID_JSON' });
        return;
      }
    } else if (req.body && typeof req.body === 'object') {
      rawBody = req.body as Record<string, unknown>;
    }

    const imageDataUrl = rawBody.imageDataUrl;
    const rawTodayDate = rawBody.todayDate;
    const rawTimezone = rawBody.timezone;

    if (typeof imageDataUrl !== 'string' || !imageDataUrl.startsWith('data:image/')) {
      res.status(400).json({ error: 'Invalid image payload', code: 'INVALID_PAYLOAD' });
      return;
    }

    // Stay safely inside Vercel's 4.5MB serverless body limit
    if (imageDataUrl.length > 4_000_000) {
      res.status(413).json({ error: 'Ảnh vượt giới hạn dung lượng', code: 'PAYLOAD_TOO_LARGE' });
      return;
    }

    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(
      imageDataUrl.trim()
    );
    if (!match) {
      res.status(400).json({ error: 'Malformed base64 image data URL', code: 'INVALID_PAYLOAD' });
      return;
    }

    const mimeType = match[1].toLowerCase();
    const base64Data = match[2];
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      res.status(400).json({ error: 'Unsupported image MIME type', code: 'UNSUPPORTED_MIME' });
      return;
    }

    const apiKeys = getGeminiApiKeys();
    if (apiKeys.length === 0) {
      res.status(500).json({
        error: 'Thiếu GEMINI_API_KEY trên Vercel',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    const todayDate =
      typeof rawTodayDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawTodayDate)
        ? rawTodayDate
        : new Date().toISOString().slice(0, 10);
    const timezone =
      typeof rawTimezone === 'string' && rawTimezone.length <= 64
        ? rawTimezone
        : 'Asia/Ho_Chi_Minh';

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

    const systemInstruction = [
      'You are a precision Visual OCR & Anti-Cheat Verifier for "The Walking Wacom", a corporate step challenge app.',
      'Your #1 rule: NEVER merge or concatenate digits from separate UI elements (such as combining date digits "Thứ 4 9" + digital clock "19:14" into a fake number like 49149).',
      'First classify whether the image is a physical smartwatch/fitness-band photo ("watch_photo") or a mobile fitness app screenshot ("app_screenshot").',
      'Then visually isolate the exact single daily step count number and verify the visible date against BOTH today AND yesterday (1-day backfill is allowed).',
      'Return ONLY valid JSON matching the required schema.',
    ].join('\n');

    const prompt = [
      `ALLOWED VALID LOCAL DATES (${timezone}, TP. Bắc Ninh GMT+7) — BOTH TODAY AND YESTERDAY ARE VALID (dateStatus="MATCH"):`,
      `1) TODAY (matchedDay="today", targetLogDate="${todayDate}"):`,
      `   - ISO: ${todayDate} | DD/MM/YYYY: ${dmy} | DD/MM: ${dm} | MM/DD: ${md} | D/M: ${todayDay}/${todayMonth} | M/D: ${todayMonth}/${todayDay}`,
      `   - Labels: "Hôm nay", "Today", "今日", "今天", "${todayDay} thg ${todayMonth}", "${viWeekdayFull} ${todayDay}", "${viWeekdayShort} ${todayDay}", "${viWeekdayAlt}", "${dm} ${viWeekdayShort}", "${md} ${enWeekday}", "${enWeekday} ${todayDay}", "${enMonth} ${todayDay}", "${todayDay} ${enMonth}", "${todayDay}日 ${jaWeekday}", "${todayMonth}月${todayDay}日", "${zhWeekday} ${todayDay}"`,
      `2) YESTERDAY — 1-DAY BACKFILL ALLOWED (matchedDay="yesterday", targetLogDate="${yesterdayDate}"):`,
      `   - ISO: ${yesterdayDate} | DD/MM/YYYY: ${ydmy} | DD/MM: ${ydm} | MM/DD: ${ymd} | D/M: ${yDay}/${yMonth} | M/D: ${yMonth}/${yDay}`,
      `   - Labels: "Hôm qua", "Yesterday", "昨日", "昨天", "${yDay} thg ${yMonth}", "${yViWeekdayFull} ${yDay}", "${yViWeekdayShort} ${yDay}", "${yViWeekdayAlt}", "${ydm} ${yViWeekdayShort}", "${ymd} ${yEnWeekday}", "${yEnWeekday} ${yDay}", "${yEnMonth} ${yDay}", "${yDay} ${yEnMonth}", "${yDay}日 ${yJaWeekday}", "${yMonth}月${yDay}日", "${yZhWeekday} ${yDay}"`,
      '',
      'CASE 1 — PHYSICAL SMARTWATCH / FITNESS BAND PHOTO (deviceType="watch_photo"):',
      '- Isolate watch dial only (including round/square dials on colorful, blue/purple/magenta galaxy, gradient, or custom photo wallpapers). Ignore wrist, skin, background.',
      '- Record clock time in "detectedClockTime" (horizontal "06:48", "19:14", "19 14 00" or 2-line stacked Mi Band clock "20"/"47") and NEVER use or merge its digits into "steps".',
      '- Date text ("12/10" [MM/DD = 10/12], "10/12", "Thứ 4 9", "T4 9", "12/09 WED", "Dec 10") is strictly for "detectedDateText"/"dateStatus"/"matchedDay". NEVER merge date + clock digits into steps.',
      '- Carefully scan the entire dial (especially bottom arc / lower half) for the footprint (👣 — double footprints) or shoe (👟) icon and extract the exact integer immediately to its RIGHT or directly BELOW it, even when glued with no space/comma over a colorful background (e.g. "👣6517" -> 6517, "👣5,280" -> 5280, "👣3621" -> 3621).',
      '- Strictly IGNORE Heart Rate (❤️88, 🤍88, 91 bpm), Battery/Goal % (🔋90%, 90%, 95%), VO2, temp, kcal, distance.',
      '',
      'CASE 2 — MOBILE FITNESS APP SCREENSHOT (deviceType="app_screenshot"):',
      '- Accept standalone integers 100..100,000 (with "." or "," thousand separators like 6.517, 5.891, 3,621, 12.450) even without adjacent "bước"/"steps".',
      '- Stacked 2-number ring (Garmin Connect: 6.517 above 4.700, or 5.891 above 4.560): ALWAYS pick TOP bright number (6517/5891) as "steps", put 4700/4560 in "appGoalSteps", and put "138% mục tiêu" as 138 in "goalPercent".',
      '- Fraction (5.662/10.000): ALWAYS pick numerator BEFORE "/" (5662). Ignore goal/remaining.',
      '- Apple Health: pick primary number under "TỔNG"/"TOTAL" (3.387). Ignore "Điểm nổi bật"/"Highlights" averages (2.038) and sub-sessions.',
      '- Strictly ignore km, m, kcal, Calo ("1.232" above "Calo"), phút, %, bpm, chart Y-axis ticks (6k, 4,5k, 3k).',
      '',
      'CASE 3 — DATE VERIFICATION (TODAY & YESTERDAY BOTH ACCEPTED):',
      '- NEVER misread "3.16 km" or "4,0 km" as a calendar date.',
      '- Matches TODAY ("Hôm nay"/"Today"/"今日"/"今天" or today date) -> dateStatus="MATCH", matchedDay="today".',
      '- Matches YESTERDAY ("Hôm qua"/"Yesterday"/"昨日"/"昨天" or yesterday date) -> dateStatus="MATCH", matchedDay="yesterday".',
      '- Older than yesterday (2+ days ago) or future date -> dateStatus="MISMATCH", matchedDay="other".',
      '- No date/weekday indicator visible -> dateStatus="UNREADABLE", matchedDay="unknown".',
    ].join('\n');

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        deviceType: {
          type: Type.STRING,
          enum: ['watch_photo', 'app_screenshot'],
        },
        detectedClockTime: { type: Type.STRING },
        appGoalSteps: { type: Type.INTEGER, nullable: true },
        goalPercent: { type: Type.NUMBER, nullable: true },
        steps: { type: Type.INTEGER, nullable: true },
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
        'steps',
        'detectedDateText',
        'dateStatus',
        'matchedDay',
        'confidence',
      ],
    };

    // Fisher-Yates random shuffle per request so traffic balances 1/3 evenly across all keys even on Vercel cold starts
    const orderedKeys = fisherYatesShuffle(apiKeys);

    const invalidKeyIndexes = new Set<number>();
    const unavailableModels = new Set<string>();
    let rawText = '';
    let lastError: unknown = null;

    for (let round = 0; round < SERVER_RETRY_DELAYS_MS.length && !rawText; round += 1) {
      const delayMs = SERVER_RETRY_DELAYS_MS[round];
      if (delayMs > 0) {
        await sleep(delayMs);
      }

      let sawRetryableThrottle = false;

      for (const model of OCR_MODEL_CHAIN) {
        if (unavailableModels.has(model)) continue;

        for (let kIdx = 0; kIdx < orderedKeys.length; kIdx += 1) {
          if (invalidKeyIndexes.has(kIdx)) continue;
          const ai = createGeminiClient(orderedKeys[kIdx]);

          try {
            const response = await ai.models.generateContent({
              model,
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
                responseMimeType: 'application/json',
                responseSchema,
              },
            });

            const candidateText = (response.text ?? '').trim();
            if (candidateText) {
              rawText = candidateText;
              break;
            }
          } catch (err) {
            lastError = err;
            const kind = classifyGeminiError(err);
            if (kind === 'not_found') {
              unavailableModels.add(model);
              break;
            }
            if (kind === 'auth') {
              invalidKeyIndexes.add(kIdx);
              continue;
            }
            if (kind === 'rate_limit' || kind === 'unavailable') {
              sawRetryableThrottle = true;
              continue;
            }
          }
        }

        if (rawText) break;
      }

      if (!rawText && !sawRetryableThrottle) {
        break;
      }
    }

    if (!rawText) {
      throw lastError ?? new Error('Gemini API returned empty OCR response');
    }

    let parsed: RawGeminiOcrPayload = {};
    try {
      parsed = JSON.parse(rawText) as RawGeminiOcrPayload;
    } catch {
      res.status(502).json({ error: 'Malformed AI OCR response', code: 'BAD_GATEWAY' });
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

    if (detectedDateText) {
      const norm = detectedDateText.toLowerCase();
      const matchesToday =
        norm.includes('hôm nay') ||
        norm.includes('hom nay') ||
        norm.includes('today') ||
        norm.includes('今日') ||
        norm.includes('今天') ||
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
        norm.includes('hôm qua') ||
        norm.includes('hom qua') ||
        norm.includes('yesterday') ||
        norm.includes('昨日') ||
        norm.includes('昨天') ||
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

      if (matchesToday) {
        validStatus = 'MATCH';
        matchedDay = 'today';
      } else if (matchesYesterday) {
        validStatus = 'MATCH';
        matchedDay = 'yesterday';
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
      ...(targetLogDate ? { targetLogDate } : {}),
      ...(validStatus === 'MATCH' && matchedDay ? { matchedDay } : {}),
      confidence: validConfidence,
    };

    res.status(200).json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'OCR verification failed';
    console.error('[Vercel OCR API] Error:', msg);
    const upper = msg.toUpperCase();
    if (upper.includes('429') || upper.includes('RESOURCE_EXHAUSTED') || upper.includes('QUOTA')) {
      res.status(429).json({ error: 'Quá tải lượt gọi Gemini API', code: 'RATE_LIMITED' });
      return;
    }
    if (upper.includes('403') || upper.includes('PERMISSION_DENIED') || upper.includes('API_KEY_INVALID')) {
      res.status(403).json({ error: 'GEMINI_API_KEY không hợp lệ', code: 'INVALID_API_KEY' });
      return;
    }
    if (upper.includes('404') || upper.includes('NOT_FOUND')) {
      res.status(404).json({ error: 'Model Gemini Vision không khả dụng', code: 'MODEL_NOT_FOUND' });
      return;
    }
    if (upper.includes('503') || upper.includes('UNAVAILABLE') || upper.includes('OVERLOADED')) {
      res.status(503).json({ error: 'Máy chủ Gemini AI tạm quá tải', code: 'UPSTREAM_UNAVAILABLE' });
      return;
    }
    res.status(500).json({
      error: 'Máy chủ AI gặp sự cố tạm thời, vui lòng thử lại',
      code: 'OCR_SERVER_ERROR',
    });
  }
}
