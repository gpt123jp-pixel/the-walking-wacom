import { getMemberChartColor, SQUAD_COLORS } from '../config/gameRules';
import { WACOM_BADGES } from '../data/seedData';
import { Member, ScoreBreakdown, SharePayload, ThemeMode, WeatherData } from '../types/wacom';
import { calculateTodayTarget, releaseCanvas } from './scoring';

export interface OneTapShareResult {
  mode: 'native_share' | 'desktop_preview_modal' | 'desktop_fallback' | 'cancelled';
  message: string;
  blob?: Blob;
  previewDataUrl?: string;
  copiedToClipboard?: boolean;
  fileName?: string;
}

interface CardPalette {
  bgOuter: string;
  bgCard: string;
  bgSub: string;
  border: string;
  ink: string;
  inkBody: string;
  inkMuted: string;
  inkGold: string;
  cyan: string;
  green: string;
  magenta: string;
  amber: string;
  barEmpty: string;
  barMid: string;
  ribbonColors: [string, string, string, string];
}

function getCardPalette(theme: ThemeMode = 'dark'): CardPalette {
  if (theme === 'light') {
    return {
      bgOuter: '#F6F4EF',
      bgCard: '#FFFFFF',
      bgSub: '#EFECE5',
      border: '#E2DDD2',
      ink: '#14161A',
      inkBody: '#2C333F',
      inkMuted: '#4B5563',
      inkGold: '#8C6700',
      cyan: '#008FB8',
      green: '#5D8A1E',
      magenta: '#C20A64',
      amber: '#B58900',
      barEmpty: '#E2DDD2',
      barMid: '#94A3B8',
      ribbonColors: ['#008FB8', '#C20A64', '#5D8A1E', '#B58900'],
    };
  }
  return {
    bgOuter: '#0F1115',
    bgCard: '#171A21',
    bgSub: '#0F1115',
    border: '#262A34',
    ink: '#F2F4F8',
    inkBody: '#D5DCE8',
    inkMuted: '#9AA3B5',
    inkGold: '#F9E8C4',
    cyan: '#00ADE3',
    green: '#8FC341',
    magenta: '#E10E75',
    amber: '#F9D00E',
    barEmpty: '#262A34',
    barMid: '#4B5565',
    ribbonColors: ['#00ADE3', '#E10E75', '#8FC341', '#F9D00E'],
  };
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

function drawTopWacomRibbon(ctx: CanvasRenderingContext2D, W: number, palette: CardPalette) {
  palette.ribbonColors.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect((W / 4) * i, 0, W / 4, 10);
  });
}

