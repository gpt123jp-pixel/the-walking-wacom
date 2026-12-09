import { OcrDateStatus, OcrVerificationResult } from '../types/wacom';

/**
 * Primary AI Vision OCR via server-side Gemini Vision (/api/ocr/verify-steps)
 * with automatic offline/network fallback to client-side tesseract.js.
 */
export async function verifyStepScreenshot(params: {
  imageDataUrl: string;
  todayDate: string; // YYYY-MM-DD
  timezone: string;
}): Promise<OcrVerificationResult> {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

  if (isOnline) {
    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 18000);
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

      if (res.ok) {
        const data = (await res.json()) as Partial<OcrVerificationResult>;
        return {
          steps:
            typeof data.steps === 'number' && Number.isFinite(data.steps)
              ? Math.round(data.steps)
              : null,
          detectedDateText:
            typeof data.detectedDateText === 'string' ? data.detectedDateText : '',
          dateStatus:
            data.dateStatus === 'MATCH' ||
            data.dateStatus === 'MISMATCH' ||
            data.dateStatus === 'UNREADABLE'
              ? data.dateStatus
              : 'UNREADABLE',
          confidence:
            typeof data.confidence === 'number' && Number.isFinite(data.confidence)
              ? data.confidence
              : 0.85,
          source: 'gemini',
        };
      }
    } catch (err) {
      console.warn('[OCR] Server Gemini Vision unreachable, falling back to Tesseract.js:', err);
    }
  }

  return runOfflineTesseractFallback(params.imageDataUrl, params.todayDate);
}

/**
 * Offline fallback using lazy-loaded tesseract.js directly in the browser.
 */
async function runOfflineTesseractFallback(
  imageDataUrl: string,
  todayDate: string
): Promise<OcrVerificationResult> {
  try {
    const Tesseract = await import('tesseract.js');
    const { data } = await Tesseract.recognize(imageDataUrl, 'eng+vie');
    const rawText = (data.text || '').trim();
    const confidence = Math.max(0, Math.min(1, (data.confidence || 50) / 100));

    const steps = extractStepsFromRawText(rawText);
    const { dateStatus, detectedDateText } = detectDateStatusFromRawText(rawText, todayDate);

    return {
      steps,
      detectedDateText,
      dateStatus,
      confidence,
      source: 'tesseract',
    };
  } catch (err) {
    console.warn('[OCR] Tesseract fallback failed:', err);
    return {
      steps: null,
      detectedDateText: '',
      dateStatus: 'UNREADABLE',
      confidence: 0,
      source: 'tesseract',
    };
  }
}

/**
 * Strip all numbers adjacent to measurement units (km, m, kcal, cal, phút, min, giờ, hr, bước, steps, %, bpm)
 * so decimals like "3.16 km" are NEVER misread as calendar dates (16/3 or 3/16).
 */
function stripMeasurementTokens(text: string): string {
  return (
    text
      // Remove numbers followed by units (e.g., "3.16 km", "245 kcal", "45 phút", "4803 bước", "85%")
      .replace(
        /\b\d+(?:[.,]\d+)?\s*(?:km|m|mi|kcal|cal|phút|phut|mins?|giờ|gio|hrs?|h|bước|buoc|steps?|%|bpm)\b/gi,
        ' '
      )
      // Remove standalone clock times like "08:30" or "20:15"
      .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
      // Remove standalone decimal metrics like "3.16" or "12,5" that use a dot/comma with 1-2 decimal digits (not 4-digit year dates)
      .replace(/\b\d{1,3}[.,]\d{1,2}\b(?!\s*[/.-]\s*\d{2,4})/g, ' ')
  );
}

/**
 * Extract the primary daily total step count:
 * - Prioritize the largest step integer next to "Bước" / "Steps" or above "Hôm nay" / hourly chart.
 * - Down-rank smaller workout/activity sub-session numbers below "Hoạt động" / "Activity" / "Workout".
 */
