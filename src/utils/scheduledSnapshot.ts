import { getMemberChartColor, TEAM_BONUS_THRESHOLD } from '../config/gameRules';
import {
  ChartSnapshotBar,
  ChartSnapshotSlot,
  Language,
  Member,
  WeatherData,
} from '../types/wacom';
import {
  calculateMemberTodayBreakdown,
  getTodayTargetSteps,
  isMemberFrozenOnDate,
} from './scoring';

export interface ScheduledChartSnapshotPayload {
  docId: string;
  slot: ChartSnapshotSlot;
  snapshotDate: string; // YYYY-MM-DD
  displayDateDM: string; // DD/MM
  bars: ChartSnapshotBar[];
  missingMemberNames: string[];
  passedCount: number;
  totalCount: number;
  teamBonusUnlocked: boolean;
  banterTexts: Record<Language, string>;
}

/**
 * Determine which scheduled reminder / summary slot is currently active (GMT+7):
 * - 21:00 – 21:59 -> '2100' (1st reminder)
 * - 22:00 – 23:58 -> '2200' (2nd sprint reminder)
 * - 23:59         -> '2359' (End-of-day final summary)
 */
export function getActiveChartSnapshotSlot(
  hour: number,
  minute: number
): ChartSnapshotSlot | null {
  if (hour === 23 && minute >= 59) return '2359';
  if (hour === 22 || (hour === 23 && minute < 59)) return '2200';
  if (hour === 21) return '2100';
  return null;
}

export function getChartSnapshotDocId(dateKey: string, slot: ChartSnapshotSlot): string {
  return `chartSnapshot_${dateKey}_${slot}`;
}

function formatMissingList(names: string[], maxDisplay = 5): string {
  if (names.length === 0) return '';
  if (names.length <= maxDisplay) return names.join(', ');
  return `${names.slice(0, maxDisplay).join(', ')} +${names.length - maxDisplay}`;
}

/**
 * Build the complete idempotent payload for a 21:00 / 22:00 / 23:59 daily team chart snapshot.
 */
