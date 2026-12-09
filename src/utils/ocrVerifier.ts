import { OcrDateStatus, OcrDeviceType, OcrVerificationResult } from '../types/wacom';

export const AI_DISCONNECTED_MESSAGE = '⚠️ Mất kết nối AI, vui lòng thử lại sau vài giây';

/**
 * Gemini Vision OCR via server-side `/api/ocr/verify-steps`.
 * Never falls back to offline Tesseract guessing (which can accidentally concatenate
 * watch-face dates & digital clock times like "Thứ 4 9" + "19:14" into bogus 49,149 steps).
 * If the AI API cannot be reached, returns `aiUnavailable: true` so the user can retry cleanly.
 */
export async function verifyStepScreenshot(params: {
  imageDataUrl: string;
  todayDate: string; // YYYY-MM-DD
  timezone: string;
}): Promise<OcrVerificationResult> {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

  if (!isOnline) {
    return {
      steps: null,
      detectedDateText: '',
      dateStatus: 'UNREADABLE',
      confidence: 0,
      source: 'gemini',
      aiUnavailable: true,
      errorMessage: AI_DISCONNECTED_MESSAGE,
    };
  }

  try {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 25000);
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

    if (!res.ok) {
      return {
        steps: null,
        detectedDateText: '',
        dateStatus: 'UNREADABLE',
        confidence: 0,
        source: 'gemini',
        aiUnavailable: true,
        errorMessage: AI_DISCONNECTED_MESSAGE,
      };
    }

    const data = (await res.json()) as Partial<OcrVerificationResult>;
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
  } catch (err) {
    console.warn('[OCR] Server Gemini Vision unreachable:', err);
    return {
      steps: null,
      detectedDateText: '',
      dateStatus: 'UNREADABLE',
      confidence: 0,
      source: 'gemini',
      aiUnavailable: true,
      errorMessage: AI_DISCONNECTED_MESSAGE,
    };
  }
}
