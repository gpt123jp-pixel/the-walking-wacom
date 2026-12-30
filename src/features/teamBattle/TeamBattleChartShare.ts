import { loadTeamAvatarImage } from '../../components/TeamAvatar';
import { ChartSnapshotBar, OfficialRecapTeamRow, ThemeMode } from '../../types/wacom';
import { formatCompactBattleSteps } from './rules';
import { BattleSeasonSummary, BattleTeamStanding } from './types';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Render Team Battle Comparison Chart (Stacked or Total) onto high-DPI Canvas (.PNG).
 * Respects Fog of War automatically: rival teams are masked as "🔒 Ẩn" when fogActive & !canSeeAll.
 */
export async function buildTeamBattleChartCanvas(params: {
  title: string;
  subtitle: string;
  standings: BattleTeamStanding[];
  chartMode: 'stacked' | 'total';
  fogActive: boolean;
  viewerTeamId: string | null;
  canSeeAll: boolean;
  scopeIsSeason: boolean;
  theme: ThemeMode;
}): Promise<HTMLCanvasElement> {
  const {
    title,
    subtitle,
    standings,
    chartMode,
    fogActive,
    viewerTeamId,
    canSeeAll,
    scopeIsSeason,
    theme,
  } = params;

  const isDark = theme === 'dark';
  const W = 1080;
  const H = 760;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Background
  ctx.fillStyle = isDark ? '#0F1115' : '#F6F4EF';
  ctx.fillRect(0, 0, W, H);

  // Outer card frame
  ctx.fillStyle = isDark ? '#171A21' : '#FFFFFF';
  ctx.strokeStyle = isDark ? '#262A34' : '#E2DDD2';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 32, 32, W - 64, H - 64, 24);
  ctx.fill();
  ctx.stroke();

  // Header
  ctx.fillStyle = isDark ? '#F9E8C4' : '#8C6700';
  ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`⚔️ ${title}`, 68, 92);

  ctx.fillStyle = isDark ? '#9AA3B5' : '#4B5563';
  ctx.font = '500 18px "JetBrains Mono", monospace';
  ctx.fillText(subtitle, 68, 126);

  // Fog badge text on right
  ctx.textAlign = 'right';
  ctx.fillStyle = fogActive && !canSeeAll ? '#F9D00E' : '#8FC341';
  ctx.font = '600 17px "JetBrains Mono", monospace';
  ctx.fillText(
    fogActive && !canSeeAll ? '🔒 SƯƠNG MÙ CHIẾN THUẬT' : '🔓 CÔNG KHAI TOÀN BẢNG',
    W - 68,
    92
  );
  ctx.textAlign = 'left';

  // Plot area
  const plotLeft = 80;
  const plotRight = W - 80;
  const plotTop = 175;
  const plotBottom = H - 145;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  // Baseline
  ctx.strokeStyle = isDark ? '#2C3240' : '#D5CFC3';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(plotLeft, plotBottom);
  ctx.lineTo(plotRight, plotBottom);
  ctx.stroke();

  const visibleStepsList = standings.map((s) => {
    const hidden = fogActive && !canSeeAll && s.teamId !== viewerTeamId;
    if (hidden) return 0;
    return scopeIsSeason ? s.cumulativeEffectiveSteps : s.dayEffectiveSteps;
  });
  const maxSteps = Math.max(10000, ...visibleStepsList);

  const teamAvatarImages = await Promise.all(
    standings.map((team) => loadTeamAvatarImage(team.teamId, team.teamName))
  );

  const count = Math.max(1, standings.length);
  const slotW = plotW / count;
  const barW = Math.min(168, slotW * 0.62);

  standings.forEach((team, idx) => {
    const isHidden = fogActive && !canSeeAll && team.teamId !== viewerTeamId;
    const totalVal = scopeIsSeason ? team.cumulativeEffectiveSteps : team.dayEffectiveSteps;
    const centerX = plotLeft + slotW * idx + slotW / 2;
    const x = centerX - barW / 2;

    if (isHidden) {
      // Frosted masked column
      const maskedH = Math.round(plotH * 0.42);
      const y = plotBottom - maskedH;
      ctx.fillStyle = isDark ? '#232834' : '#E7E3D8';
      ctx.strokeStyle = isDark ? '#3A4152' : '#C9C2B3';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      drawRoundedRect(ctx, x, y, barW, maskedH, 14);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = isDark ? '#F9D00E' : '#8C6700';
      ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🔒 Ẩn', centerX, y + maskedH / 2 - 4);
      const scopePts = scopeIsSeason ? team.cumulativeRankPoints : team.dayRankPoints;
      ctx.fillStyle = isDark ? '#9AA3B5' : '#4B5563';
      ctx.font = '500 14px "JetBrains Mono", monospace';
      ctx.fillText(
        scopePts > 0 ? `${scopePts}đ xếp hạng` : '0đ · Chờ cập nhật',
        centerX,
        y + maskedH / 2 + 22
      );
    } else if (chartMode === 'stacked' && totalVal > 0) {
      const totalBarH = Math.max(24, Math.round((totalVal / maxSteps) * (plotH - 42)));
      let currentY = plotBottom;

      // Stack bottom-to-top (membersDescending[0] = highest at bottom!)
      team.membersDescending.forEach((m) => {
        if (m.effectiveSteps <= 0) return;
        const segH = Math.max(2, (m.effectiveSteps / totalVal) * totalBarH);
        const segY = currentY - segH;

        ctx.fillStyle = m.segmentColor;
        ctx.fillRect(x, segY, barW, segH);

        // Subtle separator line
        ctx.strokeStyle = isDark ? 'rgba(15,17,21,0.55)' : 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x, segY, barW, segH);

        if (segH >= 24) {
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 14px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          const shortName = m.name.length > 9 ? `${m.name.slice(0, 8)}…` : m.name;
          ctx.fillText(
            `${shortName} • ${formatCompactBattleSteps(m.effectiveSteps)}`,
            centerX,
            segY + segH / 2 + 5
          );
        }
        currentY = segY;
      });

      // Top total label
      ctx.fillStyle = isDark ? '#F2F4F8' : '#14161A';
      ctx.font = '700 20px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(totalVal.toLocaleString('en-US'), centerX, plotBottom - totalBarH - 12);
    } else {
      const totalBarH = totalVal > 0 ? Math.max(16, Math.round((totalVal / maxSteps) * (plotH - 42))) : 8;
      const y = plotBottom - totalBarH;
      ctx.fillStyle = team.teamColor;
      drawRoundedRect(ctx, x, y, barW, totalBarH, 12);
      ctx.fill();

      ctx.fillStyle = isDark ? '#F2F4F8' : '#14161A';
      ctx.font = '700 20px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(totalVal.toLocaleString('en-US'), centerX, y - 12);
    }

    // Team avatar + name & rank below baseline
    ctx.fillStyle = team.teamColor;
    ctx.font = '700 19px "Plus Jakarta Sans", sans-serif';
    const avatarImg = teamAvatarImages[idx];
    const avatarSize = 26;
    const gap = 8;
    const textW = ctx.measureText(team.teamName).width;
    if (avatarImg) {
      const totalW = avatarSize + gap + textW;
      const startX = centerX - totalW / 2;
      ctx.drawImage(avatarImg, startX, plotBottom + 14, avatarSize, avatarSize);
      ctx.textAlign = 'left';
      ctx.fillText(team.teamName, startX + avatarSize + gap, plotBottom + 34);
    } else {
      ctx.textAlign = 'center';
      ctx.fillText(team.teamName, centerX, plotBottom + 34);
    }

    const labelPts = scopeIsSeason ? team.cumulativeRankPoints : team.dayRankPoints;
    const labelBuPts = scopeIsSeason ? team.cumulativeBottomUpPoints : team.dayBottomUpPoints;
    const rankLabel = team.rank > 0 ? `#${team.rank}` : '—';
    ctx.textAlign = 'center';
    ctx.fillStyle = isDark ? '#9AA3B5' : '#4B5563';
    ctx.font = '600 15px "JetBrains Mono", monospace';
    ctx.fillText(
      labelBuPts > 0 ? `${rankLabel} · ${labelPts}đ (+${labelBuPts} BU)` : `${rankLabel} · ${labelPts}đ`,
      centerX,
      plotBottom + 60
    );
  });

  // Footer
  ctx.textAlign = 'left';
  ctx.fillStyle = isDark ? '#6B7280' : '#6B7280';
  ctx.font = '500 15px "JetBrains Mono", monospace';
  ctx.fillText('The Walking Wacom — Team Battle · You Never Walk Alone', 68, H - 56);

  return canvas;
}