export function buildDailyChartSnapshotPayload(params: {
  slot: ChartSnapshotSlot;
  dateKey: string;
  displayDateDM: string;
  members: Member[];
  weather: WeatherData;
}): ScheduledChartSnapshotPayload {
  const { slot, dateKey, displayDateDM, members, weather } = params;

  const nonFrozenMembers = members.filter((m) => !isMemberFrozenOnDate(m, dateKey));
  const passedNonFrozen = nonFrozenMembers.filter(
    (m) => m.todaySteps >= getTodayTargetSteps(m, weather)
  );
  const totalCount = nonFrozenMembers.length;
  const passedCount = passedNonFrozen.length;
  const teamPassRate = totalCount > 0 ? passedCount / totalCount : 0;
  const teamBonusUnlocked = totalCount > 0 && teamPassRate >= TEAM_BONUS_THRESHOLD;

  const bars: ChartSnapshotBar[] = members
    .map((m) => {
      const targetSteps = getTodayTargetSteps(m, weather);
      const frozen = isMemberFrozenOnDate(m, dateKey);
      const breakdown = calculateMemberTodayBreakdown(
        m,
        weather,
        teamPassRate,
        m.todaySteps,
        m.todaySubmittedHour,
        0,
        dateKey
      );
      const pct = targetSteps > 0 ? Math.round((m.todaySteps / targetSteps) * 100) : 0;
      return {
        memberId: m.id,
        name: m.name,
        avatarUrl: '',
        chartColor: getMemberChartColor(m),
        steps: m.todaySteps,
        rawSteps: m.todaySteps,
        targetSteps,
        pct,
        passed: !frozen && m.todaySteps > 0,
        frozen,
        pts: breakdown.totalTodayPts,
      };
    })
    .sort((a, b) => b.steps - a.steps || a.name.localeCompare(b.name));

  const activeCount = nonFrozenMembers.filter((m) => m.todaySteps > 0).length;
  const totalTeamSteps = nonFrozenMembers.reduce((sum, m) => sum + Math.max(0, m.todaySteps || 0), 0);
  const topLeader = bars[0];
  const topLeaderLabel =
    topLeader && topLeader.steps > 0
      ? `${topLeader.name} (${topLeader.steps.toLocaleString('en-US')} bước)`
      : '';

  const missingMemberNames = nonFrozenMembers
    .filter((m) => m.todaySteps <= 0)
    .map((m) => m.name);

  const missingDisplay = formatMissingList(missingMemberNames);
  let banterTexts: Record<Language, string>;

  if (slot === '2100') {
    if (missingMemberNames.length > 0) {
      banterTexts = {
        VN: `🕘 Điểm danh 21:00! Đã có ${activeCount}/${totalCount} thành viên nộp bước (Tổng ${totalTeamSteps.toLocaleString('en-US')} bước) — hội chưa lên sóng (${missingDisplay}) ơi, tăng tốc thôi!`,
        EN: `🕘 21:00 Roll Call! ${activeCount}/${totalCount} checked in (${totalTeamSteps.toLocaleString('en-US')} total steps) — haven't logged yet (${missingDisplay}), time to pick up the pace!`,
        ZH: `🕘 21:00 点名提醒！已有 ${activeCount}/${totalCount} 人打卡（总计 ${totalTeamSteps.toLocaleString('en-US')} 步）— 尚未打卡的小伙伴（${missingDisplay}），快加速冲刺吧！`,
        JA: `🕘 21:00の点呼！${activeCount}/${totalCount}名が提出済み（合計 ${totalTeamSteps.toLocaleString('en-US')} 歩）— 未提出のメンバー（${missingDisplay}）、ラストスパートしよう！`,
      };
    } else {
      banterTexts = {
        VN: `🕘 Điểm danh 21:00! Cả đội đã lên sóng đủ mặt (${activeCount}/${totalCount} TV · Tổng ${totalTeamSteps.toLocaleString('en-US')} bước)${topLeaderLabel ? ` · Dẫn đầu: ${topLeaderLabel}` : ''}!`,
        EN: `🕘 21:00 Roll Call! Everyone checked in (${activeCount}/${totalCount} · ${totalTeamSteps.toLocaleString('en-US')} total steps)${topLeaderLabel ? ` · Leader: ${topLeaderLabel}` : ''}!`,
        ZH: `🕘 21:00 点名！全员均已打卡（${activeCount}/${totalCount} 人 · 总计 ${totalTeamSteps.toLocaleString('en-US')} 步）— 保持节奏冲向终点！`,
        JA: `🕘 21:00の点呼！全員が歩数を記録済み（${activeCount}/${totalCount}名 · 合計 ${totalTeamSteps.toLocaleString('en-US')} 歩）— この調子でフィニッシュ！`,
      };
    }
  } else if (slot === '2200') {
    const missingSuffixVn = missingDisplay ? ` (${missingDisplay})` : '';
    const missingSuffixEn = missingDisplay ? ` (${missingDisplay})` : '';
    banterTexts = {
      VN: `🕙 Nước rút 22:00! Còn 2 tiếng trước 23:59 (${activeCount}/${totalCount} TV · ${totalTeamSteps.toLocaleString('en-US')} bước) — tranh thủ chốt ảnh bước chân hôm nay nhé${missingSuffixVn}!`,
      EN: `🕙 22:00 Final Sprint! 2 hours left until 23:59 (${activeCount}/${totalCount} · ${totalTeamSteps.toLocaleString('en-US')} steps) — upload your steps before cutoff${missingSuffixEn}!`,
      ZH: `🕙 22:00 冲刺倒计时！距离 23:59 锁账仅剩 2 小时（${activeCount}/${totalCount} 人 · ${totalTeamSteps.toLocaleString('en-US')} 步）— 别忘了上传今日步数${missingSuffixEn}！`,
      JA: `🕙 22:00 ラストスパート！23:59締切まで残り2時間（${activeCount}/${totalCount}名 · ${totalTeamSteps.toLocaleString('en-US')} 歩）— 今日の歩数を提出しよう${missingSuffixEn}！`,
    };
  } else {
    banterTexts = {
      VN: `🏁 CHỐT SỔ NGÀY ${displayDateDM}! ${activeCount}/${totalCount} thành viên tham gia · Tổng ${totalTeamSteps.toLocaleString('en-US')} bước${topLeaderLabel ? ` · Top #1: ${topLeaderLabel}` : ''}!`,
      EN: `🏁 END-OF-DAY RECAP ${displayDateDM}! ${activeCount}/${totalCount} walkers · Total ${totalTeamSteps.toLocaleString('en-US')} steps${topLeaderLabel ? ` · #1: ${topLeaderLabel}` : ''}!`,
      ZH: `🏁 ${displayDateDM} 今日结账总榜！${activeCount}/${totalCount} 人参与 · 总计 ${totalTeamSteps.toLocaleString('en-US')} 步！`,
      JA: `🏁 ${displayDateDM} 本日締切レポート！${activeCount}/${totalCount}名参加 · 合計 ${totalTeamSteps.toLocaleString('en-US')} 歩！`,
    };
  }

  return {
    docId: getChartSnapshotDocId(dateKey, slot),
    slot,
    snapshotDate: dateKey,
    displayDateDM,
    bars,
    missingMemberNames,
    passedCount,
    totalCount,
    teamBonusUnlocked,
    banterTexts,
  };
}
