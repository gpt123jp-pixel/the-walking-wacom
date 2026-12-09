import { SQUAD_COLORS } from '../config/gameRules';
import { Member, ScoreBreakdown, SharePayload, WeatherData } from '../types/wacom';
import { calculateTodayTarget, releaseCanvas } from './scoring';

export interface OneTapShareResult {
  mode: 'native_share' | 'desktop_fallback' | 'cancelled';
  message: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Draws the official 5-cone radial Wacom logo on oil-yellow parchment paper (#F6E3BA)
 */
function drawWacomParchmentBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, size, size, Math.round(size * 0.21));
  ctx.fillStyle = '#F6E3BA';
  ctx.fill();
  ctx.strokeStyle = '#C9B182';
  ctx.lineWidth = Math.max(1.5, size * 0.022);
  ctx.stroke();

  const scale = size / 96;
  const cx = x + size / 2;
  const cy = y + size / 2 + 0.5 * scale;

  const cones = [
    { angleDeg: -92, L: 29.4 * scale, rx: 10.0 * scale, ry: 5.4 * scale, color: '#F9D00E' },
    { angleDeg: -19, L: 30.6 * scale, rx: 10.5 * scale, ry: 5.8 * scale, color: '#00ADE3' },
    { angleDeg: 50, L: 28.5 * scale, rx: 9.7 * scale, ry: 5.5 * scale, color: '#7B429B' },
    { angleDeg: 124, L: 29.7 * scale, rx: 10.2 * scale, ry: 5.7 * scale, color: '#E10E75' },
    { angleDeg: -162, L: 28.8 * scale, rx: 9.9 * scale, ry: 5.4 * scale, color: '#8FC341' },
  ];

  ctx.translate(cx, cy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  cones.forEach((c) => {
    ctx.save();
    ctx.rotate((c.angleDeg * Math.PI) / 180);
    const xt = c.L - (c.ry * c.ry) / c.L;
    const yt = c.rx * Math.sqrt(Math.max(0.05, 1 - (c.ry / c.L) * (c.ry / c.L)));

    const grad = ctx.createLinearGradient(0, -c.rx, 0, c.rx);
    grad.addColorStop(0, '#F7F1E2');
    grad.addColorStop(0.5, '#D7CEBC');
    grad.addColorStop(1, '#9C9280');

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(xt, -yt);
    ctx.lineTo(c.L, 0);
    ctx.lineTo(xt, yt);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = '#2B241B';
    ctx.lineWidth = Math.max(1.4, 1.9 * scale);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(xt, -yt);
    ctx.moveTo(0, 0);
    ctx.lineTo(xt, yt);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(c.L, 0, c.ry, c.rx, 0, 0, Math.PI * 2);
    ctx.fillStyle = c.color;
    ctx.fill();
    ctx.strokeStyle = '#2B241B';
    ctx.lineWidth = Math.max(1.4, 1.9 * scale);
    ctx.stroke();
    ctx.restore();
  });

  ctx.beginPath();
  ctx.arc(0, 0, 2.2 * scale, 0, Math.PI * 2);
  ctx.fillStyle = '#2B241B';
  ctx.fill();
  ctx.restore();
}

function drawTopWacomRibbon(ctx: CanvasRenderingContext2D, W: number) {
  const barColors = ['#00ADE3', '#E10E75', '#8FC341', '#F9D00E'];
  barColors.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect((W / 4) * i, 0, W / 4, 10);
  });
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

/**
 * Renders the Team Daily Overview Bar Chart into an HTMLCanvasElement (1080x1080 PNG)
 */
