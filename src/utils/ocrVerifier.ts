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
 * Strip all numbers adjacent to measurement units, watch complications (temp, battery, HR, VO2, UV/AQI),
 * and digital clock strings so decimals like "3.16 km" / "4,0 km" or "19:14 00" are NEVER misread as dates or steps.
 */
function stripMeasurementTokens(text: string): string {
  return (
    text
      // Remove numbers followed by units (e.g., "3.16 km", "4,0 km", "245 kcal", "1.232 Calo", "45 phút", "4803 bước", "92%", "24°C")
      .replace(
        /\b\d+(?:[.,]\d+)?\s*(?:km|m|mi|kcal|calo|calories?|cal|phút|phut|mins?|giờ|gio|hrs?|h|bước|buoc|steps?|%|bpm|°\s*[cf]?)\b/gi,
        ' '
      )
      // Remove watch complication labels followed by numbers (VO2 Max 45, AQI 42, UV 3, HR 70)
      .replace(/\b(?:vo2\s*(?:max)?|aqi|uv|hr|bpm|bat|battery)\s*[:.]?\s*\d+(?:[.,]\d+)?\b/gi, ' ')
      // Remove horizontal clock times with optional seconds or AM/PM ("19:14", "19:14:00", "19:14 00", "08:30 AM")
      .replace(/\b\d{1,2}:\d{2}(?:[:\s]\d{2})?\s*(?:am|pm)?\b/gi, ' ')
      // Remove standalone 6-digit HHMMSS clock strings (e.g., "191400")
      .replace(/\b(?:[01]\d|2[0-3])[0-5]\d[0-5]\d\b/g, ' ')
      // Remove standalone decimal metrics like "3.16" or "4,0" with 1-2 decimal digits (not 4-digit years)
      .replace(/\b\d{1,3}[.,]\d{1,2}\b(?!\s*[/.-]\s*\d{2,4})/g, ' ')
  );
}

const HIGHLIGHTS_OR_STATS_LINE_RE =
  /(điểm nổi bật|diem noi bat|\bhighlights?\b|trung bình|trung binh|\baverage\b|\bavg\b|một ngày|mot ngay|trong\s+\d+\s+ngày|per\s+day|daily\s+avg|last\s+\d+\s+days?|past\s+\d+\s+days?|trước đó|truoc do|\bprevious\b|tuần trước|tuan truoc|tháng trước|thang truoc|xu hướng|xu huong|\btrends?\b)/i;

const GOAL_OR_REMAINING_LINE_RE =
  /(mục tiêu|muc tieu|\btarget\b|\bgoal\b|còn\s+lại|con\s+lai|còn\s+thiếu|con\s+thieu|\bcòn\b|\bremaining\b|\bto\s+go\b|\bleft\b|cần\s+thêm|can\s+them|đã\s+đặt|da\s+dat)/i;

const ACTIVITY_SECTION_RE =
  /(hoạt động|hoat dong|\bactivities\b|\bactivity\b|\bworkouts?\b|phiên tập|phien tap|buổi tập|buoi tap|lịch sử|lich su)/i;

const SUB_SESSION_DURATION_RE = /\b\d+\s*(?:phút|phut|mins?|giờ|gio|hrs?)\b/i;

const WATCH_COMPLICATION_ONLY_RE =
  /(?:\b(?:vo2|aqi|uv|kcal|calo|calories?|bpm|battery|bat)\b|°\s*[cf]?|❤️|♥)/i;

const ROUND_AXIS_TICKS = new Set([
  500, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 12000, 15000,
  20000, 25000, 30000,
]);

function parseGroupedStepInteger(raw: string): number | null {
  const cleaned = raw.replace(/[.,\s]/g, '');
  const val = parseInt(cleaned, 10);
  if (!Number.isFinite(val) || val < 100 || val > 150000) return null;
  // Ignore obvious calendar years (2020..2035) when unformatted
  if (val >= 2020 && val <= 2035 && !raw.includes(',') && !raw.includes('.')) return null;
  return val;
}

