import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const OCR_MODEL_CHAIN = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3.5-flash-lite',
] as const;
const SERVER_RETRY_DELAYS_MS = [0, 1500, 3000] as const;

interface OcrVerifyResponse {
  deviceType: 'watch_photo' | 'app_screenshot';
  steps: number | null;
  detectedDateText: string;
  dateStatus: 'MATCH' | 'MISMATCH' | 'UNREADABLE';
  targetLogDate?: string;
  matchedDay?: 'today' | 'yesterday';
  confidence: number;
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

async function createServer() {
  const app = express();
  // Client compresses AI Vision uploads to <= 1024px (~120KB); cap body safely at 6mb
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
        '========================================================================',
        'CASE 1 — PHYSICAL SMARTWATCH / FITNESS BAND PHOTO (deviceType="watch_photo")',
        '(Round/square smartwatches on colorful/photo/galaxy wallpapers, Garmin, Xiaomi Mi Band, Apple Watch, Huawei Watch, Samsung Galaxy Watch, Amazfit, Coros...)',
        '========================================================================',
        '1. ISOLATE THE WATCH DIAL ONLY: Ignore the user\'s wrist, skin, clothing, table, and room background. Watch faces may have bright colorful, blue/purple/magenta galaxy, gradient, or custom photo backgrounds with small white digits.',
        '2. COMPLETELY EXCLUDE THE TIME GROUP (EVEN IF IT IS THE BIGGEST TEXT AT CENTER):',
        '   - Record the clock in "detectedClockTime" (e.g. "06:48", "19:14", "19:14 00", "20:47") and NEVER use or merge its digits into "steps".',
        '   - Includes horizontal clocks ("06:48", "19:14", "19 14 00", "191400", "08:30 AM/PM") AND 2-line stacked clocks on Mi Band / Apple Watch (e.g., big "20" on top + big "47" below = 20:47 -> NEVER 20, 47, or 2047).',
        '3. DATE GROUP (FOR "detectedDateText", "dateStatus" & "matchedDay" ONLY):',
        '   - Phrases like "12/10" (MM/DD = 10/12), "10/12", "Thứ 4 9", "T4 9", "12/09 WED", "09/12", "Dec 10", "9日 水" are DATES ONLY.',
        '   - NEVER concatenate date digits (e.g. "12", "10", "4", "9") with clock digits ("06:48", "19:14") into bogus step counts!',
        '4. STEP GROUP ("steps" — EXTRACT THIS EXACT SINGLE NUMBER):',
        '   - Carefully scan the ENTIRE dial (especially the bottom arc, lower left/right, and sub-dials) for the FOOTPRINT icon (👣 — pair of tiny white footprints/soles), SHOE icon (👟), WALKING PERSON icon (🚶), or "Steps"/"Bước" label.',
        '   - Extract the integer glued DIRECTLY to the RIGHT of or IMMEDIATELY BELOW that footprint/shoe icon, even with ZERO space and NO thousand separator over a colorful blue/purple/pink background (for example: "👣6517" -> steps=6517, "👣 3621" -> steps=3621, "👣5,280" -> steps=5280, "👟10.450" -> steps=10450).',
        '   - STRICTLY SEPARATE AND IGNORE all other watch complications:',
        '     * Heart Rate (❤️88, 🤍88, ❤️91, 70 bpm) -> IGNORE!',
        '     * Battery / Goal / Activity Percentage (🔋90%, 90%, 95%, wheel/ring 95%) -> IGNORE!',
        '     * Clock Time (06:48, 19:14) -> put in "detectedClockTime" ONLY, IGNORE for steps!',
        '     * Date (12/10, 10/12) -> put in "detectedDateText" ONLY, IGNORE for steps!',
        '     * VO2 Max (45), Temperature (28°, 24°C), Calories (214 kcal), Distance (3.16 km), UV/AQI -> IGNORE!',
        '',
        '========================================================================',
        'CASE 2 — MOBILE FITNESS APP SCREENSHOT (deviceType="app_screenshot")',
        '(Garmin Connect, Samsung Health, Apple Health, Mi Fitness, Huawei Health, Zepp, Strava, Google Fit...)',
        '========================================================================',
        '1. STANDALONE NUMBERS WITHOUT "bước"/"steps" ARE VALID:',
        '   - Accept integer step counts from 100 to 100,000 (including "." or "," thousand separators like 6.517, 5.891, 3,621, 12.450) even when NO "bước"/"steps" label appears next to the number (e.g. 6.517 alone inside the Garmin Connect green progress ring).',
        '2. VERTICALLY STACKED 2-NUMBER PROGRESS RING (Garmin Connect, Huawei Health, Zepp, Google Fit):',
        '   - ALWAYS select the FIRST / TOP / LARGEST bright white hero number (e.g., 6.517 or 5.891) as "steps".',
        '   - Put the SECOND, smaller grey suggested goal right below it with ✓/flag/trophy (e.g., 4.700 or 4.560) into "appGoalSteps". NEVER return 4700 or 4560 as "steps" and NEVER drop both numbers!',
        '3. PROGRESS FRACTION (Samsung Health, Mi Fitness):',
        '   - In "5.662/10.000 bước" or "Còn 4.338 bước", ALWAYS extract ONLY the numerator BEFORE "/" (5662) as "steps", and put 10000 in "appGoalSteps". NEVER pick 10000 or 4338.',
        '4. GOAL PERCENTAGE CROSS-CHECK:',
        '   - If a percentage like "138% mục tiêu" or "129% mục tiêu" appears, put 138/129 into "goalPercent" and confirm steps / appGoalSteps ≈ goalPercent / 100 (e.g., 6517 / 4700 ≈ 138%).',
        '5. APPLE HEALTH:',
        '   - Select the largest primary number right under "TỔNG" / "TOTAL" (e.g., 3.387).',
        '   - Strictly IGNORE statistical averages in "Điểm nổi bật" / "Highlights" (e.g., ignore 2.038 in "Bạn đã đi bộ trung bình 2.038 bước một ngày trong 7 ngày qua") and sub-sessions ("17 phút 520 bước").',
        '6. STRICT UNIT EXCLUSION:',
        '   - NEVER pick numbers paired with km, m, kcal, Calo (including "1.232" directly above "Calo"), phút, min, %, bpm, °C, or chart Y-axis ticks under "Dòng thời gian hàng ngày" (6k, 4,5k, 3k, 1,5k).',
        '',
        '========================================================================',
        'CASE 3 — DATE VERIFICATION ("detectedDateText", "dateStatus" & "matchedDay")',
        '========================================================================',
        '- NEVER misread distance/metrics like "3.16 km" or "4,0 km" as a calendar date (e.g. NEVER read 3.16 km as 16/3)!',
        '- If "Hôm nay", "Today", "今日", "今天", or TODAY\'S date matches -> dateStatus="MATCH", matchedDay="today".',
        '- If "Hôm qua", "Yesterday", "昨日", "昨天", or YESTERDAY\'S date matches -> dateStatus="MATCH", matchedDay="yesterday".',
        '- Return dateStatus="MISMATCH", matchedDay="other" ONLY if a genuine calendar date is 2+ days old or in the future.',
        '- Return dateStatus="UNREADABLE", matchedDay="unknown" if no date/weekday indicator is visible.',
      ].join('\n');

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