function loadImageSafe(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

/**
 * Draws a circular member avatar clipped with a squad/tier border ring.
 * Gracefully falls back to colored monogram initials if no avatarUrl or image fails CORS/load.
 */
async function drawCircularAvatar(
  ctx: CanvasRenderingContext2D,
  member: Pick<Member, 'avatarUrl' | 'avatarColor' | 'initials' | 'squad'>,
  cx: number,
  cy: number,
  radius: number,
  ringColor?: string
) {
  const accent = ringColor || SQUAD_COLORS[member.squad] || member.avatarColor || '#00ADE3';

  ctx.save();
  // Outer ring
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 3.5, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();

  let drewPhoto = false;
  if (member.avatarUrl) {
    try {
      const img = await loadImageSafe(member.avatarUrl);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      const scale = Math.max((radius * 2) / img.width, (radius * 2) / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
      ctx.restore();
      drewPhoto = true;
    } catch {
      drewPhoto = false;
    }
  }

  if (!drewPhoto) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = member.avatarColor || accent;
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(radius * 0.72)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((member.initials || 'W').slice(0, 2).toUpperCase(), cx, cy + 1);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
  }
  ctx.restore();
}

/**
 * Draws unlocked Wacom badges as crisp circular vector medallions on the PNG card.
 */
function drawBadgeMedallionRow(
  ctx: CanvasRenderingContext2D,
  unlockedBadgeIds: string[],
  x: number,
  y: number,
  maxWidth: number,
  palette: CardPalette
) {
  const unlockedDefs = WACOM_BADGES.filter((b) => unlockedBadgeIds.includes(b.id));
  const totalBadges = WACOM_BADGES.length;

  ctx.save();
  ctx.fillStyle = palette.inkMuted;
  ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`HUY HIỆU ĐÃ ĐẠT (${unlockedDefs.length}/${totalBadges})`, x, y);

  const rowY = y + 38;
  const r = 20;
  const gap = 12;
  const step = r * 2 + gap;
  const maxVisible = Math.max(1, Math.floor((maxWidth - 20) / step));

  if (unlockedDefs.length === 0) {
    ctx.fillStyle = palette.inkMuted;
    ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Chưa mở khóa huy hiệu — Tiếp tục bước chân để chinh phục 12 huy hiệu Wacom!', x, rowY + 6);
    ctx.restore();
    return;
  }

  const visible = unlockedDefs.slice(0, maxVisible);
  visible.forEach((badge, i) => {
    const cx = x + r + i * step;
    const cy = rowY;

    ctx.save();
    // Circle medallion
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = `${badge.accent}24`;
    ctx.fill();
    ctx.strokeStyle = badge.accent;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Distinct crisp mini vector icon inside medallion
    ctx.strokeStyle = badge.accent;
    ctx.fillStyle = badge.accent;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (badge.iconType === 'year_legend' || badge.iconType === 'cone_spark') {
      // Star / Spark diamond
      ctx.beginPath();
      ctx.moveTo(cx, cy - 9);
      ctx.lineTo(cx + 3, cy - 3);
      ctx.lineTo(cx + 9, cy);
      ctx.lineTo(cx + 3, cy + 3);
      ctx.lineTo(cx, cy + 9);
      ctx.lineTo(cx - 3, cy + 3);
      ctx.lineTo(cx - 9, cy);
      ctx.lineTo(cx - 3, cy - 3);
      ctx.closePath();
      ctx.fill();
    } else if (badge.iconType === 'streak_7' || badge.iconType === 'breakthrough_160') {
      // Lightning / upward arrow
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy + 6);
      ctx.lineTo(cx - 1, cy - 1);
      ctx.lineTo(cx + 2, cy + 2);
      ctx.lineTo(cx + 8, cy - 7);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + 3, cy - 7);
      ctx.lineTo(cx + 8, cy - 7);
      ctx.lineTo(cx + 8, cy - 2);
      ctx.stroke();
    } else if (badge.iconType === 'buddy_shield' || badge.iconType === 'heat_shield') {
      // Shield
      ctx.beginPath();
      ctx.moveTo(cx, cy - 9);
      ctx.lineTo(cx + 8, cy - 5);
      ctx.lineTo(cx + 7, cy + 2);
      ctx.quadraticCurveTo(cx, cy + 10, cx, cy + 10);
      ctx.quadraticCurveTo(cx, cy + 10, cx - 7, cy + 2);
      ctx.lineTo(cx - 8, cy - 5);
      ctx.closePath();
      ctx.stroke();
    } else if (badge.iconType === 'sunrise_pen') {
      // Sun
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 7, cy + Math.sin(a) * 7);
        ctx.lineTo(cx + Math.cos(a) * 10, cy + Math.sin(a) * 10);
        ctx.stroke();
      }
    } else {
      // Ribbon medal check
      ctx.beginPath();
      ctx.moveTo(cx - 6, cy + 1);
      ctx.lineTo(cx - 1.5, cy + 6);
      ctx.lineTo(cx + 7, cy - 5);
      ctx.stroke();
    }
    ctx.restore();
  });

  ctx.restore();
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
 * TEMPLATE 1: Daily Achievement Card (Tab Hôm Nay — 1080x1420 PNG)
 * Includes: Circular Avatar, Name, Date & ISO Week, Steps/Target %, Total Career PTS,
 * Team Rank (#X / Y), Streak, Earned Badges showcase, and Slogan.
 */
export async function buildAchievementCardCanvas(params: {
  member: Member;
  weather: WeatherData;
  breakdown: ScoreBreakdown;
  isoWeekLabel: string;
  tierName: string;
  dateKey: string;
  totalCareerPts: number;
  rank?: number;
  totalMembers?: number;
  theme?: ThemeMode;
}): Promise<HTMLCanvasElement> {
  const {
    member,
    weather,
    breakdown,
    isoWeekLabel,
    tierName,
    dateKey,
    totalCareerPts,
    rank,
    totalMembers,
    theme = 'dark',
  } = params;
  const pal = getCardPalette(theme);
  const W = 1080;
  const H = 1420;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = pal.bgOuter;
  ctx.fillRect(0, 0, W, H);
  drawTopWacomRibbon(ctx, W, pal);

  drawRoundedRect(ctx, 48, 50, W - 96, H - 100, 32);
  ctx.fillStyle = pal.bgCard;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Brand Header
  drawWacomParchmentBadge(ctx, 92, 92, 92);

  ctx.fillStyle = pal.inkGold;
  ctx.font = '700 66px Caveat, cursive';
  ctx.fillText('The Walking Wacom', 208, 146);

  ctx.fillStyle = pal.inkMuted;
  ctx.font = '600 23px "JetBrains Mono", monospace';
  ctx.fillText(`${isoWeekLabel}  ·  ${dateKey}  ·  TP. Bắc Ninh (${weather.temperature.toFixed(1)}°C)`, 210, 184);

  // Member Hero Card with Circular Avatar + Rank + Streak
  drawRoundedRect(ctx, 92, 226, W - 184, 152, 24);
  ctx.fillStyle = pal.bgSub;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  await drawCircularAvatar(ctx, member, 168, 302, 46, SQUAD_COLORS[member.squad]);

  ctx.fillStyle = pal.ink;
  ctx.font = '700 38px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(member.name.slice(0, 20), 238, 294);

  ctx.fillStyle = pal.inkMuted;
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `${tierName}  ·  Squad ${member.squad.toUpperCase()}  ·  Chuỗi ${member.streakDays} ngày`,
    238,
    338
  );

  // Right-side Rank & Career PTS badge inside hero block
  if (rank && totalMembers) {
    ctx.textAlign = 'right';
    ctx.fillStyle = pal.amber;
    ctx.font = '700 36px "JetBrains Mono", monospace';
    ctx.fillText(`Hạng #${rank}`, W - 128, 294);

    ctx.fillStyle = pal.inkMuted;
    ctx.font = '600 20px "JetBrains Mono", monospace';
    ctx.fillText(`/ ${totalMembers} thành viên`, W - 128, 336);
    ctx.textAlign = 'left';
  }

  // Big Step Hero Number
  const targetSteps = calculateTodayTarget(member);
  ctx.fillStyle = breakdown.passed ? pal.green : pal.cyan;
  ctx.font = '700 112px "JetBrains Mono", monospace';
  ctx.fillText(member.todaySteps.toLocaleString('en-US'), 92, 502);

  ctx.fillStyle = pal.inkMuted;
  ctx.font = '600 27px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `/ ${targetSteps.toLocaleString('en-US')} bước  (${breakdown.percent}%)  ·  ${
      breakdown.passed ? 'PASS MỤC TIÊU' : 'ĐANG TIẾN HÀNH'
    }`,
    94,
    548
  );

  // Progress bar
  drawRoundedRect(ctx, 92, 578, W - 184, 24, 12);
  ctx.fillStyle = pal.barEmpty;
  ctx.fill();
  const fillW = Math.max(24, Math.min(1, breakdown.ratio) * (W - 184));
  drawRoundedRect(ctx, 92, 578, fillW, 24, 12);
  ctx.fillStyle = breakdown.passed ? pal.green : pal.cyan;
  ctx.fill();

  // Dual KPI Strip: Today PTS & Total Career PTS
  const kpiY = 632;
  const kpiGap = 24;
  const kpiW = (W - 184 - kpiGap) / 2;

  drawRoundedRect(ctx, 92, kpiY, kpiW, 114, 20);
  ctx.fillStyle = pal.bgSub;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.stroke();

  ctx.fillStyle = pal.inkMuted;
  ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('ĐIỂM HÔM NAY', 122, kpiY + 40);
  ctx.fillStyle = breakdown.totalTodayPts > 0 ? pal.green : pal.ink;
  ctx.font = '700 42px "JetBrains Mono", monospace';
  ctx.fillText(
    `${breakdown.totalTodayPts >= 0 ? '+' : ''}${breakdown.totalTodayPts} PTS`,
    122,
    kpiY + 92
  );

  const rightKpiX = 92 + kpiW + kpiGap;
  drawRoundedRect(ctx, rightKpiX, kpiY, kpiW, 114, 20);
  ctx.fillStyle = pal.bgSub;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.stroke();

  ctx.fillStyle = pal.inkMuted;
  ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('TỔNG ĐIỂM TÍCH LŨY', rightKpiX + 30, kpiY + 40);
  ctx.fillStyle = pal.cyan;
  ctx.font = '700 42px "JetBrains Mono", monospace';
  ctx.fillText(`${totalCareerPts.toLocaleString()} PTS`, rightKpiX + 30, kpiY + 92);

  // PTS Breakdown Table
  drawRoundedRect(ctx, 92, 774, W - 184, 344, 22);
  ctx.fillStyle = pal.bgSub;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.stroke();

  ctx.fillStyle = pal.inkGold;
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('CHI TIẾT ĐIỂM GAMIFICATION', 124, 822);

  const rows: [string, string, string][] = [
    ['Base PASS (≥100% mục tiêu)', `+${breakdown.basePassPts} PTS`, breakdown.basePassPts > 0 ? pal.green : pal.inkMuted],
    [`Hệ tuần (${tierName})`, `+${breakdown.tierBonusPts} PTS`, breakdown.tierBonusPts > 0 ? pal.cyan : pal.inkMuted],
    ['Bứt phá (+2 mỗi +20%)', `+${breakdown.breakthroughPts} PTS`, breakdown.breakthroughPts > 0 ? pal.amber : pal.inkMuted],
    ['Giờ vàng (< 20:00)', `+${breakdown.goldenHourPts} PTS`, breakdown.goldenHourPts > 0 ? pal.amber : pal.inkMuted],
    ['Team Bonus (≥80% nhóm PASS)', `+${breakdown.teamBonusPts} PTS`, breakdown.teamBonusPts > 0 ? pal.magenta : pal.inkMuted],
  ];

  rows.forEach(([label, val, color], idx) => {
    const y = 874 + idx * 48;
    ctx.fillStyle = pal.inkBody;
    ctx.font = '500 23px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(label, 124, y);

    ctx.fillStyle = color;
    ctx.font = '700 25px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(val, W - 124, y);
    ctx.textAlign = 'left';
  });

  // Earned Badges Showcase Box
  drawRoundedRect(ctx, 92, 1144, W - 184, 122, 22);
  ctx.fillStyle = pal.bgSub;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.stroke();
  drawBadgeMedallionRow(ctx, member.unlockedBadgeIds || [], 124, 1184, W - 248, pal);

  // Slogan Footer
  ctx.fillStyle = pal.inkGold;
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('The Walking Wacom • You Never Walk Alone', 92, H - 86);

  return canvas;
}

/**
 * TEMPLATE 2: Team Gold Board & Bar Chart Card (Tab Bảng Tin — 1080x1220 PNG)
 * Includes: Sharer Avatar + Personal Rank, Team Bonus Status, Top 3 Podium Strip,
 * Team Bar Chart (100% PASS line), and Slogan.
 */
export async function buildTeamOverviewCanvas(params: {
  members: Array<{
    member: Member;
    percent: number;
    passed: boolean;
    isFrozen: boolean;
    value?: number;
    valueLabel?: string;
  }>;
  sharer?: Member;
  sharerRank?: number;
  totalMembers?: number;
  top3?: Array<{ member: Member; totalPts: number; percent: number; subLabel?: string }>;
  passedCount: number;
  totalCount: number;
  frozenCount: number;
  passRate: number;
  isoWeekLabel: string;
  dateKey: string;
  temperature: number;
  timeframeTitle?: string;
  metricMode?: 'pct' | 'steps' | 'pts';
  summaryBadgeText?: string;
  theme?: ThemeMode;
}): Promise<HTMLCanvasElement> {
  const pal = getCardPalette(params.theme || 'dark');
  const W = 1080;
  const H = 1260;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = pal.bgOuter;
  ctx.fillRect(0, 0, W, H);
  drawTopWacomRibbon(ctx, W, pal);

  drawRoundedRect(ctx, 48, 50, W - 96, H - 100, 32);
  ctx.fillStyle = pal.bgCard;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Header: Wacom logo + Brand + Sharer Avatar on right
  drawWacomParchmentBadge(ctx, 92, 90, 86);

  ctx.fillStyle = pal.inkGold;
  ctx.font = '700 60px Caveat, cursive';
  ctx.fillText('The Walking Wacom', 198, 140);

  ctx.fillStyle = pal.inkMuted;
  ctx.font = '500 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `TP. Bắc Ninh (${params.temperature.toFixed(1)}°C)  ·  ${params.isoWeekLabel}  ·  ${params.dateKey}`,
    200,
    174
  );

  // Sharer identity + Personal Rank badge (top right)
  if (params.sharer) {
    await drawCircularAvatar(
      ctx,
      params.sharer,
      W - 134,
      134,
      38,
      getMemberChartColor(params.sharer)
    );
    ctx.textAlign = 'right';
    ctx.fillStyle = pal.ink;
    ctx.font = '700 23px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(params.sharer.name.slice(0, 14), W - 188, 128);
    ctx.fillStyle = pal.amber;
    ctx.font = '700 21px "JetBrains Mono", monospace';
    ctx.fillText(
      params.sharerRank && params.totalMembers
        ? `Hạng #${params.sharerRank}/${params.totalMembers}`
        : `Squad ${params.sharer.squad.toUpperCase()}`,
      W - 188,
      160
    );
    ctx.textAlign = 'left';
  }

  // Team PASS Summary Strip
  const passPct = Math.round(params.passRate * 100);
  const bonusActive = params.totalCount > 0 && params.passRate >= 0.8;
  const metricMode = params.metricMode || 'pct';

  drawRoundedRect(ctx, 92, 212, W - 184, 108, 22);
  ctx.fillStyle = pal.bgSub;
  ctx.fill();
  ctx.strokeStyle = bonusActive ? pal.green : pal.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = pal.inkMuted;
  ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    params.timeframeTitle
      ? `TỔNG QUAN TOÀN ĐỘI · ${params.timeframeTitle.toUpperCase()}`
      : 'TỔNG QUAN BƯỚC CHÂN CẢ NHÓM',
    124,
    250
  );

  ctx.fillStyle = bonusActive ? pal.green : pal.cyan;
  ctx.font = '700 34px "JetBrains Mono", monospace';
  ctx.fillText(
    params.summaryBadgeText || `${params.passedCount}/${params.totalCount} PASS (${passPct}%)`,
    124,
    298
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = bonusActive ? pal.green : pal.amber;
  ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    metricMode === 'pct'
      ? bonusActive
        ? 'TEAM BONUS +3 PTS ACTIVE!'
        : params.frozenCount > 0
        ? `❄️ ${params.frozenCount} đóng băng`
        : 'Mục tiêu nhóm: ≥ 80% PASS'
      : `${params.members.length} thành viên`,
    W - 124,
    296
  );
  ctx.textAlign = 'left';

  // Top 3 Leaderboard Podium Strip
  const top3 = params.top3 && params.top3.length > 0 ? params.top3.slice(0, 3) : [];
  let chartY = 352;
  if (top3.length > 0) {
    const podiumY = 342;
    const gap = 18;
    const cardW = (W - 184 - gap * 2) / 3;
    const medalColors = [pal.amber, pal.inkMuted, pal.cyan];

    for (let i = 0; i < top3.length; i++) {
      const entry = top3[i];
      const cxCard = 92 + i * (cardW + gap);
      drawRoundedRect(ctx, cxCard, podiumY, cardW, 120, 20);
      ctx.fillStyle = pal.bgSub;
      ctx.fill();
      ctx.strokeStyle = i === 0 ? pal.amber : pal.border;
      ctx.lineWidth = i === 0 ? 2.5 : 2;
      ctx.stroke();

      await drawCircularAvatar(
        ctx,
        entry.member,
        cxCard + 44,
        podiumY + 60,
        28,
        medalColors[i]
      );

      ctx.fillStyle = medalColors[i];
      ctx.font = '700 20px "JetBrains Mono", monospace';
      ctx.fillText(`#${i + 1}`, cxCard + 86, podiumY + 42);

      ctx.fillStyle = pal.ink;
      ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(entry.member.name.slice(0, 12), cxCard + 86, podiumY + 72);

      ctx.fillStyle = pal.inkMuted;
      ctx.font = '600 18px "JetBrains Mono", monospace';
      ctx.fillText(`${entry.totalPts} PTS · ${entry.percent}%`, cxCard + 86, podiumY + 100);
    }
    chartY = 486;
  }

  // Bar Chart Area
  const chartX = 92;
  const chartW = W - 184;
  const chartH = H - chartY - 134;

  drawRoundedRect(ctx, chartX, chartY, chartW, chartH, 24);
  ctx.fillStyle = pal.bgSub;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  const shown = params.members.slice(0, 12);
  const values = shown.map((m) => (metricMode === 'pct' ? m.percent : m.value ?? m.percent));
  const maxVal = Math.max(metricMode === 'pct' ? 120 : 1, ...values);
  const effMax = Math.round(maxVal * 1.15);

  const plotBottom = chartY + chartH - 72;
  const plotTop = chartY + 54;
  const plotH = plotBottom - plotTop;

  // 100% dashed line (daily % view only)
  if (metricMode === 'pct') {
    const y100 = plotBottom - (100 / effMax) * plotH;
    ctx.save();
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = pal.amber;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(chartX + 28, y100);
    ctx.lineTo(chartX + chartW - 28, y100);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = pal.amber;
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText('100% PASS', chartX + chartW - 32, y100 - 8);
    ctx.textAlign = 'left';
  }

  if (shown.length > 0) {
    const innerW = chartW - 64;
    const slotW = innerW / shown.length;
    const barW = Math.min(44, Math.max(20, slotW * 0.55));

    shown.forEach((item, idx) => {
      const cx = chartX + 32 + slotW * idx + slotW / 2;
      const numericVal = metricMode === 'pct' ? item.percent : item.value ?? 0;
      const barH = Math.max(10, Math.min(plotH, (numericVal / Math.max(1, effMax)) * plotH));
      const barTop = plotBottom - barH;
      const isSharer = params.sharer && item.member.id === params.sharer.id;
      const memberColor = getMemberChartColor(item.member);
      const color =
        item.isFrozen && metricMode === 'pct'
          ? pal.cyan
          : numericVal > 0
          ? memberColor
          : pal.barEmpty;

      drawRoundedRect(ctx, cx - barW / 2, barTop, barW, barH, 8);
      ctx.fillStyle = color;
      ctx.globalAlpha = metricMode === 'pct' && !item.passed && numericVal > 0 ? 0.72 : 1;
      ctx.fill();
      ctx.globalAlpha = 1;

      if (isSharer) {
        ctx.strokeStyle = pal.amber;
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      ctx.fillStyle =
        item.isFrozen && metricMode === 'pct'
          ? pal.cyan
          : isSharer
          ? pal.amber
          : item.passed
          ? pal.inkGold
          : pal.inkMuted;
      ctx.font = '700 17px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      const labelTop =
        item.valueLabel ||
        (item.isFrozen && metricMode === 'pct' ? '❄️' : `${item.percent}%`);
      ctx.fillText(labelTop, cx, barTop - 10);

      ctx.fillStyle = isSharer ? pal.amber : pal.inkBody;
      ctx.font = isSharer
        ? '700 18px "Plus Jakarta Sans", sans-serif'
        : '600 18px "Plus Jakarta Sans", sans-serif';
      const firstName = item.member.name.split(' ')[0].slice(0, 7);
      ctx.fillText(firstName, cx, plotBottom + 34);
    });
    ctx.textAlign = 'left';
  }

  // Footer Slogan
  ctx.fillStyle = pal.inkGold;
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('The Walking Wacom • You Never Walk Alone', 92, H - 84);

  return canvas;
}