/**
 * Extract the actual daily total step count across smartwatches & mobile fitness apps:
 * - Excludes digital clocks (horizontal 19:14 / 19:14 00 / 191400 and 2-line stacked 20 / 47),
 *   watch complications (temp, battery, HR, VO2, calories, km, UV/AQI), goal denominators (/10.000),
 *   small checkmark goal numbers below stacked hero counts, Highlights averages, and workout sub-sessions.
 * - Cross-checks "% mục tiêu" / "% of goal" against stacked (hero, goal) pairs (e.g., 5.891 / 4.560 ≈ 129%).
 */
function extractStepsFromRawText(text: string): number | null {
  if (!text) return null;
  const candidates: Array<{ value: number; score: number; lineIdx: number }> = [];
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Detect stacked 2-line digital clock (e.g., line i = "20", line i+1 = "47") so neither line is misused
  const stackedClockLines = new Set<number>();
  for (let i = 0; i + 1 < lines.length; i++) {
    if (/^(?:[01]?\d|2[0-3])$/.test(lines[i]) && /^[0-5]\d$/.test(lines[i + 1])) {
      stackedClockLines.add(i);
      stackedClockLines.add(i + 1);
    }
  }

  // Detect optional "% mục tiêu" / "% of goal" for deterministic cross-check on stacked app rings
  const pctMatch = text.match(/(\d{2,3})\s*%\s*(?:mục tiêu|muc tieu|of\s+goal|goal|target|hoàn thành)?/i);
  const goalPctHint = pctMatch ? Number(pctMatch[1]) : null;

  // Locate lower sections whose numbers must be strictly ignored
  const highlightsSectionIdx = lines.findIndex((l) =>
    /(điểm nổi bật|diem noi bat|\bhighlights?\b|xu hướng|xu huong|\btrends?\b)/i.test(l)
  );
  const activitySectionIdx = lines.findIndex((l) => ACTIVITY_SECTION_RE.test(l));

  // Locate high-priority header anchors in upper portion of image
  const totalHeaderIdx = lines.findIndex((l) => /^\s*(tổng|tong|\btotal\b)\b/i.test(l));
  const todayLineIdx = lines.findIndex((l) =>
    /(hôm nay|hom nay|\btoday\b|今日|今天|\b\d{1,2}\s*(?:thg|tháng|thang)\.?\s*\d{1,2}\b)/i.test(l)
  );

  const cutoffCandidates = [highlightsSectionIdx, activitySectionIdx].filter((idx) => idx > 0);
  const lowerSectionCutoff = cutoffCandidates.length > 0 ? Math.min(...cutoffCandidates) : lines.length;

  for (let i = 0; i < lines.length; i++) {
    if (i >= lowerSectionCutoff) break;
    if (stackedClockLines.has(i)) continue;

    const line = lines[i];
    const prevLine = i > 0 ? lines[i - 1] : '';
    const nextLine = i + 1 < lines.length ? lines[i + 1] : '';
    const lower = line.toLowerCase();

    // Exclude lines belonging to statistical averages / multi-day summaries (including wrapped lines)
    if (HIGHLIGHTS_OR_STATS_LINE_RE.test(line)) continue;
    if (
      /(trung bình|trung binh|\baverage\b|\bavg\b)\s*$/i.test(prevLine) ||
      /^\s*(một ngày|mot ngay|trong\s+\d+\s+ngày|per\s+day|last\s+\d+\s+days?|trước đó|truoc do|\bprevious\b)/i.test(
        nextLine
      )
    ) {
      continue;
    }

    // Exclude individual workout sub-session lines (e.g., "17 phút 520 bước")
    if (SUB_SESSION_DURATION_RE.test(line) && /(bước|buoc|steps?)/i.test(line)) continue;

    // Exclude lines that are purely watch complications (Calories, HR, VO2, Temp, AQI) without step keywords
    if (WATCH_COMPLICATION_ONLY_RE.test(line) && !/(step|bước|buoc|👣|👟|🚶)/i.test(line)) {
      continue;
    }

    // Exclude checkmark/flag/trophy goal sub-lines inside rings (e.g., "✓ 4.560" on Garmin Connect)
    const isCheckmarkGoalLine = /^[✓✔☑🚩🏆🎯]/.test(line) || /[✓✔☑🚩🏆🎯]\s*\d/.test(line);

    // 1) Detect explicit progress fraction like "5.662/10.000" or "5,662 / 10,000 bước"
    const fractionRegex = /(\d{1,3}(?:[.,]\d{3})+|\d{3,6})\s*\/\s*(\d{1,3}(?:[.,]\d{3})+|\d{3,6})/g;
    let fracMatch: RegExpExecArray | null;
    let matchedFractionOnLine = false;
    while ((fracMatch = fractionRegex.exec(line)) !== null) {
      const numeratorVal = parseGroupedStepInteger(fracMatch[1]);
      if (numeratorVal !== null) {
        matchedFractionOnLine = true;
        let score = 22;
        if (i < Math.max(4, Math.ceil(lines.length * 0.45))) score += 5;
        if (/(step|bước|buoc|歩|步)/i.test(line) || /(step|bước|buoc|歩|步)/i.test(nextLine)) {
          score += 4;
        }
        candidates.push({ value: numeratorVal, score, lineIdx: i });
      }
    }

    // Strip every slash denominator (e.g., "/10.000", "/ 8,000", "/6000") so goals are NEVER picked
    let sanitizedLine = line
      .replace(/\/\s*\d{1,3}(?:[.,]\d{3})+\b/g, ' ')
      .replace(/\/\s*\d{2,6}\b/g, ' ');

    // Strip target / goal / remaining phrases
    sanitizedLine = sanitizedLine
      .replace(
        /(?:mục tiêu|muc tieu|\btarget\b|\bgoal\b|còn\s+lại|con\s+lai|còn\s+thiếu|con\s+thieu|\bcòn\b|\bremaining\b|cần\s+thêm|can\s+them)[:\s]*\d{1,3}(?:[.,]\d{3})*\b/gi,
        ' '
      )
      .replace(
        /\b\d{1,3}(?:[.,]\d{3})*\s*(?:bước|buoc|steps?)?\s*(?:nữa|nua|còn\s+lại|con\s+lai|remaining|to\s+go|left)\b/gi,
        ' '
      );

    // Strip checkmark-prefixed goal numbers (e.g. "✓ 4.560")
    sanitizedLine = sanitizedLine.replace(/[✓✔☑🚩🏆🎯]\s*\d{1,3}(?:[.,]\d{3})*\b/g, ' ');

    if (!matchedFractionOnLine && (GOAL_OR_REMAINING_LINE_RE.test(line) || isCheckmarkGoalLine)) {
      continue;
    }

    // Remove non-step measurement units & watch clocks (including "19:14 00", "191400", "1.232 Calo", "4,0 km")
    sanitizedLine = sanitizedLine
      .replace(
        /\b\d+(?:[.,]\d+)?\s*(?:km|m|mi|kcal|calo|calories?|cal|phút|phut|mins?|giờ|gio|hrs?|h|%|bpm|°\s*[cf]?)\b/gi,
        ' '
      )
      .replace(/\b(?:vo2\s*(?:max)?|aqi|uv|hr)\s*[:.]?\s*\d+(?:[.,]\d+)?\b/gi, ' ')
      .replace(/\b\d{1,2}:\d{2}(?:[:\s]\d{2})?\s*(?:am|pm)?\b/gi, ' ')
      .replace(/\b(?:[01]\d|2[0-3])[0-5]\d[0-5]\d\b/g, ' ')
      .replace(/\b(?:[01]\d|2[0-3])[0-5]\d\s*(?:am|pm)\b/gi, ' ');

    const isDirectlyUnderTotal =
      totalHeaderIdx !== -1 && (i === totalHeaderIdx || i === totalHeaderIdx + 1);
    const isDirectlyAboveToday =
      todayLineIdx !== -1 && i <= todayLineIdx && todayLineIdx - i <= 2;
    const isNearTodayHeader = todayLineIdx !== -1 && Math.abs(i - todayLineIdx) <= 2;
    const isTopSection = i < Math.max(4, Math.ceil(lines.length * 0.45));
    const hasStepKeyword = /(step|bước|buoc|歩|步|👣|👟|🚶)/.test(lower);
    const neighborHasStepKeyword = /(step|bước|buoc|歩|步|👣|👟|🚶)/i.test(prevLine) ||
      /(step|bước|buoc|歩|步|👣|👟|🚶)/i.test(nextLine);

    const matches = sanitizedLine.match(/\b\d{1,3}(?:[.,]\d{3})+\b|\b\d{3,6}\b/g) || [];
    for (const raw of matches) {
      const val = parseGroupedStepInteger(raw);
      if (val === null) continue;

      let score = 2;
      if (isDirectlyUnderTotal) score += 14;
      if (isDirectlyAboveToday) score += 10;
      else if (isNearTodayHeader) score += 5;
      if (isTopSection) score += 6;
      if (hasStepKeyword) score += 7;
      else if (neighborHasStepKeyword) score += 4;
      if (raw.includes(',') || raw.includes('.')) score += 3;
      if (val >= 500 && val <= 50000) score += 2;

      if (
        ROUND_AXIS_TICKS.has(val) &&
        !hasStepKeyword &&
        !isDirectlyUnderTotal &&
        !matchedFractionOnLine
      ) {
        score -= 7;
      }

      candidates.push({ value: val, score, lineIdx: i });
    }
  }

  if (candidates.length === 0) return null;

  // Cross-check "% mục tiêu" against adjacent stacked candidates (e.g. Garmin Connect: 5.891 over 4.560 with "129% mục tiêu")
  if (goalPctHint && goalPctHint >= 10 && goalPctHint <= 500) {
    // Also collect any excluded checkmark goal numbers as potential denominators for ratio cross-check
    const rawNumsOnTop = lines
      .slice(0, lowerSectionCutoff)
      .flatMap((ln) => (ln.match(/\b\d{1,3}(?:[.,]\d{3})+\b|\b\d{3,5}\b/g) || []))
      .map(parseGroupedStepInteger)
      .filter((v): v is number => v !== null && v >= 500);

    for (const cand of candidates) {
      for (const denom of rawNumsOnTop) {
        if (denom === cand.value) continue;
        const pct = (cand.value / denom) * 100;
        if (Math.abs(pct - goalPctHint) <= 3.5) {
          cand.score += 18;
          break;
        }
      }
    }
  }

  // Highest score wins; on ties, prefer the number closer to the top of the screen
  candidates.sort((a, b) => b.score - a.score || a.lineIdx - b.lineIdx || b.value - a.value);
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
  const dow = new Date(Date.UTC(todayYear, todayMonth - 1, todayDay)).getUTCDay();

  const enWeekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const jaWeekdays = ['日', '月', '火', '水', '木', '金', '土'];
  const todayEnWd = enWeekdays[dow];
  const todayJaWd = jaWeekdays[dow];
  const todayViNum = dow === 0 ? 0 : dow + 1; // 2..7 for Mon..Sat, 0 for Sun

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

  // Strip measurement values & clocks (e.g., "3.16 km", "4,0 km", "19:14 00") before any calendar regex
  const cleanText = stripMeasurementTokens(text);
  const cleanLower = cleanText.toLowerCase();

  // PRIORITY 2A: CJK "M月D日" (e.g., "12月9日")
  const cjkMdMatch = cleanText.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
  if (cjkMdMatch) {
    const m = Number(cjkMdMatch[1]);
    const d = Number(cjkMdMatch[2]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const label = `${m}月${d}日`;
      return m === todayMonth && d === todayDay
        ? { dateStatus: 'MATCH', detectedDateText: label }
        : { dateStatus: 'MISMATCH', detectedDateText: label };
    }
  }

  // PRIORITY 2B: Japanese watch face "D日 <kanji weekday>" (e.g., "9日 水")
  const jaDayWdMatch = cleanText.match(/(\d{1,2})\s*日\s*([日月火水木金土])/);
  if (jaDayWdMatch) {
    const d = Number(jaDayWdMatch[1]);
    const wd = jaDayWdMatch[2];
    const label = `${d}日 ${wd}`;
    return d === todayDay && wd === todayJaWd
      ? { dateStatus: 'MATCH', detectedDateText: label }
      : { dateStatus: 'MISMATCH', detectedDateText: label };
  }

  // PRIORITY 2C: Vietnamese "D thg M" / "DD thg MM" / "D tháng M" (e.g. "9 thg 12")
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

  // PRIORITY 2D: Vietnamese "Ngày D/M" or "Ngày D-M"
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

  // PRIORITY 2E: ISO YYYY-MM-DD or YYYY/MM/DD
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

  // PRIORITY 2F: English month names — both "Dec 9" and "9 Dec"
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

  // PRIORITY 2G: Numeric MM/DD or DD/MM with optional weekday ("12/09 WED", "09/12 T4", "12/9", "9/12")
  const slashDateMatch = cleanText.match(
    /\b(\d{1,2})[/\-](\d{1,2})(?:[/\-](20\d{2}|\d{2}))?(?:\s+(sun|mon|tue|wed|thu|fri|sat|cn|t[2-7]))?\b/i
  );
  if (slashDateMatch) {
    const a = Number(slashDateMatch[1]);
    const b = Number(slashDateMatch[2]);
    const validDM = a >= 1 && a <= 31 && b >= 1 && b <= 12;
    const validMD = a >= 1 && a <= 12 && b >= 1 && b <= 31;
    if (validDM || validMD) {
      const matchesDM = a === todayDay && b === todayMonth;
      const matchesMD = a === todayMonth && b === todayDay;
      const wdSuffix = slashDateMatch[4] ? ` ${slashDateMatch[4].toUpperCase()}` : '';
      if (matchesDM || matchesMD) {
        return { dateStatus: 'MATCH', detectedDateText: `${dayStr}/${monthStr}${wdSuffix}` };
      }
      return {
        dateStatus: 'MISMATCH',
        detectedDateText: `${String(a).padStart(2, '0')}/${String(b).padStart(2, '0')}${wdSuffix}`,
      };
    }
  }

  // PRIORITY 2H: English watch face weekday + day ("WED 9", "9 WED")
  const enWdDayMatch =
    cleanLower.match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\s+(\d{1,2})\b/i) ||
    cleanLower.match(/\b(\d{1,2})\s+(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/i);
  if (enWdDayMatch) {
    const isWdFirst = /^[a-z]/i.test(enWdDayMatch[1]);
    const wd = (isWdFirst ? enWdDayMatch[1] : enWdDayMatch[2]).slice(0, 3).toLowerCase();
    const dNum = Number(isWdFirst ? enWdDayMatch[2] : enWdDayMatch[1]);
    if (dNum >= 1 && dNum <= 31) {
      const label = `${wd.toUpperCase()} ${dNum}`;
      return wd === todayEnWd && dNum === todayDay
        ? { dateStatus: 'MATCH', detectedDateText: label }
        : { dateStatus: 'MISMATCH', detectedDateText: label };
    }
  }

  // PRIORITY 2I: Vietnamese watch face compact weekday + optional day ("Thứ 4 9", "T4 9", "Th 4", "CN 9")
  const viWdMatch = cleanLower.match(
    /\b(?:(thứ|thu|th)\s*([2-7])|t([2-7])|(chủ nhật|chu nhat|cn))(?:\s+(\d{1,2}))?\b/i
  );
  if (viWdMatch) {
    const numStr = viWdMatch[2] || viWdMatch[3];
    const isSun = Boolean(viWdMatch[4]);
    const detectedViNum = isSun ? 0 : Number(numStr);
    const detectedDay = viWdMatch[5] ? Number(viWdMatch[5]) : null;
    const label = viWdMatch[0].trim();
    const wdMatches = detectedViNum === todayViNum;
    const dayMatches = detectedDay === null || (detectedDay >= 1 && detectedDay <= 31 && detectedDay === todayDay);
    if (wdMatches && dayMatches) {
      return { dateStatus: 'MATCH', detectedDateText: label };
    }
    if (detectedDay !== null && detectedDay >= 1 && detectedDay <= 31) {
      return { dateStatus: 'MISMATCH', detectedDateText: label };
    }
  }

  return { dateStatus: 'UNREADABLE', detectedDateText: '' };
}