/**
 * Render 23:59 Nightly Internal Team Chart (.PNG) for a single team
 */
export async function buildInternalTeamNightlyCanvas(params: {
  team: BattleTeamStanding;
  dateLabel: string;
  theme: ThemeMode;
}): Promise<HTMLCanvasElement> {
  const { team, dateLabel, theme } = params;
  const isDark = theme === 'dark';
  const W = 1080;
  const H = 680;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isDark ? '#0F1115' : '#F6F4EF';
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = isDark ? '#171A21' : '#FFFFFF';
  ctx.strokeStyle = team.teamColor;
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 32, 32, W - 64, H - 64, 24);
  ctx.fill();
  ctx.stroke();

  const teamAvatarImg = await loadTeamAvatarImage(team.teamId, team.teamName);
  const headerTextX = teamAvatarImg ? 132 : 68;
  if (teamAvatarImg) {
    ctx.drawImage(teamAvatarImg, 68, 66, 50, 50);
  }

  ctx.fillStyle = team.teamColor;
  ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`📊 CHỐT SỔ 23:59 · ${team.teamName.toUpperCase()}`, headerTextX, 92);

  ctx.fillStyle = isDark ? '#9AA3B5' : '#4B5563';
  ctx.font = '600 17px "JetBrains Mono", monospace';
  ctx.fillText(
    `Ngày ${dateLabel} · Tổng đội: ${team.dayEffectiveSteps.toLocaleString('en-US')} bước QĐ · ${
      team.dayRankPoints
    }đ${team.teamSlogan ? ` · "${team.teamSlogan}"` : ''}`,
    headerTextX,
    126
  );

  const members = team.membersDescending;
  const maxVal = Math.max(5000, ...members.map((m) => m.effectiveSteps));
  const plotLeft = 80;
  const plotRight = W - 80;
  const plotTop = 185;
  const plotBottom = H - 135;
  const plotH = plotBottom - plotTop;
  const slotW = (plotRight - plotLeft) / Math.max(1, members.length);
  const barW = Math.min(115, slotW * 0.62);

  ctx.strokeStyle = isDark ? '#2C3240' : '#D5CFC3';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(plotLeft, plotBottom);
  ctx.lineTo(plotRight, plotBottom);
  ctx.stroke();

  members.forEach((m, idx) => {
    const cx = plotLeft + slotW * idx + slotW / 2;
    const x = cx - barW / 2;
    const h = m.effectiveSteps > 0 ? Math.max(18, Math.round((m.effectiveSteps / maxVal) * (plotH - 42))) : 8;
    const y = plotBottom - h;

    ctx.fillStyle = m.segmentColor;
    drawRoundedRect(ctx, x, y, barW, h, 10);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = isDark ? '#F2F4F8' : '#14161A';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.fillText(formatCompactBattleSteps(m.effectiveSteps), cx, y - 10);

    ctx.fillStyle = isDark ? '#F9E8C4' : '#14161A';
    ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(m.name.length > 10 ? `${m.name.slice(0, 9)}…` : m.name, cx, plotBottom + 32);

    ctx.fillStyle = isDark ? '#9AA3B5' : '#4B5563';
    ctx.font = '500 14px "JetBrains Mono", monospace';
    ctx.fillText(
      `${m.contributionPct}% · ×${m.multiplier}`,
      cx,
      plotBottom + 54
    );
  });

  ctx.textAlign = 'left';
  ctx.fillStyle = '#6B7280';
  ctx.font = '500 15px "JetBrains Mono", monospace';
  ctx.fillText('Báo cáo nội bộ 23:59 · The Walking Wacom Team Battle', 68, H - 56);

  return canvas;
}

