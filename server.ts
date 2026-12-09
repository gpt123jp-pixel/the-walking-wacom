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
      const dmy = `${dayStr}/${monthStr}/${yearStr}`;
      const dm = `${dayStr}/${monthStr}`;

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
        'Analyze this screenshot from fitness apps such as Mi Fitness, Apple Health, Samsung Health, Garmin, Strava, Google Fit, Huawei Health, or Zalo.',
        `Today's exact local date in timezone ${timezone} (TP. Bắc Ninh, GMT+7) is: ${todayDate} (DD/MM/YYYY: ${dmy}, DD/MM: ${dm}, Vietnamese short: "${Number(dayStr)} thg ${Number(monthStr)}").`,
        '',
        'CRITICAL RULES FOR DATE EXTRACTION ("detectedDateText" and "dateStatus"):',
        '- STRICT EXCLUSION: NEVER interpret any number associated with measurement units as a calendar date! Completely ignore numbers next to or preceding: km, m, kcal, cal, phút, min, giờ, hr, bước, steps, %, bpm, pace, speed. Example: "3.16 km" is a walking distance — NEVER read "3.16" as March 16 or 16/3!',
        '- PRIORITY 1 (Relative Today Keywords): If the screenshot contains "Hôm nay", "Today", "今日", or "今天" anywhere (especially in the header or above the step chart), IMMEDIATELY return dateStatus = "MATCH" and detectedDateText = that exact word (e.g., "Hôm nay" or "Today").',
        '- PRIORITY 2 (Header Calendar Dates): If no relative "Today" keyword appears, check the top/header date label for valid calendar formats only:',
        '  * Vietnamese: "D thg M" / "DD thg MM" (e.g., "9 thg 12"), "Ngày D/M", "DD/MM/YYYY", "DD-MM-YYYY".',
        '  * English / International: "Dec 9", "9 Dec", "YYYY-MM-DD", "MM/DD/YYYY".',
        `  * Return "MATCH" if that header date equals day ${Number(dayStr)} and month ${Number(monthStr)} (${dmy} / ${dm}).`,
        '  * Return "MISMATCH" ONLY if a genuine calendar date or "Hôm qua" / "Yesterday" / "昨日" / "昨天" is clearly shown and does NOT match today.',
        '  * Return "UNREADABLE" if no genuine date indicator is visible.',
        '',
        'CRITICAL RULES FOR DAILY TOTAL STEP COUNT ("steps"):',
        '- Extract the PRIMARY largest total daily step count integer shown next to "Bước" / "Steps" or directly above "Hôm nay" / the hourly bar chart (e.g., 4803 steps).',
        '- Ignore smaller individual workout/activity session step counts listed lower down on the screen (e.g., "520 bước" under "Hoạt động" / "Workouts" / "Activities").',
        '- Correctly parse thousand separators (both "8,450" and "8.450" mean 8450; ignore decimal numbers like "3.16 km", calories, heart rate, duration, or goal targets).',
        '- Return null if no clear daily step count is visible.',
        '',
        'Also return "confidence": a number from 0.0 to 1.0.',
      ].join('\n');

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
              steps: {
                type: Type.INTEGER,
                nullable: true,
                description: 'Total daily step count integer, or null if unreadable.',
              },
              detectedDateText: {
                type: Type.STRING,
                description: 'Detected date or today text from the screenshot.',
              },
              dateStatus: {
                type: Type.STRING,
                enum: ['MATCH', 'MISMATCH', 'UNREADABLE'],
                description: 'Whether the screenshot date matches today.',
              },
              confidence: {
                type: Type.NUMBER,
                description: 'Confidence score between 0 and 1.',
              },
            },
            required: ['steps', 'detectedDateText', 'dateStatus', 'confidence'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      let parsed: Partial<OcrVerifyResponse> = {};
      try {
        parsed = JSON.parse(rawText) as Partial<OcrVerifyResponse>;
      } catch {
        res.status(502).json({ error: 'Malformed AI OCR response' });
        return;
      }

      const validSteps =
        typeof parsed.steps === 'number' && Number.isFinite(parsed.steps) && parsed.steps >= 0 && parsed.steps <= 200000
          ? Math.round(parsed.steps)
          : null;
      const validStatus: OcrVerifyResponse['dateStatus'] =
        parsed.dateStatus === 'MATCH' ||
        parsed.dateStatus === 'MISMATCH' ||
        parsed.dateStatus === 'UNREADABLE'
          ? parsed.dateStatus
          : 'UNREADABLE';
      const validConfidence =
        typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
          ? Math.max(0, Math.min(1, parsed.confidence))
          : 0.5;

      const result: OcrVerifyResponse = {
        steps: validSteps,
        detectedDateText: typeof parsed.detectedDateText === 'string' ? parsed.detectedDateText.slice(0, 80) : '',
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