/**
 * TEMPLATE 3: Personal Progress Summary Card (Tab Tiến Độ — 1080x1240 PNG)
 * Includes: Circular Avatar, Name, 3 KPI metrics (Total Steps, Avg/Day, Career PTS),
 * Week/Month/Year Bar Chart, Unlocked Badges Medallions, and Slogan.
 */
export async function buildPersonalChartCanvas(params: {
  member: Member;
  modeTitle: string;
  isoWeek: number;
  isoYear: number;
  totalSteps: number;
  avgDailySteps?: number;
  careerPts: number;
  rank?: number;
  totalMembers?: number;
  barColor?: string;
  referenceTarget?: number;
  bars: Array<{
    label: string;
    steps: number;
    target: number;
    isCurrent: boolean;
    isFrozen?: boolean;
  }>;
  theme?: ThemeMode;
}): Promise<HTMLCanvasElement> {
  const pal = getCardPalette(params.theme || 'dark');
  const W = 1080;
  const H = 1240;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const chosenColor = params.barColor || getMemberChartColor(params.member);

  ctx.fillStyle = pal.bgOuter;
  ctx.fillRect(0, 0, W, H);
  drawTopWacomRibbon(ctx, W, pal);

  drawRoundedRect(ctx, 48, 50, W - 96, H - 100, 32);
  ctx.fillStyle = pal.bgCard;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Brand + Member Avatar Header
  drawWacomParchmentBadge(ctx, 92, 90, 86);

  ctx.fillStyle = pal.inkGold;
  ctx.font = '700 60px Caveat, cursive';
  ctx.fillText('The Walking Wacom', 198, 140);

  ctx.fillStyle = pal.inkMuted;
  ctx.font = '600 21px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(params.modeTitle.slice(0, 44), 200, 174);

  // Member Circular Avatar on Top Right
  await drawCircularAvatar(ctx, params.member, W - 134, 134, 40, chosenColor);
  ctx.textAlign = 'right';
  ctx.fillStyle = pal.ink;
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(params.member.name.slice(0, 16), W - 190, 128);
  ctx.fillStyle = pal.amber;
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText(
    params.rank && params.totalMembers
      ? `Hạng #${params.rank}/${params.totalMembers} · Chuỗi ${params.member.streakDays}d`
      : `Chuỗi ${params.member.streakDays} ngày`,
    W - 190,
    160
  );
  ctx.textAlign = 'left';

  // 3-KPI Strip (Total Steps | Avg Daily Steps | Career PTS)
  const kpiY = 216;
  const kpiGap = 18;
  const kpiW = (W - 184 - kpiGap * 2) / 3;
  const kpis = [
    { label: 'TỔNG BƯỚC CHÂN', value: params.totalSteps.toLocaleString(), color: chosenColor },
    {
      label: 'TB BƯỚC / NGÀY',
      value: (
        params.avgDailySteps ?? Math.round(params.totalSteps / Math.max(1, params.bars.length))
      ).toLocaleString(),
      color: pal.green,
    },
    { label: 'TỔNG ĐIỂM PTS', value: `${params.careerPts} PTS`, color: pal.amber },
  ];

  kpis.forEach((k, i) => {
    const kx = 92 + i * (kpiW + kpiGap);
    drawRoundedRect(ctx, kx, kpiY, kpiW, 114, 20);
    ctx.fillStyle = pal.bgSub;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = pal.inkMuted;
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(k.label, kx + 24, kpiY + 38);

    ctx.fillStyle = k.color;
    ctx.font = '700 34px "JetBrains Mono", monospace';
    ctx.fillText(k.value, kx + 24, kpiY + 88);
  });

  // Bar Chart Box (supports 4 to 53 bars cleanly!)
  const chartX = 92;
  const chartY = 358;
  const chartW = W - 184;
  const chartH = 520;
  drawRoundedRect(ctx, chartX, chartY, chartW, chartH, 24);
  ctx.fillStyle = pal.bgSub;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.stroke();

  const shown = params.bars;
  const refTarget =
    params.referenceTarget && params.referenceTarget > 0
      ? params.referenceTarget
      : shown.find((b) => b.steps > 0 && b.target > 0)?.target ||
        shown.find((b) => b.target > 0)?.target ||
        0;
  const maxVal = Math.max(1, refTarget, ...shown.map((b) => b.steps));
  const plotBottom = chartY + chartH - 76;
  const plotTop = chartY + 66;
  const plotH = plotBottom - plotTop;
  const dense = shown.length > 14;

  // Target dashed line + exact target steps label
  if (shown.length > 0 && refTarget > 0) {
    const targetY = plotBottom - Math.min(plotH, Math.round((refTarget / maxVal) * plotH));
    ctx.save();
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = pal.amber;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(chartX + 28, targetY);
    ctx.lineTo(chartX + chartW - 28, targetY);
    ctx.stroke();
    ctx.restore();

    if (refTarget > 0) {
      ctx.fillStyle = pal.inkGold;
      ctx.font = '700 17px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(
        `🎯 Mục tiêu: ${refTarget.toLocaleString('vi-VN')} bước`,
        chartX + chartW - 28,
        Math.max(chartY + 28, targetY - 10)
      );
      ctx.textAlign = 'left';
    }
  }

  if (shown.length > 0) {
    const innerW = chartW - 56;
    const slotW = innerW / shown.length;
    const barW = dense ? Math.max(6, slotW * 0.64) : Math.min(52, Math.max(20, slotW * 0.55));
    const radius = dense ? 3 : 8;

    shown.forEach((b, idx) => {
      const cx = chartX + 28 + slotW * idx + slotW / 2;
      const hasSteps = b.steps > 0;
      const barH = hasSteps ? Math.max(10, Math.round((b.steps / maxVal) * plotH)) : 4;
      const barTop = plotBottom - barH;
      const hit = b.steps >= b.target && b.target > 0;

      drawRoundedRect(ctx, cx - barW / 2, barTop, barW, barH, radius);
      ctx.fillStyle = b.isFrozen ? pal.cyan : hasSteps ? chosenColor : pal.barEmpty;
      ctx.globalAlpha = !hasSteps ? 0.45 : b.isCurrent || hit ? 1 : 0.68;
      ctx.fill();
      ctx.globalAlpha = 1;

      if (!dense) {
        ctx.fillStyle = pal.inkBody;
        ctx.font = '700 16px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        const labelVal =
          shown.length <= 7
            ? b.steps.toLocaleString('vi-VN')
            : b.steps >= 10000
            ? `${(b.steps / 1000).toFixed(1).replace(/\.0$/, '')}k`
            : b.steps.toLocaleString('vi-VN');
        ctx.fillText(labelVal, cx, barTop - 10);
      } else if (hasSteps && shown.length <= 31) {
        ctx.fillStyle = pal.inkBody;
        ctx.font = '600 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        const compactVal =
          b.steps >= 1000
            ? `${(b.steps / 1000).toFixed(1).replace(/\.0$/, '')}k`
            : String(b.steps);
        ctx.fillText(compactVal, cx, barTop - 6);
      }

      const showX =
        !dense ||
        idx === 0 ||
        idx === shown.length - 1 ||
        b.isCurrent ||
        (shown.length <= 31 ? (idx + 1) % 5 === 0 : (idx + 1) % 8 === 0);
      if (showX) {
        ctx.fillStyle = b.isCurrent ? pal.inkGold : pal.inkMuted;
        ctx.font = dense
          ? '600 14px "JetBrains Mono", monospace'
          : '700 17px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(b.label, cx, plotBottom + 34);
      }
    });
    ctx.textAlign = 'left';
  }

  // Unlocked Badges Showcase Box
  drawRoundedRect(ctx, 92, 906, W - 184, 126, 22);
  ctx.fillStyle = pal.bgSub;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.stroke();
  drawBadgeMedallionRow(ctx, params.member.unlockedBadgeIds || [], 124, 946, W - 248, pal);

  // Slogan Footer
  ctx.fillStyle = pal.inkGold;
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('The Walking Wacom • You Never Walk Alone', 92, H - 84);

  return canvas;
}

