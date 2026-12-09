import { OcrDateStatus, OcrDeviceType, OcrVerificationResult } from '../types/wacom';
import { releaseCanvas } from './scoring';

export const AI_DISCONNECTED_PREFIX = '⚠️ Mất kết nối AI';

interface GeminiFetchResult {
  ok: boolean;
  status: number;
  retryable: boolean;
  errorDetail: string;
  data?: Partial<OcrVerificationResult>;
}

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
  if (status === 429 || combinedUpper.includes('RATE_LIMITED') || combinedUpper.includes('RESOURCE_EXHAUSTED') || combinedUpper.includes('QUOTA')) {
    return 'Lỗi 429: Quá tải lượt gọi';
  }
  if (status === 403 || status === 401 || serverCode === 'INVALID_API_KEY' || combinedUpper.includes('API_KEY_INVALID')) {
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

  const shortReason = serverError
    ? serverError.slice(0, 68)
    : 'Lỗi máy chủ xử lý AI';
  return `Lỗi ${status || 500}: ${shortReason}`;
}

async function callGeminiOcrOnce(params: {
  imageDataUrl: string;
  todayDate: string;
  timezone: string;
}): Promise<GeminiFetchResult> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 22000);
  try {
    const res = await fetch('/api/ocr/verify-steps', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageDataUrl: params.imageDataUrl,
        todayDate: params.todayDate,
        timezone: params.timezone,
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
 * digits like "5.891" and "4.560" accurately.
 */
function preprocessForLocalAppOcr(
  imageDataUrl: string
): Promise<{ canvasDataUrl: string; width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve({ canvasDataUrl: imageDataUrl, width: 0, height: 0 });
    img.onload = () => {
      const maxW = 1100;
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
        const sampleStep = 16; // sample every 4th pixel
        let sampleCount = 0;
        for (let i = 0; i < pixels.length; i += sampleStep) {
          lumaSum += 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
          sampleCount += 1;
        }
        const avgLuma = sampleCount > 0 ? lumaSum / sampleCount : 128;
        const isDarkTheme = avgLuma < 115;

        // Convert to high-contrast grayscale (and invert dark-mode screenshots so text is dark on light)
        for (let i = 0; i < pixels.length; i += 4) {
          let gray = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
          if (isDarkTheme) gray = 255 - gray;
          // Gentle contrast boost around midpoint
          gray = Math.max(0, Math.min(255, (gray - 128) * 1.35 + 128));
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

function parseStepIntegerToken(raw: string): number | null {
  const cleaned = raw.trim();
  // Formatted thousands: 5.891, 5,891, 12.450, 100.000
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
 * Determine whether OCR text unmistakably belongs to a mobile fitness app screenshot
 * (Garmin Connect, Samsung Health, Apple Health, Mi Fitness, Huawei Health, Zepp, Google Fit, Strava).
 * Physical smartwatch photos do NOT match these rich app UI strings, keeping them safely protected
 * from clock/date digit concatenation.
 */
function isMobileFitnessAppText(normalizedLower: string, aspectRatioHOverW: number): boolean {
  const strongPhrases = [
    'muc tieu hang ngay',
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
    'muc tieu',
    '% goal',
    'highlights',
    'steps today',
  ];
  for (const phrase of strongPhrases) {
    if (normalizedLower.includes(phrase)) return true;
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

  // Phone screenshots are tall portrait (>= 1.35) and carry at least 2 fitness app markers
  if (aspectRatioHOverW >= 1.35 && hitCount >= 2) return true;
  return hitCount >= 3;
}

function detectDateFromAppText(
  normalizedLower: string,
  todayDate: string
): { detectedDateText: string; dateStatus: OcrDateStatus } {
  const [, monthStr, dayStr] = todayDate.split('-');
  const todayMonth = Number(monthStr);
  const todayDay = Number(dayStr);

  if (/\b(hom nay|today)\b/.test(normalizedLower)) {
    return {
      detectedDateText: normalizedLower.includes('hom nay') ? 'Hôm nay' : 'Today',
      dateStatus: 'MATCH',
    };
  }
  if (/\b(hom qua|yesterday)\b/.test(normalizedLower)) {
    return {
      detectedDateText: normalizedLower.includes('hom qua') ? 'Hôm qua' : 'Yesterday',
      dateStatus: 'MISMATCH',
    };
  }

  // Remove metric units like "3.16 km" or "4,0 km" before scanning calendar dates
  const withoutMetrics = normalizedLower.replace(/\d+[.,]\d+\s*(km|m|kcal|calo|cal|%)/g, ' ');

  // Vietnamese "9 thg 12" or "09 thang 12"
  const viDateMatch = /(\d{1,2})\s*(?:thg|thang)\s*(\d{1,2})/.exec(withoutMetrics);
  if (viDateMatch) {
    const d = Number(viDateMatch[1]);
    const m = Number(viDateMatch[2]);
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      return {
        detectedDateText: `${d}/${m}`,
        dateStatus: d === todayDay && m === todayMonth ? 'MATCH' : 'MISMATCH',
      };
    }
  }

  // Explicit DD/MM or MM/DD (ignoring step fractions like 5.662/10.000)
  const slashMatch = /(?:^|[^0-9.])(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=$|[^0-9.])/.exec(
    withoutMetrics
  );
  if (slashMatch) {
    const a = Number(slashMatch[1]);
    const b = Number(slashMatch[2]);
    if (a >= 1 && a <= 31 && b >= 1 && b <= 31) {
      const isMatch =
        (a === todayDay && b === todayMonth) || (a === todayMonth && b === todayDay);
      return {
        detectedDateText: slashMatch[0].trim(),
        dateStatus: isMatch ? 'MATCH' : 'MISMATCH',
      };
    }
  }

  return { detectedDateText: '', dateStatus: 'UNREADABLE' };
}

function extractStepsFromAppText(rawText: string): number | null {
  const rawLines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const normLines = rawLines.map((l) => stripDiacritics(l).toLowerCase());
  const fullNorm = normLines.join('\n');

  // Stop scanning below chart timeline / highlights section for hero step ring
  const isExcludedLine = (line: string): boolean =>
    /\b(trung binh|average|avg|7 ngay|last 7|per day|mot ngay trong|truoc do|previous|diem noi bat|highlights|con\s+\d|remaining)\b/.test(
      line
    );

  // 1. Fraction pattern: "5.662/10.000" (Samsung Health / Mi Fitness) -> take ONLY numerator before "/"
  for (const line of normLines) {
    if (isExcludedLine(line)) continue;
    const fracMatch = /(\d{1,3}(?:[.,]\d{3})+|\d{3,6})\s*\/\s*(\d{1,3}(?:[.,]\d{3})+|\d{3,6})/.exec(
      line
    );
    if (fracMatch) {
      const numerator = parseStepIntegerToken(fracMatch[1]);
      if (numerator !== null) return numerator;
    }
  }

  // 2. Apple Health "TONG" / "TOTAL" hero number (strictly ignoring Highlights/averages)
  for (let i = 0; i < normLines.length; i += 1) {
    if (/\b(tong|total)\b/.test(normLines[i]) && !isExcludedLine(normLines[i])) {
      for (let j = i; j <= Math.min(i + 2, normLines.length - 1); j += 1) {
        if (isExcludedLine(normLines[j])) break;
        const cleaned = normLines[j].replace(/\b\d{1,2}:\d{2}\b/g, ' ');
        const matches = cleaned.match(/\d{1,3}(?:[.,]\d{3})+|\b\d{3,6}\b/g) || [];
        for (const token of matches) {
          const val = parseStepIntegerToken(token);
          if (val !== null) return val;
        }
      }
    }
  }

  // Detect optional "% muc tieu" / "% goal" for Garmin Connect / Huawei / Zepp cross-check
  const goalPctMatch = /(\d{1,3})\s*%\s*(?:muc tieu|goal|target)/.exec(fullNorm);
  const goalPercent = goalPctMatch ? Number(goalPctMatch[1]) : null;

  // 3. Collect clean standalone hero candidates (top section before timeline/highlights)
  const heroCandidates: { value: number; lineIndex: number; hasStepLabel: boolean }[] = [];

  for (let i = 0; i < normLines.length; i += 1) {
    const line = normLines[i];
    if (isExcludedLine(line)) continue;
    if (/\b(dong thoi gian|daily timeline|diem noi bat|highlights)\b/.test(line)) break;

    const nextLine = normLines[i + 1] || '';
    const prevLine = normLines[i - 1] || '';
    // Exclude numbers sitting directly above/beside Calo, Khoang cach, Distance, Calories
    if (/^(calo|calories|kcal|khoang cach|distance)\b/.test(nextLine)) continue;
    if (/\b(calo|calories|kcal|khoang cach|distance|km|phut|min|bpm)\b/.test(line)) continue;
    if (/\b(phut|min)\b/.test(prevLine) && /\bbuoc|steps\b/.test(line)) continue; // sub-session

    // Strip clocks (21:22), dates (09/12), percentages (129%), chart ticks (4,5k / 6k), battery/nav bar
    if (i === 0 && /\b\d{1,2}:\d{2}\b/.test(line)) continue;
    const sanitized = line
      .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
      .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, ' ')
      .replace(/\d+(?:[.,]\d+)?\s*(?:%|k\b|km\b|m\b|kcal\b|calo\b|cal\b|phut\b|min\b|bpm\b)/g, ' ');

    const hasStepLabel = /\b(buoc|steps)\b/.test(line) && !/\b(muc tieu|goal|target|con|remaining)\b/.test(line);
    const tokens = sanitized.match(/\d{1,3}(?:[.,]\d{3})+|\b\d{3,6}\b/g) || [];

    for (const token of tokens) {
      const val = parseStepIntegerToken(token);
      if (val !== null) {
        // Ignore common calendar years standing alone
        if (val >= 2020 && val <= 2035 && !/[.,]/.test(token)) continue;
        heroCandidates.push({ value: val, lineIndex: i, hasStepLabel });
      }
    }
  }

  if (heroCandidates.length >= 2) {
    // Garmin Connect stacked ring: 5.891 on top, 4.560 below, with "129% muc tieu"
    if (goalPercent && goalPercent > 0) {
      for (let i = 0; i < Math.min(heroCandidates.length, 4); i += 1) {
        for (let j = i + 1; j < Math.min(heroCandidates.length, 4); j += 1) {
          const top = heroCandidates[i].value;
          const bottom = heroCandidates[j].value;
          if (bottom > 0 && Math.abs((top / bottom) * 100 - goalPercent) <= 6) {
            return top;
          }
        }
      }
    }
    // Otherwise pick first explicit step-labeled number, or the FIRST/TOP stacked hero number
    const labeled = heroCandidates.find((c) => c.hasStepLabel);
    if (labeled) return labeled.value;
    return heroCandidates[0].value;
  }

  if (heroCandidates.length === 1) {
    return heroCandidates[0].value;
  }

  return null;
}

/**
 * Smart local OCR fallback (Tesseract.js) restricted STRICTLY to mobile fitness app screenshots
 * (Garmin Connect, Samsung Health, Apple Health, Mi Fitness, etc.).
 * Returns null if the image is not unmistakably a phone fitness app screenshot (so watch-face
 * photos never suffer from clock/date concatenation).
 */
async function runLocalAppScreenshotOcr(params: {
  imageDataUrl: string;
  todayDate: string;
}): Promise<OcrVerificationResult | null> {
  try {
    const { canvasDataUrl, width, height } = await preprocessForLocalAppOcr(params.imageDataUrl);
    const aspectRatioHOverW = width > 0 ? height / width : 1;

    const Tesseract = await import('tesseract.js');
    const result = await Tesseract.recognize(canvasDataUrl, 'eng');
    const rawText = result?.data?.text || '';
    if (!rawText.trim()) return null;

    const normalizedLower = stripDiacritics(rawText).toLowerCase();
    if (!isMobileFitnessAppText(normalizedLower, aspectRatioHOverW)) {
      return null;
    }

    const steps = extractStepsFromAppText(rawText);
    if (steps === null || steps <= 0) return null;

    const { detectedDateText, dateStatus } = detectDateFromAppText(
      normalizedLower,
      params.todayDate
    );

    return {
      deviceType: 'app_screenshot',
      steps,
      detectedDateText,
      dateStatus,
      confidence: 0.78,
      source: 'tesseract',
      aiUnavailable: false,
    };
  } catch (err) {
    console.warn('[OCR Local App Fallback] Failed:', err);
    return null;
  }
}

/**
 * Primary Gemini Vision OCR via `/api/ocr/verify-steps`:
 * - Automatically retries 1 time after 1.5s on network/timeout/429/502/503/504 errors.
 * - Surfaces the real concise technical HTTP error code in parentheses for Admin diagnosis.
 * - If Gemini API still fails, automatically falls back to smart local OCR ONLY for mobile
 *   fitness app screenshots (Garmin Connect, Samsung Health, Apple Health...) while keeping
 *   physical watch faces safely protected from clock/date digit concatenation.
 */
export async function verifyStepScreenshot(params: {
  imageDataUrl: string;
  todayDate: string; // YYYY-MM-DD
  timezone: string;
}): Promise<OcrVerificationResult> {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

  let lastErrorDetail = 'Lỗi mạng: Thiết bị đang ngoại tuyến';

  if (isOnline) {
    let attemptResult = await callGeminiOcrOnce(params);

    // Automatic single retry after 1.5 seconds on transient network / 429 / 503 errors
    if (!attemptResult.ok && attemptResult.retryable) {
      await sleep(1500);
      attemptResult = await callGeminiOcrOnce(params);
    }

    if (attemptResult.ok && attemptResult.data) {
      const data = attemptResult.data;
      const deviceType: OcrDeviceType =
        data.deviceType === 'watch_photo' || data.deviceType === 'app_screenshot'
          ? data.deviceType
          : 'app_screenshot';

      const steps =
        typeof data.steps === 'number' && Number.isFinite(data.steps) && data.steps > 0
          ? Math.round(data.steps)
          : null;

      const dateStatus: OcrDateStatus =
        data.dateStatus === 'MATCH' ||
        data.dateStatus === 'MISMATCH' ||
        data.dateStatus === 'UNREADABLE'
          ? data.dateStatus
          : 'UNREADABLE';

      const detectedDateText =
        typeof data.detectedDateText === 'string' ? data.detectedDateText.trim() : '';

      const confidence =
        typeof data.confidence === 'number' && Number.isFinite(data.confidence)
          ? Math.max(0, Math.min(1, data.confidence))
          : 0.9;

      return {
        deviceType,
        steps,
        detectedDateText,
        dateStatus,
        confidence,
        source: 'gemini',
        aiUnavailable: false,
      };
    }

    lastErrorDetail = attemptResult.errorDetail || 'Lỗi không xác định từ máy chủ AI';
  }

  // Gemini API unavailable after retry -> attempt smart local OCR strictly for mobile fitness app screenshots
  const localAppResult = await runLocalAppScreenshotOcr({
    imageDataUrl: params.imageDataUrl,
    todayDate: params.todayDate,
  });

  if (localAppResult && localAppResult.steps && localAppResult.steps > 0) {
    return {
      ...localAppResult,
      fallbackNotice: `Gemini AI tạm lỗi (${lastErrorDetail}) — đã tự động đọc cục bộ từ ảnh app điện thoại`,
    };
  }

  return {
    steps: null,
    detectedDateText: '',
    dateStatus: 'UNREADABLE',
    confidence: 0,
    source: 'gemini',
    aiUnavailable: true,
    errorMessage: `${AI_DISCONNECTED_PREFIX} (${lastErrorDetail})`,
  };
}