/**
 * Render 06:00 AM Season Finale Awards Poster (.PNG)
 */
export async function buildSeasonFinaleCanvas(params: {
  summary: BattleSeasonSummary;
  theme: ThemeMode;
}): Promise<HTMLCanvasElement> {
  const { summary, theme } = params;
  const isDark = theme === 'dark';
  const W = 1080;
  const H = summary.femaleBestRunner ? 900 : 820;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isDark ? '#0F1115' : '#F6F4EF';
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = isDark ? '#171A21' : '#FFFFFF';
  ctx.strokeStyle = '#F9D00E';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 32, 32, W - 64, H - 64, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isDark ? '#F9D00E' : '#8C6700';
  ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('🏆 TỔNG KẾT CHUNG CUỘC — TEAM BATTLE', 68, 96);

  ctx.fillStyle = isDark ? '#9AA3B5' : '#4B5563';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText(summary.stageLabel, 68, 130);

  const finaleTeamAvatars = await Promise.all(
    summary.standings.map((team) => loadTeamAvatarImage(team.teamId, team.teamName))
  );

  let y = 180;
  summary.standings.forEach((team, idx) => {
    const medal = idx === 0 ? '🏆' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : '4️⃣';
    ctx.fillStyle = isDark ? '#1D212B' : '#EFECE5';
    drawRoundedRect(ctx, 68, y, W - 136, 58, 14);
    ctx.fill();

    const rowAvatar = finaleTeamAvatars[idx];
    const rowTextX = rowAvatar ? 136 : 92;
    if (rowAvatar) {
      ctx.drawImage(rowAvatar, 88, y + 11, 36, 36);
    }

    ctx.fillStyle = team.teamColor;
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    const isChamp = team.rank === 1 && team.cumulativeEffectiveSteps > 0;
    const rankTitle =
      team.rank > 0
        ? `${medal} #${team.rank} ${team.teamName}${isChamp ? ' · Wacom chân dẻo' : ''}`
        : `— ${team.teamName}`;
    ctx.fillText(rankTitle, rowTextX, y + 37);

    ctx.textAlign = 'right';
    ctx.fillStyle = isDark ? '#F2F4F8' : '#14161A';
    ctx.font = '700 21px "JetBrains Mono", monospace';
    ctx.fillText(
      `${team.cumulativeRankPoints} điểm · ${team.cumulativeEffectiveSteps.toLocaleString('en-US')} bước`,
      W - 92,
      y + 37
    );
    ctx.textAlign = 'left';
    y += 72;
  });

  y += 18;
  // Chiếc giày vàng Wacom (Golden Boot)
  if (summary.goldenBoot) {
    ctx.fillStyle = isDark ? 'rgba(249,208,14,0.14)' : 'rgba(181,137,0,0.12)';
    drawRoundedRect(ctx, 68, y, W - 136, 68, 16);
    ctx.fill();

    ctx.fillStyle = isDark ? '#F9D00E' : '#8C6700';
    ctx.font = '700 21px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `👟 CHIẾC GIÀY VÀNG WACOM: ${summary.goldenBoot.name} (${summary.goldenBoot.teamName})`,
      92,
      y + 42
    );
    ctx.textAlign = 'right';
    ctx.font = '700 21px "JetBrains Mono", monospace';
    ctx.fillText(
      `${summary.goldenBoot.totalEffectiveSteps.toLocaleString('en-US')} bước`,
      W - 92,
      y + 42
    );
    ctx.textAlign = 'left';
    y += 86;
  }

  // Backbone Trio
  summary.backboneAwards.forEach((b) => {
    ctx.fillStyle = isDark ? '#1D212B' : '#EFECE5';
    drawRoundedRect(ctx, 68, y, W - 136, 56, 14);
    ctx.fill();

    ctx.fillStyle = isDark ? '#F2F4F8' : '#14161A';
    ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`🦴 ${b.emoji} ${b.title}: ${b.name} (${b.teamName})`, 92, y + 36);

    ctx.textAlign = 'right';
    ctx.fillStyle = b.teamColor;
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.fillText(`${b.totalEffectiveSteps.toLocaleString('en-US')} bước`, W - 92, y + 36);
    ctx.textAlign = 'left';
    y += 68;
  });

  // 5th Award: Giải 4 — Nữ Runner Xuất Sắc Wacom
  if (summary.femaleBestRunner) {
    ctx.fillStyle = isDark ? 'rgba(225,14,117,0.16)' : 'rgba(225,14,117,0.10)';
    drawRoundedRect(ctx, 68, y, W - 136, 58, 14);
    ctx.fill();

    ctx.fillStyle = '#E10E75';
    ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `🌸 GIẢI 4 · NỮ RUNNER XUẤT SẮC: ${summary.femaleBestRunner.name} (${summary.femaleBestRunner.teamName})`,
      92,
      y + 37
    );

    ctx.textAlign = 'right';
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.fillText(
      `${summary.femaleBestRunner.totalEffectiveSteps.toLocaleString('en-US')} bước`,
      W - 92,
      y + 37
    );
    ctx.textAlign = 'left';
    y += 70;
  }

  ctx.fillStyle = '#6B7280';
  ctx.font = '500 15px "JetBrains Mono", monospace';
  ctx.fillText('The Walking Wacom — You Never Walk Alone', 68, H - 54);

  return canvas;
}