/**
 * Renders a Moment Photo Card or Branded Highlight Card into an HTMLCanvasElement (1080x1240 PNG)
 */
export async function buildBrandedShareCanvas(params: {
  payload: SharePayload;
  photoSrc?: string;
}): Promise<HTMLCanvasElement> {
  const { payload, photoSrc } = params;
  const pal = getCardPalette(payload.theme || 'dark');
  const W = 1080;
  const H = photoSrc ? 1240 : 960;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = pal.bgOuter;
  ctx.fillRect(0, 0, W, H);
  drawTopWacomRibbon(ctx, W, pal);

  drawRoundedRect(ctx, 48, 52, W - 96, H - 104, 32);
  ctx.fillStyle = pal.bgCard;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 3;
  ctx.stroke();

  drawWacomParchmentBadge(ctx, 92, 94, 92);

  ctx.fillStyle = pal.inkGold;
  ctx.font = '700 64px Caveat, cursive';
  ctx.fillText('The Walking Wacom', 206, 148);

  ctx.fillStyle = pal.inkMuted;
  ctx.font = '500 23px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('TP. Bắc Ninh (GMT+7)  ·  You Never Walk Alone', 208, 184);

  if (payload.member) {
    await drawCircularAvatar(ctx, payload.member, W - 134, 140, 40, SQUAD_COLORS[payload.member.squad]);
  }

  let cursorY = 232;

  if (photoSrc) {
    const imgH = 540;
    const imgW = W - 184;
    drawRoundedRect(ctx, 92, cursorY, imgW, imgH, 24);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = pal.bgSub;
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
      // Keep clean frame if image fails CORS/load
    }
    ctx.restore();
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 92, cursorY, imgW, imgH, 24);
    ctx.stroke();
    cursorY += imgH + 36;
  }

  // Content box
  const boxH = H - cursorY - 128;
  drawRoundedRect(ctx, 92, cursorY, W - 184, boxH, 24);
  ctx.fillStyle = pal.bgSub;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  let textY = cursorY + 62;
  ctx.fillStyle = pal.inkGold;
  ctx.font = '700 34px "Plus Jakarta Sans", sans-serif';
  const titleLines = wrapTextLines(ctx, payload.title, W - 252, 2);
  titleLines.forEach((ln) => {
    ctx.fillText(ln, 128, textY);
    textY += 44;
  });

  if (payload.highlight) {
    textY += 12;
    ctx.fillStyle = pal.cyan;
    ctx.font = '700 30px "JetBrains Mono", monospace';
    const hiLines = wrapTextLines(ctx, payload.highlight, W - 252, 2);
    hiLines.forEach((ln) => {
      ctx.fillText(ln, 128, textY);
      textY += 40;
    });
  }

  if (payload.summary) {
    textY += 16;
    ctx.fillStyle = pal.inkBody;
    ctx.font = '500 25px "Plus Jakarta Sans", sans-serif';
    const sumLines = wrapTextLines(ctx, payload.summary, W - 252, 4);
    sumLines.forEach((ln) => {
      ctx.fillText(ln, 128, textY);
      textY += 36;
    });
  }

  ctx.fillStyle = pal.inkGold;
  ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('The Walking Wacom • You Never Walk Alone', 92, H - 84);

  return canvas;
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