export function buildTeamOverviewCanvas(params: {
  members: Array<{
    member: Member;
    percent: number;
    passed: boolean;
    isFrozen: boolean;
  }>;
  passedCount: number;
  totalCount: number;
  frozenCount: number;
  passRate: number;
  isoWeekLabel: string;
  dateKey: string;
  temperature: number;
}): HTMLCanvasElement {
  const W = 1080;
  const H = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#0F1115';
  ctx.fillRect(0, 0, W, H);
  drawTopWacomRibbon(ctx, W);

  drawRoundedRect(ctx, 48, 52, W - 96, H - 104, 32);
  ctx.fillStyle = '#171A21';
  ctx.fill();
  ctx.strokeStyle = '#262A34';
  ctx.lineWidth = 3;
  ctx.stroke();

  drawWacomParchmentBadge(ctx, 92, 92, 88);

  ctx.fillStyle = '#F9E8C4';
  ctx.font = '700 62px Caveat, cursive';
  ctx.fillText('The Walking Wacom', 202, 144);

  ctx.fillStyle = '#9AA3B5';
  ctx.font = '500 23px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `TP. Bắc Ninh (${params.temperature.toFixed(1)}°C)  ·  ${params.isoWeekLabel}  ·  ${params.dateKey}`,
    204,
    180
  );

  // Team PASS Summary Strip
  const passPct = Math.round(params.passRate * 100);
  const bonusActive = params.totalCount > 0 && params.passRate >= 0.8;

  drawRoundedRect(ctx, 92, 224, W - 184, 118, 22);
  ctx.fillStyle = '#0F1115';
  ctx.fill();
  ctx.strokeStyle = bonusActive ? '#8FC341' : '#262A34';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#9AA3B5';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('TỔNG QUAN BƯỚC CHÂN CẢ NHÓM', 124, 266);

  ctx.fillStyle = bonusActive ? '#8FC341' : '#00ADE3';
  ctx.font = '700 38px "JetBrains Mono", monospace';
  ctx.fillText(`${params.passedCount}/${params.totalCount} PASS (${passPct}%)`, 124, 316);

  ctx.textAlign = 'right';
  ctx.fillStyle = bonusActive ? '#8FC341' : '#F9D00E';
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    bonusActive
      ? 'TEAM BONUS +3 PTS ACTIVE!'
      : params.frozenCount > 0
      ? `❄️ ${params.frozenCount} đóng băng`
      : 'Mục tiêu nhóm: ≥ 80% PASS',
    W - 124,
    312
  );
  ctx.textAlign = 'left';

  // Bar Chart Area
  const chartX = 92;
  const chartY = 382;
  const chartW = W - 184;
  const chartH = 490;

  drawRoundedRect(ctx, chartX, chartY, chartW, chartH, 24);
  ctx.fillStyle = '#0F1115';
  ctx.fill();
  ctx.strokeStyle = '#262A34';
  ctx.stroke();

  const shown = params.members.slice(0, 12);
  const maxPct = Math.max(120, ...shown.map((m) => m.percent));
  const effMax = Math.round(maxPct * 1.15);

  const plotBottom = chartY + chartH - 76;
  const plotTop = chartY + 56;
  const plotH = plotBottom - plotTop;

  // 100% dashed line
  const y100 = plotBottom - (100 / effMax) * plotH;
  ctx.save();
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = 'rgba(249, 208, 14, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(chartX + 28, y100);
  ctx.lineTo(chartX + chartW - 28, y100);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#F9D00E';
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText('100% PASS', chartX + chartW - 32, y100 - 8);
  ctx.textAlign = 'left';

  if (shown.length > 0) {
    const innerW = chartW - 64;
    const slotW = innerW / shown.length;
    const barW = Math.min(44, Math.max(20, slotW * 0.55));

    shown.forEach((item, idx) => {
      const cx = chartX + 32 + slotW * idx + slotW / 2;
      const barH = Math.max(10, Math.min(plotH, (item.percent / effMax) * plotH));
      const barTop = plotBottom - barH;
      const color = item.isFrozen
        ? '#00ADE3'
        : item.passed
        ? SQUAD_COLORS[item.member.squad]
        : item.member.todaySteps > 0
        ? '#4B5565'
        : '#262A34';

      drawRoundedRect(ctx, cx - barW / 2, barTop, barW, barH, 8);
      ctx.fillStyle = color;
      ctx.fill();

      ctx.fillStyle = item.isFrozen ? '#00ADE3' : item.passed ? '#F9E8C4' : '#9AA3B5';
      ctx.font = '700 18px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(item.isFrozen ? '❄️' : `${item.percent}%`, cx, barTop - 10);

      ctx.fillStyle = '#D5DCE8';
      ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
      const firstName = item.member.name.split(' ')[0].slice(0, 7);
      ctx.fillText(firstName, cx, plotBottom + 34);
    });
    ctx.textAlign = 'left';
  }

  // Footer
  ctx.fillStyle = '#9AA3B5';
  ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('The Walking Wacom · TP. Bắc Ninh · You Never Walk Alone', 92, H - 96);

  return canvas;
}

/**
 * Renders a Moment Photo Card or Branded Highlight Card into an HTMLCanvasElement (1080x1200 PNG)
 */
