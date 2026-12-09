import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

interface OcrVerifyResponse {
  steps: number | null;
  detectedDateText: string;
  dateStatus: 'MATCH' | 'MISMATCH' | 'UNREADABLE';
  confidence: number;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, ocrReady: Boolean(getGeminiClient()) });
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

      if (body.imageDataUrl.length > 5_500_000) {
        res.status(413).json({ error: 'Image payload too large' });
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
      const dow = new Date(Date.UTC(todayYear, todayMonth - 1, todayDay)).getUTCDay();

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

      const dmy = `${dayStr}/${monthStr}/${yearStr}`;
      const dm = `${dayStr}/${monthStr}`;
      const md = `${monthStr}/${dayStr}`;

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server',
          code: 'OCR_UNAVAILABLE',
        });
        return;
      }

      const prompt = [
        'You are an expert OCR verifier for a corporate walking challenge app ("The Walking Wacom").',
        'Analyze this photo — it may be either:',
        '  (A) A real-world photo of a SMARTWATCH / FITNESS BAND face or widget (Garmin, Xiaomi Mi Band, Apple Watch, Huawei Watch, Samsung Galaxy Watch, Amazfit, Coros...), OR',
        '  (B) A mobile screenshot from a FITNESS APP (Garmin Connect, Apple Health, Samsung Health, Mi Fitness, Zepp/Zepp Life, Huawei Health, Strava, Google Fit).',
        '',
        `TODAY'S EXACT LOCAL DATE (${timezone}, TP. Bắc Ninh GMT+7):`,
        `- ISO: ${todayDate} | DD/MM/YYYY: ${dmy} | DD/MM: ${dm} | MM/DD: ${md} | D/M: ${todayDay}/${todayMonth} | M/D: ${todayMonth}/${todayDay}`,
        `- Vietnamese watch/app formats: "${todayDay} thg ${todayMonth}", "${viWeekdayFull} ${todayDay}", "${viWeekdayShort} ${todayDay}", "${viWeekdayAlt}", "${dm} ${viWeekdayShort}"`,
        `- English / International formats: "${md} ${enWeekday}", "${enWeekday} ${todayDay}", "${enMonth} ${todayDay}", "${todayDay} ${enMonth}"`,
        `- Japanese / Chinese formats: "${todayDay}日 ${jaWeekday}", "${todayMonth}月${todayDay}日", "${zhWeekday} ${todayDay}"`,
        '',
        '========================================================================',
        'SECTION 1 — SMARTWATCH / FITNESS BAND FACE & WIDGET RULES (sourceType="watch_face"):',
        '========================================================================',
        '- ABSOLUTELY EXCLUDE DIGITAL CLOCK TIME (EVEN IF IT IS THE BIGGEST TEXT ON SCREEN):',
        '  * Horizontal clocks with or without colon/seconds: "19:14", "1914", "19:14 00", "191400", "08:30 AM/PM". Record this in "detectedClockTime" and NEVER return it as "steps"!',
        '  * Stacked 2-line digital clocks (Xiaomi Mi Band / Apple Watch): e.g., large "20" stacked directly above large "47" means 20:47 — NEVER read as 20, 47, or combined 2047! Record "20:47" in "detectedClockTime".',
        '- EXCLUDE ALL SECONDARY WATCH COMPLICATIONS:',
        '  * Temperature (28°, 24°C), Battery (92%, 78%), Heart rate (❤️ 70, 91 bpm), VO2 Max (45), Calories (214 kcal, 1.232 Calo), Distance (3.16 km, 4,0 km), UV / AQI.',
        '- LOCATE THE TRUE STEP COUNT ("steps") ON WATCH FACES:',
        '  * Find the number directly next to, below, or inside the arc/ring with a FOOTPRINT icon (👣), SHOE icon (👟), WALKING PERSON icon (🚶), or "Steps" / "Bước" label (e.g., 3621 on Garmin, 5280 on Mi Band).',
        '  * Correctly parse thousand separators ("5,280", "10.450") AND plain 4-5 digit integers ("3621", "5280").',
        '',
        '========================================================================',
        'SECTION 2 — MOBILE FITNESS APP RULES (sourceType="mobile_app"):',
        '========================================================================',
        '- NO ADJACENT "bước" / "steps" KEYWORD REQUIRED:',
        '  * On fitness apps (Garmin Connect, Huawei Health, Zepp, Google Fit, Apple Health, Samsung Health, Mi Fitness, Strava) — especially when keywords like "Hôm nay", "Today", "mục tiêu", "Khoảng cách", "Calo", "Dòng thời gian hàng ngày", or a circular progress ring appear — the daily step count VERY OFTEN stands COMPLETELY ALONE with NO "bước" or "steps" word next to it (e.g., Garmin Connect shows "5.891" alone inside a green circle).',
        '  * ALWAYS accept standalone integers from 100 to 100,000 (including thousand separators like "5.891", "3,621", "12.450") as "steps" even when the word "bước" / "steps" does NOT appear anywhere near the number!',
        '- ACTUAL DAILY HERO STEPS vs. APP GOAL / TARGET (CRITICAL — NEVER DROP BOTH NUMBERS):',
        '  * Vertically stacked 2-number progress ring/arc (e.g., Garmin Connect showing "5.891" on TOP and "4.560" + ✓ directly BELOW):',
        '    - ALWAYS select the FIRST / TOP / LARGEST, BRIGHTEST hero number (e.g., 5891) as "steps"!',
        '    - ONLY exclude the SECOND, smaller, dimmer grey number right BELOW it (e.g., 4560) by putting it into "appGoalSteps". NEVER exclude both numbers and NEVER return steps=null when a 2-number progress ring is clearly visible!',
        '  * Progress fraction (Samsung Health, Mi Fitness): In "5.662/10.000 bước" or "Còn 4.338 bước", ALWAYS extract ONLY the numerator BEFORE "/" (5662) as "steps" and put 10000 in "appGoalSteps". NEVER return 10000 or 4338.',
        '  * Percentage cross-check ("goalPercent"): If the screen shows a goal completion percentage (e.g., "129% mục tiêu" or "129% of goal"), extract 129 into "goalPercent" and verify that steps / appGoalSteps ≈ goalPercent / 100 (e.g., 5891 / 4560 ≈ 129%).',
        '  * Apple Health / top header: Select the largest primary number right under "TỔNG" / "TOTAL" or directly above/below today\'s date (e.g., 3.387).',
        '- STRICT EXCLUSIONS ON APPS:',
        '  * NEVER pick multi-day averages from "Điểm nổi bật" / "Highlights" ("trung bình", "average", "avg", "một ngày trong 7 ngày qua", "per day", "last 7 days", "trước đó", "previous" — e.g., ignore 2.038 in "Bạn đã đi bộ trung bình 2.038 bước một ngày trong 7 ngày qua").',
        '  * NEVER pick individual workout sub-session steps lower down (e.g., "17 phút 520 bước" under "Hoạt động" / "Workouts"), calories ("1.232" directly above "Calo" or "1.232 Calo"), distance ("4,0 km" above "Khoảng cách"), chart Y-axis ticks under "Dòng thời gian hàng ngày" (6k, 4,5k, 3k, 1,5k, 2.000, 4.000), or km/min/bpm values.',
        '',
        '========================================================================',
        'SECTION 3 — DATE VERIFICATION ("detectedDateText" and "dateStatus"):',
        '========================================================================',
        '- NEVER misread distance/metrics as a date! Ignore numbers with km, m, kcal, cal, Calo, phút, min, giờ, hr, bước, steps, %, bpm, °C. ("3.16 km" or "4,0 km" is NEVER a date!)',
        '- PRIORITY 1 (Relative Today): If "Hôm nay", "Today", "今日", or "今天" appears -> return dateStatus="MATCH".',
        '- PRIORITY 2 (Watch Face & App Header Dates): Match ANY of today\'s formats listed above:',
        `  * Numeric MM/DD or DD/MM with optional weekday: "${md} ${enWeekday}", "${dm} ${viWeekdayShort}", "${md}", "${dm}", "${todayMonth}/${todayDay}", "${todayDay}/${todayMonth}".`,
        `  * Vietnamese short: "${viWeekdayFull} ${todayDay}", "${viWeekdayShort} ${todayDay}", "${viWeekdayAlt}", "${todayDay} thg ${todayMonth}", "Ngày ${todayDay}/${todayMonth}".`,
        `  * English / Japanese / Chinese: "${enWeekday} ${todayDay}", "${enMonth} ${todayDay}", "${todayDay} ${enMonth}", "${todayDay}日 ${jaWeekday}", "${todayMonth}月${todayDay}日".`,
        '  * If the date and/or weekday+day on the watch face or app header matches today -> return dateStatus="MATCH".',
        '  * Return "MISMATCH" ONLY if a genuine calendar date or "Hôm qua"/"Yesterday" clearly differs from today.',
        '  * Return "UNREADABLE" if no date/weekday indicator is visible anywhere.',
      ].join('\n');

      interface RawGeminiOcrPayload {
        sourceType?: 'watch_face' | 'mobile_app' | 'other';
        detectedClockTime?: string;
        appGoalSteps?: number | null;
        goalPercent?: number | null;
        steps?: number | null;
        detectedDateText?: string;
        dateStatus?: 'MATCH' | 'MISMATCH' | 'UNREADABLE';
        confidence?: number;
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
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
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              sourceType: {
                type: Type.STRING,
                enum: ['watch_face', 'mobile_app', 'other'],
                description: 'Photo of a smartwatch/band face or a mobile fitness app screenshot.',
              },
              detectedClockTime: {
                type: Type.STRING,
                description:
                  'Digital clock time visible on watch face or status bar (e.g. "19:14", "20:47"), or empty string. NEVER use clock digits as steps.',
              },
              appGoalSteps: {
                type: Type.INTEGER,
                nullable: true,
                description:
                  'Optional app goal/target step count (smaller grey number below hero steps or after "/", e.g. 4560 or 10000).',
              },
              goalPercent: {
                type: Type.NUMBER,
                nullable: true,
                description:
                  'Optional goal completion percentage shown on screen (e.g. 129 from "129% mục tiêu").',
              },
              steps: {
                type: Type.INTEGER,
                nullable: true,
                description:
                  'Actual daily total step count integer ONLY (never clock time, never goal/target, never average, never calories).',
              },
              detectedDateText: {
                type: Type.STRING,
                description:
                  'Exact date/weekday/today text detected on watch face or app header.',
              },
              dateStatus: {
                type: Type.STRING,
                enum: ['MATCH', 'MISMATCH', 'UNREADABLE'],
                description: 'Whether the visible date/weekday matches today.',
              },
              confidence: {
                type: Type.NUMBER,
                description: 'Confidence score between 0 and 1.',
              },
            },
            required: [
              'sourceType',
              'detectedClockTime',
              'steps',
              'detectedDateText',
              'dateStatus',
              'confidence',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      let parsed: RawGeminiOcrPayload = {};
      try {
        parsed = JSON.parse(rawText) as RawGeminiOcrPayload;
      } catch {
        res.status(502).json({ error: 'Malformed AI OCR response' });
        return;
      }

      let validSteps =
        typeof parsed.steps === 'number' &&
        Number.isFinite(parsed.steps) &&
        parsed.steps >= 0 &&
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

      // Server-side deterministic Cross-Check:
      // If a screen shows "129% mục tiêu" alongside hero steps (5891) & goal (4560),
      // verify steps/appGoalSteps matches goalPercent and auto-correct if accidentally swapped.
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

      const detectedDateText =
        typeof parsed.detectedDateText === 'string' ? parsed.detectedDateText.trim().slice(0, 80) : '';

      // Server-side date post-check for compact watch face formats if Gemini left dateStatus UNREADABLE
      if (validStatus === 'UNREADABLE' && detectedDateText) {
        const norm = detectedDateText.toLowerCase();
        const matchesCompactWatchToday =
          norm.includes(`${todayDay}/${todayMonth}`) ||
          norm.includes(`${todayMonth}/${todayDay}`) ||
          norm.includes(dm) ||
          norm.includes(md) ||
          norm.includes(`${todayDay} thg ${todayMonth}`) ||
          norm.includes(`${todayMonth}月${todayDay}日`) ||
          norm.includes(`${todayDay}日`) && norm.includes(jaWeekday) ||
          (norm.includes(enWeekday.toLowerCase()) && norm.includes(String(todayDay))) ||
          (norm.includes(viWeekdayFull.toLowerCase()) &&
            (norm.includes(String(todayDay)) || !/\d/.test(norm.replace(/thứ\s*\d/i, '')))) ||
          (norm.includes(viWeekdayShort.toLowerCase()) && norm.includes(String(todayDay)));
        if (matchesCompactWatchToday) {
          validStatus = 'MATCH';
        }
      }

      const validConfidence =
        typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
          ? Math.max(0, Math.min(1, parsed.confidence))
          : 0.5;

      const result: OcrVerifyResponse = {
        steps: validSteps,
        detectedDateText,
        dateStatus: validStatus,
        confidence: validConfidence,
      };

      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'OCR verification failed';
      console.error('[OCR API] Error:', msg);
      res.status(500).json({ error: msg });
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