/**
 * Render 09:00 AM Public Full-League Official Daily Recap Card (.PNG)
 * Displays the 3 teams with Giải Chính (7v7v7), Trận Đấu Phụ (4v4v4), and Tổng điểm ngày,
 * strictly respecting Fog of War for opponent step totals.
 */
export async function buildOfficial0900PublicRecapCanvas(params: {
  dateLabel: string;
  rows: OfficialRecapTeamRow[];
  hasBottomUp: boolean;
  fogActive: boolean;
  viewerTeamId: string | null;
  canSeeAll: boolean;
  theme: ThemeMode;
}): Promise<HTMLCanvasElement> {
  const { dateLabel, rows, hasBottomUp, fogActive, viewerTeamId, canSeeAll, theme } = params;
  const isDark = theme === 'dark';
  const W = 1080;
  const H = Math.max(620, 320 + rows.length * 108);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isDark ? '#0F1115' : '#F6F4EF';
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = isDark ? '#171A21' : '#FFFFFF';
  ctx.strokeStyle = '#F9D00E';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 32, 32, W - 64, H - 64, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isDark ? '#F9D00E' : '#8C6700';
  ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`🏁 KẾT QUẢ CHÍNH THỨC NGÀY ${dateLabel} (CHỐT SỔ 09:00 AM)`, 68, 92);

  ctx.fillStyle = isDark ? '#9AA3B5' : '#4B5563';
  ctx.font = '600 16px "JetBrains Mono", monospace';
  ctx.fillText(
    fogActive && !canSeeAll
      ? '🔒 SƯƠNG MÙ CHIẾN THUẬT · Công khai điểm xếp hạng, giữ kín bước đối thủ'
      : '🔓 CÔNG KHAI TOÀN GIẢI · Giải Chính (7v7v7) + Trận Phụ Bottom-Up (4v4v4)',
    68,
    126
  );

  // Column header strip
  const headerY = 176;
  ctx.fillStyle = isDark ? '#9AA3B5' : '#4B5563';
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText('ĐỘI THI ĐẤU', 84, headerY);
  ctx.textAlign = 'right';
  ctx.fillText('GIẢI CHÍNH', W - 360, headerY);
  ctx.fillText('TRẬN PHỤ 4v4v4', W - 205, headerY);
  ctx.fillText('TỔNG ĐIỂM', W - 84, headerY);
  ctx.textAlign = 'left';

  const avatars = await Promise.all(
    rows.map((r) => loadTeamAvatarImage(r.teamId, r.teamName))
  );

  let y = 198;
  rows.forEach((row, idx) => {
    const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉';
    const showSteps = !fogActive || canSeeAll || row.teamId === viewerTeamId;

    ctx.fillStyle = isDark ? '#1D212B' : '#EFECE5';
    drawRoundedRect(ctx, 68, y, W - 136, 86, 16);
    ctx.fill();
    if (idx === 0) {
      ctx.strokeStyle = row.color;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    const avatarImg = avatars[idx];
    const nameX = avatarImg ? 148 : 92;
    if (avatarImg) {
      ctx.drawImage(avatarImg, 88, y + 20, 46, 46);
    }

    ctx.fillStyle = row.color;
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${medal} #${row.rank} ${row.teamName}`, nameX, y + 40);

    ctx.fillStyle = isDark ? '#9AA3B5' : '#4B5563';
    ctx.font = '500 15px "JetBrains Mono", monospace';
    ctx.fillText(
      showSteps
        ? `${row.effectiveSteps.toLocaleString('en-US')} bước QĐ · ${row.activeCount}/${row.memberCount} TV`
        : '🔒 Bước quy đổi đang ẩn (Fog of War)',
      nameX,
      y + 66
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = isDark ? '#F2F4F8' : '#14161A';
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText(`${row.mainPoints}đ`, W - 360, y + 52);

    ctx.fillStyle = hasBottomUp && row.bottomUpPoints > 0 ? '#8FC341' : isDark ? '#9AA3B5' : '#6B7280';
    ctx.fillText(hasBottomUp ? `+${row.bottomUpPoints}đ` : '—', W - 205, y + 52);

    ctx.fillStyle = isDark ? '#F9D00E' : '#8C6700';
    ctx.font = '700 26px "JetBrains Mono", monospace';
    ctx.fillText(`${row.totalPoints}đ`, W - 84, y + 52);
    ctx.textAlign = 'left';

    y += 104;
  });

  ctx.fillStyle = '#6B7280';
  ctx.font = '500 15px "JetBrains Mono", monospace';
  ctx.fillText('The Walking Wacom — Team Battle Official 09:00 AM Recap', 68, H - 54);
  return canvas;
}

/**
 * Render 09:00 AM Internal Per-Team Step Ranking Bar Chart (.PNG) for Zalo sharing.
 */
export async function buildOfficial0900InternalTeamCanvas(params: {
  teamId: string;
  teamName: string;
  teamColor: string;
  dateLabel: string;
  totalSteps: number;
  dayPoints?: number;
  bars: ChartSnapshotBar[];
  theme: ThemeMode;
}): Promise<HTMLCanvasElement> {
  const { teamId, teamName, teamColor, dateLabel, totalSteps, dayPoints, bars, theme } = params;
  const isDark = theme === 'dark';
  const W = 1080;
  const H = 700;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isDark ? '#0F1115' : '#F6F4EF';
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = isDark ? '#171A21' : '#FFFFFF';
  ctx.strokeStyle = teamColor;
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 32, 32, W - 64, H - 64, 24);
  ctx.fill();
  ctx.stroke();

  const teamAvatarImg = await loadTeamAvatarImage(teamId, teamName);
  const headerTextX = teamAvatarImg ? 132 : 68;
  if (teamAvatarImg) {
    ctx.drawImage(teamAvatarImg, 68, 66, 50, 50);
  }

  ctx.fillStyle = teamColor;
  ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`📊 XẾP HẠNG NỘI BỘ ${teamName.toUpperCase()} — NGÀY ${dateLabel}`, headerTextX, 92);

  ctx.fillStyle = isDark ? '#9AA3B5' : '#4B5563';
  ctx.font = '600 17px "JetBrains Mono", monospace';
  ctx.fillText(
    `Chốt sổ 09:00 AM · Tổng đội: ${totalSteps.toLocaleString('en-US')} bước QĐ${
      typeof dayPoints === 'number' && dayPoints > 0 ? ` · ${dayPoints}đ ngày` : ''
    }`,
    headerTextX,
    126
  );

  const sortedBars = [...bars].sort((a, b) => b.steps - a.steps || a.name.localeCompare(b.name));
  const maxVal = Math.max(3000, ...sortedBars.map((b) => b.steps));
  const plotLeft = 80;
  const plotRight = W - 80;
  const plotTop = 195;
  const plotBottom = H - 140;
  const plotH = plotBottom - plotTop;
  const slotW = (plotRight - plotLeft) / Math.max(1, sortedBars.length);
  const barW = Math.min(110, slotW * 0.62);

  ctx.strokeStyle = isDark ? '#2C3240' : '#D5CFC3';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(plotLeft, plotBottom);
  ctx.lineTo(plotRight, plotBottom);
  ctx.stroke();

  sortedBars.forEach((b, idx) => {
    const cx = plotLeft + slotW * idx + slotW / 2;
    const x = cx - barW / 2;
    const h = b.steps > 0 ? Math.max(18, Math.round((b.steps / maxVal) * (plotH - 46))) : 8;
    const y = plotBottom - h;

    ctx.fillStyle = b.steps > 0 ? b.chartColor : isDark ? '#2C3240' : '#D5CFC3';
    drawRoundedRect(ctx, x, y, barW, h, 10);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = idx === 0 && b.steps > 0 ? '#F9D00E' : isDark ? '#F2F4F8' : '#14161A';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.fillText(b.steps > 0 ? formatCompactBattleSteps(b.steps) : '0', cx, y - 12);

    ctx.fillStyle = isDark ? '#F9E8C4' : '#14161A';
    ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
    const shortName = b.name.length > 10 ? `${b.name.slice(0, 9)}…` : b.name;
    ctx.fillText(`#${idx + 1} ${shortName}`, cx, plotBottom + 32);

    ctx.fillStyle = isDark ? '#9AA3B5' : '#4B5563';
    ctx.font = '500 14px "JetBrains Mono", monospace';
    const mult = b.multiplier && b.multiplier > 1 ? ` · ×${b.multiplier}` : '';
    const rawStr =
      typeof b.rawSteps === 'number' && b.rawSteps > 0
        ? `Gốc ${formatCompactBattleSteps(b.rawSteps)}${mult}`
        : `${b.steps.toLocaleString('en-US')} bước`;
    ctx.fillText(rawStr, cx, plotBottom + 56);
  });

  ctx.textAlign = 'left';
  ctx.fillStyle = '#6B7280';
  ctx.font = '500 15px "JetBrains Mono", monospace';
  ctx.fillText('Báo cáo nội bộ 09:00 AM · The Walking Wacom Team Battle', 68, H - 56);

  return canvas;
}