function extractStepsFromRawText(text: string): number | null {
  if (!text) return null;
  const candidates: Array<{ value: number; score: number }> = [];
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const activitySectionIdx = lines.findIndex((l) =>
    /(hoạt động|hoat dong|\bactivities\b|\bactivity\b|\bworkouts?\b|phiên tập|lịch sử)/i.test(l)
  );
  const todayLineIdx = lines.findIndex((l) => /(hôm nay|hom nay|\btoday\b|今日|今天)/i.test(l));

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lower = line.toLowerCase();
    const isBelowActivity = activitySectionIdx !== -1 && i > activitySectionIdx;
    const isNearTodayHeader = todayLineIdx !== -1 && Math.abs(i - todayLineIdx) <= 2;
    const isTopHalf = i < Math.max(4, Math.ceil(lines.length * 0.55));

    // Remove measurement units that are definitely NOT steps (km, kcal, cal, phút, min, giờ, hr, %, bpm)
    const sanitizedLine = line
      .replace(/\b\d+(?:[.,]\d+)?\s*(?:km|mi|kcal|cal|phút|phut|mins?|giờ|gio|hrs?|%|bpm)\b/gi, ' ')
      .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ');

    const hasStepKeyword = /(step|bước|buoc|歩|步)/.test(lower);
    const hasGoalNoise = /(target|mục tiêu|muc tieu|goal|đã đặt)/.test(lower);

    // Match thousand-grouped numbers like 8,450 / 12.345 or 3-6 digit integers like 4803
    const matches = sanitizedLine.match(/\b\d{1,3}(?:[.,]\d{3})+\b|\b\d{3,6}\b/g) || [];
    for (const raw of matches) {
      const cleaned = raw.replace(/[.,]/g, '');
      const val = parseInt(cleaned, 10);
      if (!Number.isFinite(val) || val < 100 || val > 150000) continue;
      // Ignore obvious calendar years (2020..2035)
      if (val >= 2020 && val <= 2035 && !raw.includes(',') && !raw.includes('.')) continue;

      let score = 2;
      if (hasStepKeyword) score += 6;
      if (isNearTodayHeader) score += 5;
      if (isTopHalf) score += 3;
      if (raw.includes(',') || raw.includes('.')) score += 2;
      if (val >= 1000 && val <= 50000) score += 3;
      if (hasGoalNoise) score -= 5;
      if (isBelowActivity) score -= 8;

      candidates.push({ value: val, score });
    }
  }

  if (candidates.length === 0) return null;
  // Prefer highest score; among top-scoring candidates prefer the largest total step count
  candidates.sort((a, b) => b.score - a.score || b.value - a.value);
  return candidates[0].value;
}

