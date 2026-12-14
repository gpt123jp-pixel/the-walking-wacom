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
  const passRatePct = totalCount > 0 ? Math.round(teamPassRate * 100) : 0;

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
        avatarUrl: m.avatarUrl || '',
        chartColor: getMemberChartColor(m),
        steps: m.todaySteps,
        targetSteps,
        pct,
        passed: !frozen && m.todaySteps >= targetSteps,
        frozen,
        pts: breakdown.totalTodayPts,
      };
    })
    .sort((a, b) => b.pct - a.pct || b.steps - a.steps || a.name.localeCompare(b.name));

  const missingMemberNames = nonFrozenMembers
    .filter((m) => m.todaySteps <= 0)
    .map((m) => m.name);

  const missingDisplay = formatMissingList(missingMemberNames);
  let banterTexts: Record<Language, string>;

  if (slot === '2100') {
    if (missingMemberNames.length > 0) {
      banterTexts = {
        VN: `🕘 Điểm danh 21:00! Còn gần 3 tiếng nữa để chốt sổ ngày — hội chưa lên sóng (${missingDisplay}) ơi, tăng tốc thôi!`,
        EN: `🕘 21:00 Roll Call! Nearly 3 hours left before cutoff — haven't logged yet (${missingDisplay}), time to pick up the pace!`,
        ZH: `🕘 21:00 点名提醒！距离今日截止还有近 3 小时 — 尚未打卡的小伙伴（${missingDisplay}），快加速冲刺吧！`,
        JA: `🕘 21:00の点呼！本日の締切まであと約3時間 — 未提出のメンバー（${missingDisplay}）、ラストスパートしよう！`,
      };
    } else {
      banterTexts = {
        VN: `🕘 Điểm danh 21:00! Cả đội đã lên sóng đủ mặt (${passedCount}/${totalCount} PASS · ${passRatePct}%) — giữ nhịp đẹp về đích nhé!`,
        EN: `🕘 21:00 Roll Call! Everyone has checked in (${passedCount}/${totalCount} PASS · ${passRatePct}%) — keep the momentum going!`,
        ZH: `🕘 21:00 点名！全员均已打卡（${passedCount}/${totalCount} 达标 · ${passRatePct}%）— 保持节奏冲向终点！`,
        JA: `🕘 21:00の点呼！全員が歩数を記録済み（${passedCount}/${totalCount} PASS · ${passRatePct}%）— この調子でフィニッシュ！`,
      };
    }
  } else if (slot === '2200') {
    const missingSuffixVn = missingDisplay ? ` (${missingDisplay})` : '';
    const missingSuffixEn = missingDisplay ? ` (${missingDisplay})` : '';
    banterTexts = {
      VN: `🕙 Nước rút 22:00! Chỉ còn 2 tiếng trước khi khóa sổ 23:59 — đừng để đứt chuỗi Streak và lỡ Team Bonus +3 PTS nhé${missingSuffixVn}!`,
      EN: `🕙 22:00 Final Sprint! Only 2 hours left until 23:59 cutoff — protect your Streak and lock in the +3 PTS Team Bonus${missingSuffixEn}!`,
      ZH: `🕙 22:00 冲刺倒计时！距离 23:59 锁账仅剩 2 小时 — 守住连胜 Streak，一起拿下全队 +3 PTS 奖励${missingSuffixEn}！`,
      JA: `🕙 22:00 ラストスパート！23:59の締切まで残り2時間 — 連続記録とチームボーナス +3 PTS を守り抜こう${missingSuffixEn}！`,
    };
  } else {
    const bonusVn = teamBonusUnlocked
      ? `🎉 ĐẠT Team Bonus +3 PTS (${passedCount}/${totalCount} PASS · ${passRatePct}%)`
      : `Kết quả toàn đội: ${passedCount}/${totalCount} PASS (${passRatePct}%)`;
    const bonusEn = teamBonusUnlocked
      ? `🎉 +3 PTS Team Bonus UNLOCKED (${passedCount}/${totalCount} PASS · ${passRatePct}%)`
      : `Team Result: ${passedCount}/${totalCount} PASS (${passRatePct}%)`;
    const bonusZh = teamBonusUnlocked
      ? `🎉 已解锁全队 +3 PTS 奖励（${passedCount}/${totalCount} 达标 · ${passRatePct}%）`
      : `全队战绩：${passedCount}/${totalCount} 达标（${passRatePct}%）`;
    const bonusJa = teamBonusUnlocked
      ? `🎉 チームボーナス +3 PTS 達成（${passedCount}/${totalCount} PASS · ${passRatePct}%）`
      : `チーム結果：${passedCount}/${totalCount} PASS（${passRatePct}%）`;

    banterTexts = {
      VN: `🏁 CHỐT SỔ NGÀY ${displayDateDM}! Bảng vàng chung cuộc hôm nay & ${bonusVn}!`,
      EN: `🏁 END-OF-DAY RECAP ${displayDateDM}! Today's final standings & ${bonusEn}!`,
      ZH: `🏁 ${displayDateDM} 今日结账总榜！今日最终排名 & ${bonusZh}！`,
      JA: `🏁 ${displayDateDM} 本日締切レポート！最終ランキング＆${bonusJa}！`,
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