export async function buildBrandedShareCanvas(params: {
  payload: SharePayload;
  photoSrc?: string;
}): Promise<HTMLCanvasElement> {
  const { payload, photoSrc } = params;
  const W = 1080;
  const H = photoSrc ? 1240 : 960;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#0F1115';
  ctx.fillRect(0, 0, W, H);
  drawTopWacomRibbon(ctx, W);

  drawRoundedRect(ctx, 48, 52, W - 96, H - 104, 32);
  ctx.fillStyle = '#171A21';
  ctx.fill();
  ctx.strokeStyle = '#262A34';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Official 5-cone Wacom logo on oil-yellow parchment
  drawWacomParchmentBadge(ctx, 92, 94, 92);

  ctx.fillStyle = '#F9E8C4';
  ctx.font = '700 64px Caveat, cursive';
  ctx.fillText('The Walking Wacom', 206, 148);

  ctx.fillStyle = '#9AA3B5';
  ctx.font = '500 23px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('TP. Bắc Ninh (GMT+7)  ·  You Never Walk Alone', 208, 184);

  let cursorY = 232;

  if (photoSrc) {
    const imgH = 540;
    const imgW = W - 184;
    drawRoundedRect(ctx, 92, cursorY, imgW, imgH, 24);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#0F1115';
    ctx.fillRect(92, cursorY, imgW, imgH);
    try {
      const img = await loadImageSafe(photoSrc);
      const scale = Math.max(imgW / img.width, imgH / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      const dx = 92 + (imgW - dw) / 2;
      const dy = cursorY + (imgH - dh) / 2;
      ctx.drawImage(img, dx, dy, dw, dh);
    } catch {
      // Keep clean dark frame if image fails CORS/load
    }
    ctx.restore();
    ctx.strokeStyle = '#262A34';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 92, cursorY, imgW, imgH, 24);
    ctx.stroke();
    cursorY += imgH + 36;
  }

  // Content box
  const boxH = H - cursorY - 128;
  drawRoundedRect(ctx, 92, cursorY, W - 184, boxH, 24);
  ctx.fillStyle = '#0F1115';
  ctx.fill();
  ctx.strokeStyle = '#262A34';
  ctx.lineWidth = 2;
  ctx.stroke();

  let textY = cursorY + 62;
  ctx.fillStyle = '#F9E8C4';
  ctx.font = '700 34px "Plus Jakarta Sans", sans-serif';
  const titleLines = wrapTextLines(ctx, payload.title, W - 252, 2);
  titleLines.forEach((ln) => {
    ctx.fillText(ln, 128, textY);
    textY += 44;
  });

  if (payload.highlight) {
    textY += 12;
    ctx.fillStyle = '#00ADE3';
    ctx.font = '700 30px "JetBrains Mono", monospace';
    const hiLines = wrapTextLines(ctx, payload.highlight, W - 252, 2);
    hiLines.forEach((ln) => {
      ctx.fillText(ln, 128, textY);
      textY += 40;
    });
  }

  if (payload.summary) {
    textY += 16;
    ctx.fillStyle = '#D5DCE8';
    ctx.font = '500 25px "Plus Jakarta Sans", sans-serif';
    const sumLines = wrapTextLines(ctx, payload.summary, W - 252, 4);
    sumLines.forEach((ln) => {
      ctx.fillText(ln, 128, textY);
      textY += 36;
    });
  }

  ctx.fillStyle = '#6B7280';
  ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('The Walking Wacom · Internal Wellness Community · TP. Bắc Ninh', 92, H - 84);

  return canvas;
}

/**
 * Renders Personal Progress Chart Card into an HTMLCanvasElement (1080x1080 PNG)
 */