export function isMobileShareDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

export function downloadPngBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to read PNG blob as data URL'));
    };
    reader.onerror = () => reject(reader.error || new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

export async function copyPngBlobToClipboard(pngBlob: Blob): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.write !== 'function' ||
    typeof ClipboardItem === 'undefined'
  ) {
    return false;
  }
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'image/png': pngBlob,
      }),
    ]);
    return true;
  } catch {
    return false;
  }
}

export async function sharePngViaSystemSheet(
  pngBlob: Blob,
  fileName: string
): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function'
  ) {
    return 'unsupported';
  }
  const pngFile = new File([pngBlob], fileName, { type: 'image/png' });
  if (typeof navigator.canShare === 'function') {
    try {
      if (!navigator.canShare({ files: [pngFile] })) {
        return 'unsupported';
      }
    } catch {
      return 'unsupported';
    }
  }
  try {
    // Strictly pass ONLY { files: [pngFile] } (no title/text) so Zalo & recent groups appear first
    await navigator.share({
      files: [pngFile],
    });
    return 'shared';
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}

/**
 * Smart Device-Aware Share Engine (`shareChartSnapshot`):
 * - Mobile (iOS Safari / Android Chrome): calls `navigator.share({ files: [pngFile] })` strictly
 *   with ONLY `files: [pngFile]` so OS prioritizes Zalo & recent Zalo group chats in row 1.
 * - Desktop (Windows / macOS): auto-copies `.PNG` directly into Clipboard via
 *   `navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })])` and returns
 *   `mode: 'desktop_preview_modal'` so the centered Share Preview Modal opens with Zalo Web,
 *   Download .PNG, and System Share Sheet buttons.
 */