      const responseSchema = {
        type: Type.OBJECT,
        properties: {
          deviceType: {
            type: Type.STRING,
            enum: ['watch_photo', 'app_screenshot'],
            description:
              '"watch_photo" for a real-world smartwatch/band photo, or "app_screenshot" for a mobile fitness app screenshot.',
          },
          detectedClockTime: {
            type: Type.STRING,
            description:
              'Digital clock time visible on watch face or status bar (e.g. "19:14", "20:47"), or empty string. NEVER include clock digits in steps.',
          },
          appGoalSteps: {
            type: Type.INTEGER,
            nullable: true,
            description:
              'Optional smaller grey app goal/target step count (e.g. 4700 below 6517, or 10000 after "/").',
          },
          goalPercent: {
            type: Type.NUMBER,
            nullable: true,
            description:
              'Optional goal completion percentage shown on screen (e.g. 138 from "138% mục tiêu").',
          },
          steps: {
            type: Type.INTEGER,
            nullable: true,
            description:
              'Exact single daily step count integer ONLY (never clock time, never date+clock concatenation, never goal/target, never average, never calories/HR/VO2).',
          },
          detectedDateText: {
            type: Type.STRING,
            description:
              'Exact date/weekday/today/yesterday text detected on watch face or app header (e.g. "Thứ 4 9", "Hôm nay", "Hôm qua", "12/09 WED").',
          },
          dateStatus: {
            type: Type.STRING,
            enum: ['MATCH', 'MISMATCH', 'UNREADABLE'],
            description: 'MATCH if visible date matches today or yesterday; MISMATCH if 2+ days old or future; UNREADABLE otherwise.',
          },
          matchedDay: {
            type: Type.STRING,
            enum: ['today', 'yesterday', 'other', 'unknown'],
            description: 'Whether the visible date corresponds to today, yesterday, another day, or unknown.',
          },
          confidence: {
            type: Type.NUMBER,
            description: 'Confidence score between 0 and 1.',
          },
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

      // Fisher-Yates random shuffle per request so traffic balances 1/3 evenly across all keys even on cold starts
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

      // Deterministic Today + Yesterday post-check across watch faces and app headers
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

      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'OCR verification failed';
      console.error('[OCR API] Error:', msg);
      const upper = msg.toUpperCase();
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[The Walking Wacom] Server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