export function buildPersonalChartCanvas(params: {
  member: Member;
  modeTitle: string;
  isoWeek: number;
  isoYear: number;
  totalSteps: number;
  careerPts: number;
  bars: Array<{ label: string; steps: number; target: number; isCurrent: boolean }>;
}): HTMLCanvasElement {
  const W = 1080;
  const H = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#0F1115';
  ctx.fillRect(0, 0, W, H);
  drawTopWacomRibbon(ctx, W);

  drawRoundedRect(ctx, 48, 52, W - 96, H - 104, 32);
  ctx.fillStyle = '#171A21';
  ctx.fill();
  ctx.strokeStyle = '#262A34';
  ctx.lineWidth = 3;
  ctx.stroke();

  drawWacomParchmentBadge(ctx, 92, 92, 88);

  ctx.fillStyle = '#F9E8C4';
  ctx.font = '700 62px Caveat, cursive';
  ctx.fillText('The Walking Wacom', 202, 144);

  ctx.fillStyle = '#9AA3B5';
  ctx.font = '500 23px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `${params.member.name}  ·  ${params.modeTitle}  ·  W${params.isoWeek}/${params.isoYear}  ·  TP. Bắc Ninh`,
    204,
    180
  );

  // KPI Header
  drawRoundedRect(ctx, 92, 224, W - 184, 120, 22);
  ctx.fillStyle = '#0F1115';
  ctx.fill();
  ctx.strokeStyle = '#262A34';
  ctx.stroke();

  ctx.fillStyle = '#00ADE3';
  ctx.font = '700 42px "JetBrains Mono", monospace';
  ctx.fillText(`${params.totalSteps.toLocaleString()} bước`, 124, 286);

  ctx.fillStyle = '#9AA3B5';
  ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Chuỗi PASS: ${params.member.streakDays} ngày · Huy hiệu: ${params.member.unlockedBadgeIds.length}/12`, 124, 324);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#F9D00E';
  ctx.font = '700 40px "JetBrains Mono", monospace';
  ctx.fillText(`${params.careerPts} PTS`, W - 124, 294);
  ctx.textAlign = 'left';

  // Bar Chart
  const chartX = 92;
  const chartY = 382;
  const chartW = W - 184;
  const chartH = 490;
  drawRoundedRect(ctx, chartX, chartY, chartW, chartH, 24);
  ctx.fillStyle = '#0F1115';
  ctx.fill();
  ctx.strokeStyle = '#262A34';
  ctx.stroke();

  const shown = params.bars.slice(-10);
  const maxVal = Math.max(1, ...shown.map((b) => Math.max(b.steps, b.target)));
  const plotBottom = chartY + chartH - 76;
  const plotTop = chartY + 64;
  const plotH = plotBottom - plotTop;

  if (shown.length > 0) {
    const innerW = chartW - 64;
    const slotW = innerW / shown.length;
    const barW = Math.min(52, Math.max(22, slotW * 0.55));
    shown.forEach((b, idx) => {
      const cx = chartX + 32 + slotW * idx + slotW / 2;
      const barH = Math.max(12, Math.round((b.steps / maxVal) * plotH));
      const barTop = plotBottom - barH;
      const hit = b.steps >= b.target;
      drawRoundedRect(ctx, cx - barW / 2, barTop, barW, barH, 8);
      ctx.fillStyle = b.isCurrent ? '#00ADE3' : hit ? '#8FC341' : '#3B4254';
      ctx.fill();

      ctx.fillStyle = '#D5DCE8';
      ctx.font = '600 17px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(
        b.steps >= 1000 ? `${(b.steps / 1000).toFixed(1)}k` : String(b.steps),
        cx,
        barTop - 10
      );
      ctx.fillStyle = b.isCurrent ? '#F9E8C4' : '#9AA3B5';
      ctx.fillText(b.label, cx, plotBottom + 34);
    });
    ctx.textAlign = 'left';
  }

  ctx.fillStyle = '#9AA3B5';
  ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('The Walking Wacom · TP. Bắc Ninh · You Never Walk Alone', 92, H - 96);

  return canvas;
}

function loadImageSafe(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

async function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Canvas toBlob returned null'));
    }, 'image/png');
  });
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    return true;
  } catch {
    return false;
  }
}

function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * 1-Tap Share simultaneously sending .PNG image + text to Zalo / Microsoft Teams:
 * 1. Generates File ("the-walking-wacom.png") directly from Canvas (toBlob) or data URL.
 * 2. Copies caption to Clipboard automatically (for apps like Zalo Android that accept image + quick paste).
 * 3. Uses Web Share API Level 2 (navigator.canShare + navigator.share({ files, title, text })) on iOS/Android.
 * 4. Smart Desktop fallback: auto-downloads .PNG + copies caption + displays helpful Ctrl+V guidance.
 */
export async function shareOneTapToZaloTeams(params: {
  payload: SharePayload;
  canvas?: HTMLCanvasElement;
  fileName?: string;
}): Promise<OneTapShareResult> {
  const { payload, canvas, fileName = 'the-walking-wacom.png' } = params;

  const shareText = [
    `[The Walking Wacom] ${payload.title}`,
    payload.highlight ? payload.highlight : '',
    payload.summary,
  ]
    .filter(Boolean)
    .join('\n');

  // Step 1: Always pre-copy caption to clipboard
  await copyTextToClipboard(shareText);

  // Step 2: Obtain PNG Blob directly from HTMLCanvasElement.toBlob (or existing data URL) and release GPU memory
  let blob: Blob;
  if (canvas) {
    try {
      blob = await canvasToBlob(canvas);
    } finally {
      releaseCanvas(canvas);
    }
  } else if (payload.imageDataUrl && payload.imageDataUrl.startsWith('data:image/png')) {
    blob = await dataUrlToBlob(payload.imageDataUrl);
  } else {
    const fallbackCanvas = await buildBrandedShareCanvas({
      payload,
      photoSrc: payload.imageDataUrl,
    });
    try {
      blob = await canvasToBlob(fallbackCanvas);
    } finally {
      releaseCanvas(fallbackCanvas);
    }
  }

  const imageFile = new File([blob], fileName, { type: 'image/png' });

  // Step 3: Native Web Share API Level 2 (iOS Safari / Android Chrome -> Zalo / Teams in 1 tap)
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    typeof navigator.share === 'function'
  ) {
    try {
      if (navigator.canShare({ files: [imageFile] })) {
        await navigator.share({
          files: [imageFile],
          title: 'The Walking Wacom',
          text: shareText,
        });
        return {
          mode: 'native_share',
          message: 'Đã mở chia sẻ ảnh .PNG + nội dung lên Zalo / Teams!',
        };
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return {
          mode: 'cancelled',
          message: '📋 Đã copy sẵn nội dung vào Clipboard.',
        };
      }
      // Fall through to desktop fallback if native share fails
    }
  }

  // Step 4: Smart Desktop Browser Fallback (auto download .PNG + Clipboard already copied)
  triggerBlobDownload(blob, fileName);
  return {
    mode: 'desktop_fallback',
    message: '📋 Đã copy nội dung & tải ảnh — Bấm Ctrl+V vào Zalo/Teams để gửi ngay!',
  };
}

/**
 * Helper to generate Achievement Card directly as HTMLCanvasElement for 1-Tap Share
 */
export function buildAchievementCardCanvas(params: {
  member: Member;
  weather: WeatherData;
  breakdown: ScoreBreakdown;
  isoWeekLabel: string;
  tierName: string;
  dateKey: string;
  totalCareerPts: number;
}): HTMLCanvasElement {
  const { member, weather, breakdown, isoWeekLabel, tierName, dateKey, totalCareerPts } = params;
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#0F1115';
  ctx.fillRect(0, 0, W, H);
  drawTopWacomRibbon(ctx, W);

  drawRoundedRect(ctx, 48, 52, W - 96, H - 104, 32);
  ctx.fillStyle = '#171A21';
  ctx.fill();
  ctx.strokeStyle = '#262A34';
  ctx.lineWidth = 3;
  ctx.stroke();

  drawWacomParchmentBadge(ctx, 96, 98, 96);

  ctx.fillStyle = '#F9E8C4';
  ctx.font = '700 68px Caveat, cursive';
  ctx.fillText('The Walking Wacom', 216, 152);

  ctx.fillStyle = '#9AA3B5';
  ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`You Never Walk Alone  ·  ${isoWeekLabel}  ·  ${dateKey}`, 218, 190);

  // Member Header Block
  drawRoundedRect(ctx, 96, 238, W - 192, 148, 22);
  ctx.fillStyle = '#0F1115';
  ctx.fill();
  ctx.strokeStyle = '#262A34';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(168, 312, 44, 0, Math.PI * 2);
  ctx.fillStyle = member.avatarColor;
  ctx.fill();
  ctx.fillStyle = '#0F1115';
  ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(member.initials, 168, 323);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#F2F4F8';
  ctx.font = '700 38px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(member.name, 236, 304);

  ctx.fillStyle = '#9AA3B5';
  ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `${tierName}  ·  Squad ${member.squad.toUpperCase()}  ·  Streak ${member.streakDays}d`,
    236,
    346
  );

  // Big Step Hero Number
  const targetSteps = calculateTodayTarget(member);
  ctx.fillStyle = breakdown.passed ? '#8FC341' : '#00ADE3';
  ctx.font = '700 116px "JetBrains Mono", monospace';
  ctx.fillText(member.todaySteps.toLocaleString('en-US'), 96, 520);

  ctx.fillStyle = '#9AA3B5';
  ctx.font = '600 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `/ ${targetSteps.toLocaleString('en-US')} bước  (${breakdown.percent}%)  ·  ${
      breakdown.passed ? 'PASS' : 'IN PROGRESS'
    }`,
    98,
    568
  );

  // Progress bar
  drawRoundedRect(ctx, 96, 600, W - 192, 26, 13);
  ctx.fillStyle = '#262A34';
  ctx.fill();
  const fillW = Math.max(26, Math.min(1, breakdown.ratio) * (W - 192));
  drawRoundedRect(ctx, 96, 600, fillW, 26, 13);
  ctx.fillStyle = breakdown.passed ? '#8FC341' : '#00ADE3';
  ctx.fill();

  // Fixed Bac Ninh location + transparent formula line
  ctx.fillStyle = '#D5DCE8';
  ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `TP. Bắc Ninh (GMT+7)  ·  ${weather.temperature.toFixed(1)}°C  ·  Base ${member.week1Capacity.toLocaleString()} × (1 + ${(member.tierGrowthPct ?? 0).toFixed(1)}%)`,
    96,
    676
  );

  // PTS Breakdown table
  drawRoundedRect(ctx, 96, 718, W - 192, 420, 24);
  ctx.fillStyle = '#0F1115';
  ctx.fill();
  ctx.strokeStyle = '#262A34';
  ctx.stroke();

  ctx.fillStyle = '#F9E8C4';
  ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('GAMIFICATION PTS BREAKDOWN', 132, 772);

  const rows: [string, string, string][] = [
    ['Base PASS (>=100%)', `+${breakdown.basePassPts} PTS`, breakdown.basePassPts > 0 ? '#8FC341' : '#64748B'],
    [`Tier Bonus (${tierName})`, `+${breakdown.tierBonusPts} PTS`, breakdown.tierBonusPts > 0 ? '#00ADE3' : '#64748B'],
    ['Breakthrough (+2 per +20%)', `+${breakdown.breakthroughPts} PTS`, breakdown.breakthroughPts > 0 ? '#F9D00E' : '#64748B'],
    ['Golden Hour (< 20:00)', `+${breakdown.goldenHourPts} PTS`, breakdown.goldenHourPts > 0 ? '#F9D00E' : '#64748B'],
    ['Team Bonus (>=80% Group PASS)', `+${breakdown.teamBonusPts} PTS`, breakdown.teamBonusPts > 0 ? '#E10E75' : '#64748B'],
    ['Weekly 7/7 Streak & Badges', `+${breakdown.weeklyStreakPts + breakdown.badgeBonusPts} PTS`, '#8FC341'],
  ];

  rows.forEach(([label, val, color], idx) => {
    const y = 828 + idx * 48;
    ctx.fillStyle = '#C7D0DF';
    ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(label, 132, y);

    ctx.fillStyle = color;
    ctx.font = '700 26px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(val, W - 132, y);
    ctx.textAlign = 'left';
  });

  ctx.strokeStyle = '#262A34';
  ctx.beginPath();
  ctx.moveTo(132, 1108);
  ctx.lineTo(W - 132, 1108);
  ctx.stroke();

  ctx.fillStyle = '#F2F4F8';
  ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`TODAY: ${breakdown.totalTodayPts >= 0 ? '+' : ''}${breakdown.totalTodayPts} PTS`, 96, 1212);

  ctx.fillStyle = '#00ADE3';
  ctx.font = '700 32px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`CAREER: ${totalCareerPts} PTS`, W - 96, 1212);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#6B7280';
  ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('The Walking Wacom · TP. Bắc Ninh · You Never Walk Alone', 96, 1262);

  return canvas;
}

/**
 * Single-source Achievement Card .PNG Data URL export with immediate offscreen canvas cleanup.
 */
export function exportAchievementCardDataUrl(params: {
  member: Member;
  weather: WeatherData;
  breakdown: ScoreBreakdown;
  isoWeekLabel: string;
  tierName: string;
  dateKey: string;
  totalCareerPts: number;
}): string {
  const canvas = buildAchievementCardCanvas(params);
  try {
    return canvas.toDataURL('image/png');
  } finally {
    releaseCanvas(canvas);
  }
}