export async function shareChartSnapshot(params: {
  payload: SharePayload;
  canvas?: HTMLCanvasElement;
  fileName?: string;
}): Promise<OneTapShareResult> {
  const { payload, canvas, fileName = 'the-walking-wacom.png' } = params;

  let pngBlob: Blob;
  let previewDataUrl: string;

  if (canvas) {
    try {
      previewDataUrl = canvas.toDataURL('image/png');
      pngBlob = await canvasToBlob(canvas);
    } finally {
      releaseCanvas(canvas);
    }
  } else if (payload.pngBlob) {
    pngBlob = payload.pngBlob;
    previewDataUrl = payload.imageDataUrl || (await blobToDataUrl(pngBlob));
  } else if (payload.imageDataUrl && payload.imageDataUrl.startsWith('data:image/png')) {
    previewDataUrl = payload.imageDataUrl;
    pngBlob = await dataUrlToBlob(payload.imageDataUrl);
  } else {
    const fallbackCanvas = await buildBrandedShareCanvas({
      payload,
      photoSrc: payload.imageDataUrl,
    });
    try {
      previewDataUrl = fallbackCanvas.toDataURL('image/png');
      pngBlob = await canvasToBlob(fallbackCanvas);
    } finally {
      releaseCanvas(fallbackCanvas);
    }
  }

  // 1. Mobile (iOS / Android): Direct Web Share API with files-only payload for Zalo priority
  if (isMobileShareDevice()) {
    const shareOutcome = await sharePngViaSystemSheet(pngBlob, fileName);
    if (shareOutcome === 'shared') {
      return {
        mode: 'native_share',
        message: 'Đã mở chia sẻ ảnh .PNG — Chọn Zalo hoặc nhóm chat để gửi ngay!',
        blob: pngBlob,
        previewDataUrl,
        fileName,
      };
    }
    if (shareOutcome === 'cancelled') {
      return {
        mode: 'cancelled',
        message: 'Đã hủy chia sẻ ảnh .PNG.',
        blob: pngBlob,
        previewDataUrl,
        fileName,
      };
    }
  }

  // 2. Desktop (Windows / macOS) or mobile fallback: Auto-copy PNG to Clipboard + open Preview Modal
  const copiedToClipboard = await copyPngBlobToClipboard(pngBlob);
  return {
    mode: 'desktop_preview_modal',
    blob: pngBlob,
    previewDataUrl,
    copiedToClipboard,
    fileName,
    message: copiedToClipboard
      ? '✅ Đã tự động Copy ảnh vào bộ nhớ tạm — Vào Zalo nhấn Ctrl + V để gửi ngay!'
      : 'Đã xuất ảnh .PNG — Bấm Tải ảnh hoặc mở Zalo Web để chia sẻ!',
  };
}