function detectDateStatusFromRawText(
  text: string,
  todayDate: string
): { dateStatus: OcrDateStatus; detectedDateText: string } {
  const [yearStr, monthStr, dayStr] = todayDate.split('-');
  const todayYear = Number(yearStr);
  const todayMonth = Number(monthStr);
  const todayDay = Number(dayStr);

  // PRIORITY 1: Relative "Today" keywords immediately confirm MATCH
  if (/(hôm nay|hom nay|\btoday\b|今日|今天)/i.test(text)) {
    const m = text.match(/(hôm nay|hom nay|today|今日|今天)/i);
    return {
      dateStatus: 'MATCH',
      detectedDateText: m ? m[0] : 'Hôm nay',
    };
  }

  if (/(hôm qua|hom qua|\byesterday\b|昨日|昨天)/i.test(text)) {
    const m = text.match(/(hôm qua|hom qua|yesterday|昨日|昨天)/i);
    return {
      dateStatus: 'MISMATCH',
      detectedDateText: m ? m[0] : 'Hôm qua',
    };
  }

  // Strip measurement values (e.g., "3.16 km", "45 min", "320 kcal", "4803 bước") before any calendar regex
  const cleanText = stripMeasurementTokens(text);
  const cleanLower = cleanText.toLowerCase();

  // PRIORITY 2A: Vietnamese "D thg M" / "DD thg MM" / "D tháng M" (e.g. "9 thg 12", "09 thg 12")
  const viThgMatch = cleanLower.match(/\b(\d{1,2})\s*(?:thg|tháng|thang)\.?\s*(\d{1,2})\b/i);
  if (viThgMatch) {
    const d = Number(viThgMatch[1]);
    const m = Number(viThgMatch[2]);
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      const label = `${d} thg ${m}`;
      return d === todayDay && m === todayMonth
        ? { dateStatus: 'MATCH', detectedDateText: label }
        : { dateStatus: 'MISMATCH', detectedDateText: label };
    }
  }

  // PRIORITY 2B: Vietnamese "Ngày D/M" or "Ngày D-M"
  const viNgayMatch = cleanLower.match(/ng[àa]y\s*(\d{1,2})\s*[/\-]\s*(\d{1,2})\b/i);
  if (viNgayMatch) {
    const d = Number(viNgayMatch[1]);
    const m = Number(viNgayMatch[2]);
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      const label = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
      return d === todayDay && m === todayMonth
        ? { dateStatus: 'MATCH', detectedDateText: label }
        : { dateStatus: 'MISMATCH', detectedDateText: label };
    }
  }

  // PRIORITY 2C: ISO YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = cleanText.match(/\b(20\d{2})[/\-](\d{1,2})[/\-](\d{1,2})\b/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const label = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
      return y === todayYear && m === todayMonth && d === todayDay
        ? { dateStatus: 'MATCH', detectedDateText: label }
        : { dateStatus: 'MISMATCH', detectedDateText: label };
    }
  }

  // PRIORITY 2D: English month names — both "Dec 9" and "9 Dec"
  const monthNames = [
    'jan',
    'feb',
    'mar',
    'apr',
    'may',
    'jun',
    'jul',
    'aug',
    'sep',
    'oct',
    'nov',
    'dec',
  ];
  const monthFirstRegex = new RegExp(`\\b(${monthNames.join('|')})[a-z]*\\.?\\s+(\\d{1,2})\\b`, 'i');
  const dayFirstRegex = new RegExp(`\\b(\\d{1,2})\\s+(${monthNames.join('|')})[a-z]*\\.?\\b`, 'i');

  const enMatch1 = cleanLower.match(monthFirstRegex);
  if (enMatch1) {
    const mIdx = monthNames.indexOf(enMatch1[1].slice(0, 3)) + 1;
    const dNum = Number(enMatch1[2]);
    if (dNum >= 1 && dNum <= 31) {
      const label = `${String(dNum).padStart(2, '0')}/${String(mIdx).padStart(2, '0')}`;
      return mIdx === todayMonth && dNum === todayDay
        ? { dateStatus: 'MATCH', detectedDateText: label }
        : { dateStatus: 'MISMATCH', detectedDateText: label };
    }
  }

  const enMatch2 = cleanLower.match(dayFirstRegex);
  if (enMatch2) {
    const dNum = Number(enMatch2[1]);
    const mIdx = monthNames.indexOf(enMatch2[2].slice(0, 3)) + 1;
    if (dNum >= 1 && dNum <= 31) {
      const label = `${String(dNum).padStart(2, '0')}/${String(mIdx).padStart(2, '0')}`;
      return mIdx === todayMonth && dNum === todayDay
        ? { dateStatus: 'MATCH', detectedDateText: label }
        : { dateStatus: 'MISMATCH', detectedDateText: label };
    }
  }

  // PRIORITY 2E: Strict numeric calendar date with `/` or `-` ONLY (never a decimal dot like "3.16")
  const slashDateMatch = cleanText.match(/\b(\d{1,2})[/\-](\d{1,2})(?:[/\-](20\d{2}|\d{2}))?\b/);
  if (slashDateMatch) {
    const a = Number(slashDateMatch[1]);
    const b = Number(slashDateMatch[2]);
    const validDM = a >= 1 && a <= 31 && b >= 1 && b <= 12;
    const validMD = a >= 1 && a <= 12 && b >= 1 && b <= 31;
    if (validDM || validMD) {
      const matchesDM = a === todayDay && b === todayMonth;
      const matchesMD = a === todayMonth && b === todayDay;
      if (matchesDM || matchesMD) {
        return { dateStatus: 'MATCH', detectedDateText: `${dayStr}/${monthStr}` };
      }
      return {
        dateStatus: 'MISMATCH',
        detectedDateText: `${String(a).padStart(2, '0')}/${String(b).padStart(2, '0')}`,
      };
    }
  }

  return { dateStatus: 'UNREADABLE', detectedDateText: '' };
}