/**
 * Backward-compatible export delegating to `shareChartSnapshot`.
 */
export async function shareOneTapToZaloTeams(params: {
  payload: SharePayload;
  canvas?: HTMLCanvasElement;
  fileName?: string;
}): Promise<OneTapShareResult> {
  return shareChartSnapshot(params);
}

/**
 * Single-source Achievement Card .PNG Data URL export with immediate offscreen canvas cleanup.
 */
export async function exportAchievementCardDataUrl(params: {
  member: Member;
  weather: WeatherData;
  breakdown: ScoreBreakdown;
  isoWeekLabel: string;
  tierName: string;
  dateKey: string;
  totalCareerPts: number;
  rank?: number;
  totalMembers?: number;
  theme?: ThemeMode;
}): Promise<string> {
  const canvas = await buildAchievementCardCanvas(params);
  try {
    return canvas.toDataURL('image/png');
  } finally {
    releaseCanvas(canvas);
  }
}

/**
 * TEMPLATE 4: Special Event Arena Live Leaderboard Card (1080x1200 PNG)
 */
export async function buildSpecialEventLeaderboardCanvas(params: {
  eventName: string;
  description: string;
  ruleLabel: string;
  countdownText: string;
  multiplierLabel?: string;
  championBonusPts: number;
  teams: Array<{
    rank: number;
    name: string;
    color: string;
    score: number;
    scoreLabel: string;
    memberCount: number;
    totalSteps: number;
  }>;
  theme?: ThemeMode;
}): Promise<HTMLCanvasElement> {
  const pal = getCardPalette(params.theme || 'dark');
  const W = 1080;
  const H = 1200;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = pal.bgOuter;
  ctx.fillRect(0, 0, W, H);
  drawTopWacomRibbon(ctx, W, pal);

  drawRoundedRect(ctx, 48, 50, W - 96, H - 100, 32);
  ctx.fillStyle = pal.bgCard;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 3;
  ctx.stroke();

  drawWacomParchmentBadge(ctx, 92, 90, 84);

  ctx.fillStyle = pal.inkGold;
  ctx.font = '700 54px Caveat, cursive';
  ctx.fillText('The Walking Wacom · Special Event', 194, 138);

  ctx.fillStyle = pal.ink;
  ctx.font = '800 36px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(params.eventName.slice(0, 34), 92, 232);

  ctx.fillStyle = pal.inkMuted;
  ctx.font = '500 21px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `${params.ruleLabel}  ·  ${params.countdownText}${
      params.multiplierLabel ? `  ·  ${params.multiplierLabel}` : ''
    }`,
    92,
    268
  );

  if (params.description) {
    ctx.fillStyle = pal.inkBody;
    ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(params.description.slice(0, 74), 92, 304);
  }

  // Team Leaderboard Bars
  const boxX = 92;
  const boxY = 338;
  const boxW = W - 184;
  const boxH = 700;
  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 24);
  ctx.fillStyle = pal.bgSub;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  const teams = params.teams.slice(0, 8);
  const maxScore = Math.max(1, ...teams.map((t) => t.score));
  const rowGap = 14;
  const availH = boxH - 56;
  const rowH = Math.min(82, Math.floor((availH - rowGap * Math.max(0, teams.length - 1)) / Math.max(1, teams.length)));

  teams.forEach((team, idx) => {
    const ry = boxY + 28 + idx * (rowH + rowGap);
    const barMaxW = boxW - 64;
    const fillW = Math.max(16, Math.round((team.score / maxScore) * barMaxW));

    ctx.fillStyle = idx === 0 ? pal.amber : pal.ink;
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `#${team.rank}  ${team.name} (${team.memberCount} TV)`,
      boxX + 32,
      ry + 24
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = team.color;
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText(team.scoreLabel, boxX + boxW - 32, ry + 24);
    ctx.textAlign = 'left';

    // Track
    drawRoundedRect(ctx, boxX + 32, ry + 36, barMaxW, 24, 12);
    ctx.fillStyle = pal.barEmpty;
    ctx.fill();

    // Fill
    drawRoundedRect(ctx, boxX + 32, ry + 36, fillW, 24, 12);
    ctx.fillStyle = team.color;
    ctx.fill();
  });

  // Footer
  ctx.fillStyle = pal.inkGold;
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('The Walking Wacom • You Never Walk Alone', 92, H - 84);

  if (params.championBonusPts > 0) {
    ctx.textAlign = 'right';
    ctx.fillStyle = pal.amber;
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText(`🏆 Thưởng Đội Vô Địch: +${params.championBonusPts} PTS/người`, W - 92, H - 84);
    ctx.textAlign = 'left';
  }

  return canvas;
}

