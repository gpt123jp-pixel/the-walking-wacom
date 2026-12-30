import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Lock,
  RotateCcw,
  Share2,
  X,
} from 'lucide-react';
import { getMemberChartColor } from '../config/gameRules';
import { WACOM_BADGES } from '../data/seedData';
import { Translations } from '../i18n/translations';
import {
  fetchMemberDailyLogsHistory,
  FirestoreDailyLogDoc,
  FirestoreWeeklyConfigDoc,
  resolveDailyTargetFromWeeklyConfig,
} from '../lib/firestoreSync';
import {
  Member,
  MonthlyHistoryEntry,
  SharePayload,
  ThemeMode,
  WeatherData,
  WeeklyHistoryEntry,
} from '../types/wacom';
import {
  calculateDailyPts,
  formatISOWeekDateRange,
  formatJoinedDateDDMMYYYY,
  getDatesOfISOWeek,
  getDatesOfMonth,
  getDaysSinceJoined,
  getISOWeekInfo,
  getISOWeeksInMonth,
  getISOWeeksInYear,
  getMemberTotalPts,
  getMemberWeeklyBaseTarget,
  isMemberFrozenOnDate,
  isRookieGracePeriod,
} from '../utils/scoring';
import { UserAvatar } from './UserAvatar';
import { WacomColorPicker } from './WacomColorPicker';
import { WacomBadgeGlyph } from './WacomLogo';

interface ProgressTabProps {
  t: Translations;
  member: Member;
  weather: WeatherData;
  isoWeek: number;
  isoYear: number;
  todayDateKey: string;
  teamPassRate: number;
  memberRank?: number;
  totalMembers?: number;
  theme: ThemeMode;
  onUpdateChartColor?: (hex: string) => Promise<void>;
  onShare: (payload: SharePayload) => void;
}

type RootChartMode = 'day' | 'week' | 'month' | 'year';

interface ChartBarItem {
  key: string;
  label: string;
  fullLabel: string;
  sublabel: string;
  steps: number;
  target: number;
  pts: number;
  isCurrent: boolean;
  isSelected?: boolean;
  isFrozen?: boolean;
  passed: boolean;
}

const ROOT_MODES: RootChartMode[] = ['day', 'week', 'month', 'year'];

const VIETNAMESE_WEEKDAYS = [
  'Chủ nhật',
  'Thứ 2',
  'Thứ 3',
  'Thứ 4',
  'Thứ 5',
  'Thứ 6',
  'Thứ 7',
];

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function formatDateDDMMYYYY(dateKey: string): string {
  const [y, m, d] = dateKey.split('-');
  if (!y || !m || !d) return dateKey;
  return `${d}/${m}/${y}`;
}

function formatSelectedDateVietnamese(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekday = VIETNAMESE_WEEKDAYS[dt.getUTCDay()] || '';
  return `${weekday}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

/**
 * Pick the representative daily target from positive recorded targets within a week's 7 days (T2–CN).
 * Uses frequency mode so a single backfilled/edited day cannot distort the whole week's target line.
 */
function pickDisplayedWeekTarget(
  recordedTargets: number[],
  isCurrentWeek: boolean,
  currentDailyTarget: number
): number | null {
  const valid = recordedTargets.filter((v) => Number.isFinite(v) && v > 0);
  if (valid.length === 0) return null;

  const counts = new Map<number, { count: number; firstIdx: number; lastIdx: number }>();
  valid.forEach((val, idx) => {
    const prev = counts.get(val);
    if (prev) {
      prev.count += 1;
      prev.lastIdx = idx;
    } else {
      counts.set(val, { count: 1, firstIdx: idx, lastIdx: idx });
    }
  });

  const entries = Array.from(counts.entries());
  entries.sort((a, b) => {
    // 1. Highest frequency wins
    if (b[1].count !== a[1].count) return b[1].count - a[1].count;
    // 2. Tie-breaker for past weeks: prefer historical target distinct from current week's target, else earliest day
    if (!isCurrentWeek) {
      const aHistorical = a[0] !== currentDailyTarget ? 1 : 0;
      const bHistorical = b[0] !== currentDailyTarget ? 1 : 0;
      if (bHistorical !== aHistorical) return bHistorical - aHistorical;
      return a[1].firstIdx - b[1].firstIdx;
    }
    // 3. Tie-breaker for current week: prefer current live target, else latest day
    const aCurrent = a[0] === currentDailyTarget ? 1 : 0;
    const bCurrent = b[0] === currentDailyTarget ? 1 : 0;
    if (bCurrent !== aCurrent) return bCurrent - aCurrent;
    return b[1].lastIdx - a[1].lastIdx;
  });

  return entries[0][0];
}

export const ProgressTab: React.FC<ProgressTabProps> = React.memo(({
  t,
  member,
  weather,
  isoWeek,
  isoYear,
  todayDateKey,
  teamPassRate,
  memberRank,
  totalMembers,
  theme,
  onUpdateChartColor,
  onShare,
}) => {
  const currentMonthFromToday = Number(todayDateKey.slice(5, 7)) || 12;
  const [rootMode, setRootMode] = useState<RootChartMode>('day');
  const [selectedDate, setSelectedDate] = useState<string>(todayDateKey);
  const [viewWeek, setViewWeek] = useState<number>(isoWeek);
  const [viewMonth, setViewMonth] = useState<number>(currentMonthFromToday);
  const [viewYear, setViewYear] = useState<number>(isoYear);
  const [evidenceModalOpen, setEvidenceModalOpen] = useState<boolean>(false);

  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [pinnedTooltipIndex, setPinnedTooltipIndex] = useState<number | null>(null);

  const [dailyLogs, setDailyLogs] = useState<FirestoreDailyLogDoc[]>([]);
  const [weeklyConfigs, setWeeklyConfigs] = useState<Record<string, FirestoreWeeklyConfigDoc>>({});
  const [liveWeeklyHistory, setLiveWeeklyHistory] = useState<WeeklyHistoryEntry[] | null>(null);
  const [liveMonthlyHistory, setLiveMonthlyHistory] = useState<MonthlyHistoryEntry[] | null>(null);

  // Horizontal scroll container + current bar ref for smooth auto-scroll in Tháng (1-31) / Năm (T1-T12)
  const chartScrollRef = useRef<HTMLDivElement | null>(null);
  const currentBarRef = useRef<HTMLButtonElement | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  // Horizontal drag/swipe on the 4-mode segmented control
  const switcherSwipeRef = useRef<{ startX: number | null }>({ startX: null });

  const activeTooltipIdx = pinnedTooltipIndex ?? hoveredIndex;
  const userBarColor = getMemberChartColor(member);

  // Keep selectedDate / viewWeek / viewMonth / viewYear synced when switching members or after midnight rollover
  useEffect(() => {
    setSelectedDate(todayDateKey);
    setViewWeek(isoWeek);
    setViewMonth(currentMonthFromToday);
    setViewYear(isoYear);
    setPinnedTooltipIndex(null);
    setHoveredIndex(null);
    setEvidenceModalOpen(false);
  }, [member.id, todayDateKey, isoWeek, isoYear, currentMonthFromToday]);

  // Close floating tooltip when tapping/clicking anywhere outside a chart bar or date picker
  useEffect(() => {
    if (pinnedTooltipIndex === null) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        !target?.closest('[data-progress-chart-bar]') &&
        !target?.closest('[data-progress-date-picker]')
      ) {
        setPinnedTooltipIndex(null);
        setHoveredIndex(null);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [pinnedTooltipIndex]);

  const frozenDatesKey = (member.frozenDates || []).join(',');

  // On-demand load of member's full historical dailyLogs (up to 400 days)
  useEffect(() => {
    let cancelled = false;
    const frozenList = frozenDatesKey ? frozenDatesKey.split(',') : [];
    fetchMemberDailyLogsHistory({
      userId: member.id,
      baseSteps: member.week1Capacity,
      currentIsoWeek: isoWeek,
      currentIsoYear: isoYear,
      frozenDates: frozenList,
      joinedAtDate: member.joinedAtDate,
    })
      .then((res) => {
        if (cancelled) return;
        setDailyLogs(res.logs);
        setWeeklyConfigs(res.weeklyConfigs);
        setLiveWeeklyHistory(res.weeklyHistory.length > 0 ? res.weeklyHistory : null);
        setLiveMonthlyHistory(res.monthlyHistory.length > 0 ? res.monthlyHistory : null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [
    member.id,
    member.week1Capacity,
    frozenDatesKey,
    member.joinedAtDate,
    member.todaySteps,
    isoWeek,
    isoYear,
  ]);

  const joinedFormatted = formatJoinedDateDDMMYYYY(member.joinedAtDate);
  const inRookieGrace = isRookieGracePeriod(member.joinedAtDate, todayDateKey);
  const daysSinceJoined = getDaysSinceJoined(member.joinedAtDate, todayDateKey);
  const baseDailyTarget = getMemberWeeklyBaseTarget(member);

  // Map dailyLogs by YYYY-MM-DD, preserving exact recorded historical targetSteps/dailyTarget + evidence image
  const dailyLogMap = useMemo(() => {
    const map = new Map<
      string,
      {
        steps: number;
        recordedTarget: number;
        target: number;
        pts: number;
        passed: boolean;
        isFrozen: boolean;
        proofImageUrl?: string;
      }
    >();

    for (const log of dailyLogs) {
      if (!log.logDate) continue;
      const steps = Number(log.steps) || 0;
      const recordedTarget = Number(log.targetSteps || log.dailyTarget) || 0;
      const target = recordedTarget > 0 ? recordedTarget : baseDailyTarget;
      const pts = Number(log.ptsEarned) || 0;
      const isFrozen = isMemberFrozenOnDate(member, log.logDate);
      map.set(log.logDate, {
        steps,
        recordedTarget,
        target,
        pts,
        passed: steps >= target && target > 0,
        isFrozen,
        proofImageUrl: log.proofImageUrl || undefined,
      });
    }

    // Ensure today's live state is immediately reflected even before refetch completes
    const todayBreakdown = calculateDailyPts(
      member,
      weather,
      teamPassRate,
      undefined,
      undefined,
      0,
      todayDateKey
    );
    const existingToday = map.get(todayDateKey);
    const todayFrozen = isMemberFrozenOnDate(member, todayDateKey);
    if (member.todaySteps > 0 || todayFrozen || existingToday) {
      const steps = Math.max(member.todaySteps, existingToday?.steps ?? 0);
      map.set(todayDateKey, {
        steps,
        recordedTarget: baseDailyTarget,
        target: baseDailyTarget,
        pts: member.todaySteps > 0 ? todayBreakdown.totalTodayPts : existingToday?.pts ?? 0,
        passed: steps >= baseDailyTarget,
        isFrozen: todayFrozen,
        proofImageUrl: existingToday?.proofImageUrl || member.todayProofImage || undefined,
      });
    }

    return map;
  }, [dailyLogs, member, weather, teamPassRate, todayDateKey, baseDailyTarget]);

  const effectiveWeeklyHistory = liveWeeklyHistory ?? member.weeklyHistory;
  const effectiveMonthlyHistory = liveMonthlyHistory ?? member.monthlyHistory;

  const weeklyHistoryMap = useMemo(() => {
    const map = new Map<string, WeeklyHistoryEntry>();
    for (const entry of effectiveWeeklyHistory) {
      map.set(`${entry.year}-W${entry.isoWeek}`, entry);
    }
    return map;
  }, [effectiveWeeklyHistory]);

  const monthlyHistoryMap = useMemo(() => {
    const map = new Map<string, MonthlyHistoryEntry>();
    for (const entry of effectiveMonthlyHistory) {
      map.set(`${entry.year}-M${entry.month}`, entry);
    }
    return map;
  }, [effectiveMonthlyHistory]);

  /**
   * Resolve exact historical daily target (`weekDailyTarget`) for any ISO week (y, w):
   * - Current ISO week: uses live active `baseDailyTarget`
   * - Past ISO weeks:
   *   Priority 1: Recorded `log.targetSteps` / `log.dailyTarget` directly from the 7 days (T2–CN) of week (y, w)
   *   Priority 2: Stored `users/{userId}/weeklyConfigs/{weekId}` or `weeklyHistory[weekId]`
   *   Priority 3: Fallback to current `baseDailyTarget` ONLY when that week has zero historical records
   */
  const resolveWeekDailyTarget = useMemo(() => {
    const cache = new Map<string, number>();
    return (y: number, w: number): number => {
      const cacheKey = `${y}-W${w}`;
      const cached = cache.get(cacheKey);
      if (cached !== undefined) return cached;

      const isCurrentWeek = y === isoYear && w === isoWeek;
      if (isCurrentWeek) {
        cache.set(cacheKey, baseDailyTarget);
        return baseDailyTarget;
      }

      // Priority 1: Direct extraction from the 7 days (T2–CN) of week (y, w) in dailyLogs
      const weekDates = getDatesOfISOWeek(y, w);
      const loggedTargetsWithSteps: number[] = [];
      const allRecordedTargets: number[] = [];
      for (const d of weekDates) {
        const log = dailyLogMap.get(d.dateKey);
        if (log && log.recordedTarget > 0) {
          allRecordedTargets.push(log.recordedTarget);
          if (log.steps > 0) {
            loggedTargetsWithSteps.push(log.recordedTarget);
          }
        }
      }
      const fromLogs = pickDisplayedWeekTarget(
        loggedTargetsWithSteps.length > 0 ? loggedTargetsWithSteps : allRecordedTargets,
        false,
        baseDailyTarget
      );
      if (fromLogs && fromLogs > 0) {
        cache.set(cacheKey, fromLogs);
        return fromLogs;
      }

      // Priority 2a: Stored weeklyConfigs/{weekId}
      const paddedKey = `${y}-W${String(w).padStart(2, '0')}`;
      const cfg =
        weeklyConfigs[paddedKey] ||
        weeklyConfigs[cacheKey] ||
        (y === isoYear ? weeklyConfigs[`W${w}`] || weeklyConfigs[`W${String(w).padStart(2, '0')}`] : undefined);
      const fromConfig = resolveDailyTargetFromWeeklyConfig(cfg);
      if (fromConfig && fromConfig > 0) {
        cache.set(cacheKey, fromConfig);
        return fromConfig;
      }

      // Priority 2b: Live weeklyHistory entry if populated from real historical logs
      if (liveWeeklyHistory) {
        const hist = weeklyHistoryMap.get(cacheKey);
        if (hist && hist.target > 0) {
          const histDaily = Math.round(hist.target / 7);
          cache.set(cacheKey, histDaily);
          return histDaily;
        }
      }

      // Priority 3: Fallback to current member weekly target (empty week with zero historical data)
      cache.set(cacheKey, baseDailyTarget);
      return baseDailyTarget;
    };
  }, [isoYear, isoWeek, baseDailyTarget, weeklyConfigs, dailyLogMap, liveWeeklyHistory, weeklyHistoryMap]);

  // Helper to aggregate exact daily logs for a list of dates using per-day historical targets
  const aggregateDateKeys = (
    dateKeys: string[],
    fallbackDailyTarget: number,
    fallbackSteps = 0,
    fallbackTarget = 0,
    fallbackPts = 0
  ) => {
    let steps = 0;
    let target = 0;
    let pts = 0;
    let passDays = 0;
    let frozenDays = 0;
    let loggedCount = 0;

    for (const dk of dateKeys) {
      const log = dailyLogMap.get(dk);
      if (log) {
        const dayTarget = log.recordedTarget > 0 ? log.recordedTarget : fallbackDailyTarget;
        loggedCount += 1;
        steps += log.steps;
        target += dayTarget;
        pts += log.pts;
        if (log.steps >= dayTarget && dayTarget > 0) passDays += 1;
        if (log.isFrozen) frozenDays += 1;
      } else {
        target += fallbackDailyTarget;
        if (isMemberFrozenOnDate(member, dk)) frozenDays += 1;
      }
    }

    if (loggedCount === 0 && fallbackSteps > 0) {
      return {
        steps: fallbackSteps,
        target: fallbackTarget || dateKeys.length * fallbackDailyTarget,
        pts: fallbackPts,
        passDays: Math.min(
          dateKeys.length,
          Math.round(fallbackSteps / Math.max(1, fallbackDailyTarget))
        ),
        frozenDays,
      };
    }

    return {
      steps,
      target: target || dateKeys.length * fallbackDailyTarget,
      pts,
      passDays,
      frozenDays,
    };
  };

  // 1-Tap timeframe mode switch
  const selectRootMode = (nextMode: RootChartMode) => {
    setRootMode(nextMode);
    setPinnedTooltipIndex(null);
    setHoveredIndex(null);
  };

  // Dedicated navigation handlers per timeframe granularity
  const clearTooltipState = () => {
    setPinnedTooltipIndex(null);
    setHoveredIndex(null);
  };

  // Select any past or current date: auto-jump to its ISO week/month/year, highlight its bar, and auto-open its tooltip
  const handleSelectDate = (rawDateKey: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDateKey)) return;
    const clamped = rawDateKey > todayDateKey ? todayDateKey : rawDateKey;
    const [y, m, d] = clamped.split('-').map(Number);
    if (!y || !m || !d) return;

    const iso = getISOWeekInfo(new Date(y, m - 1, d));
    const weekDates = getDatesOfISOWeek(iso.isoYear, iso.isoWeek);
    const dayIdx = weekDates.findIndex((item) => item.dateKey === clamped);

    setSelectedDate(clamped);
    setRootMode('day');
    setViewYear(iso.isoYear);
    setViewWeek(iso.isoWeek);
    setViewMonth(m);
    setEvidenceModalOpen(false);
    if (dayIdx >= 0) {
      setPinnedTooltipIndex(dayIdx);
      setHoveredIndex(dayIdx);
    } else {
      clearTooltipState();
    }
  };

  // Ngày mode: ‹ / › moves by ISO Week
  const handleStepWeek = (delta: -1 | 1) => {
    clearTooltipState();
    let nextW = viewWeek + delta;
    let nextY = viewYear;
    const maxW = getISOWeeksInYear(nextY);
    if (nextW < 1) {
      nextY -= 1;
      nextW = getISOWeeksInYear(nextY);
    } else if (nextW > maxW) {
      nextY += 1;
      nextW = 1;
    }
    setViewYear(nextY);
    setViewWeek(nextW);
  };

  // Tuần (Tháng stepper) & Tháng mode: ‹ / › moves by Month (rolling year smoothly at 1 ↔ 12)
  const handleStepMonth = (delta: -1 | 1) => {
    clearTooltipState();
    let nextM = viewMonth + delta;
    let nextY = viewYear;
    if (nextM < 1) {
      nextY -= 1;
      nextM = 12;
    } else if (nextM > 12) {
      nextY += 1;
      nextM = 1;
    }
    setViewYear(nextY);
    setViewMonth(nextM);
  };

  // Tuần (Năm stepper) & Năm mode: ‹ / › moves by Year
  const handleStepYear = (delta: -1 | 1) => {
    clearTooltipState();
    setViewYear((y) => y + delta);
  };

  // Build bars, range title, and exact historical referenceTarget for the selected 1-tap timeframe
  const { chartBars, rangeTitle, weekSpanLabel, chartReferenceTarget } = useMemo(() => {
    const currentMonthNum = Number(todayDateKey.slice(5, 7)) || 1;
    const currentYearNum = Number(todayDateKey.slice(0, 4)) || isoYear;

    const buildWeekDaysBars = (y: number, w: number) => {
      const dates = getDatesOfISOWeek(y, w);
      const isCurrentWeek = y === isoYear && w === isoWeek;

      // Inspect raw 7-day entries first so displayedWeekTarget comes DIRECTLY from the displayed week's bars
      const rawDays = dates.map((d) => {
        const log = dailyLogMap.get(d.dateKey);
        return {
          d,
          log,
          steps: log?.steps ?? 0,
          recordedTarget: log?.recordedTarget ?? 0,
          pts: log?.pts ?? 0,
          isFrozen: log?.isFrozen || isMemberFrozenOnDate(member, d.dateKey),
        };
      });

      const recordedWithSteps = rawDays
        .filter((item) => item.steps > 0 && item.recordedTarget > 0)
        .map((item) => item.recordedTarget);
      const allRecorded = rawDays
        .filter((item) => item.recordedTarget > 0)
        .map((item) => item.recordedTarget);

      const directTarget = !isCurrentWeek
        ? pickDisplayedWeekTarget(
            recordedWithSteps.length > 0 ? recordedWithSteps : allRecorded,
            false,
            baseDailyTarget
          )
        : null;

      const displayedWeekTarget =
        directTarget && directTarget > 0 ? directTarget : resolveWeekDailyTarget(y, w);

      const bars: ChartBarItem[] = rawDays.map(({ d, steps, recordedTarget, pts, isFrozen }) => {
        const target = recordedTarget > 0 ? recordedTarget : displayedWeekTarget;
        const passed = steps >= target && target > 0;
        return {
          key: d.dateKey,
          label: d.shortLabel,
          fullLabel: `${d.shortLabel} • ${d.dm}`,
          sublabel: isFrozen ? '❄️ Đóng băng' : passed ? 'PASS' : d.dm,
          steps,
          target,
          pts,
          isCurrent: d.dateKey === todayDateKey,
          isSelected: d.dateKey === selectedDate,
          isFrozen,
          passed,
        };
      });
      return { bars, weekDailyTarget: displayedWeekTarget };
    };

    const buildMonthWeeksBars = (y: number, m: number) => {
      const weeks = getISOWeeksInMonth(y, m);
      const bars: ChartBarItem[] = weeks.map((wk) => {
        const fullWeekDates = getDatesOfISOWeek(wk.isoYear, wk.isoWeek).map((d) => d.dateKey);
        const weekDailyTarget = resolveWeekDailyTarget(wk.isoYear, wk.isoWeek);
        const weeklyTarget = weekDailyTarget * 7;
        const hist = weeklyHistoryMap.get(`${wk.isoYear}-W${wk.isoWeek}`);
        const agg = aggregateDateKeys(
          fullWeekDates,
          weekDailyTarget,
          hist?.steps ?? 0,
          weeklyTarget,
          hist?.pts ?? 0
        );
        const isCurrent = wk.isoYear === isoYear && wk.isoWeek === isoWeek;
        const steps = isCurrent ? Math.max(agg.steps, member.todaySteps) : agg.steps;
        return {
          key: `${wk.isoYear}-W${wk.isoWeek}`,
          label: wk.label,
          fullLabel: `Tuần ${wk.label} (${formatISOWeekDateRange(wk.isoYear, wk.isoWeek)})`,
          sublabel: `${agg.passDays}/7 PASS`,
          steps,
          target: weeklyTarget,
          pts: agg.pts,
          isCurrent,
          isFrozen: agg.frozenDays >= 7,
          passed: steps >= weeklyTarget && weeklyTarget > 0,
        };
      });
      const span =
        weeks.length > 0 ? `${weeks[0].label}–${weeks[weeks.length - 1].label}` : '';
      const currentBar = bars.find((b) => b.isCurrent);
      const activeOrLoggedBar =
        currentBar || [...bars].reverse().find((b) => b.steps > 0) || bars[bars.length - 1];
      return { bars, span, refTarget: activeOrLoggedBar?.target || baseDailyTarget * 7 };
    };

    const buildMonthDaysBars = (y: number, m: number) => {
      const days = getDatesOfMonth(y, m);
      const bars: ChartBarItem[] = days.map((d) => {
        const [dy, dm, dd] = d.dateKey.split('-').map(Number);
        const dIso = getISOWeekInfo(new Date(dy, dm - 1, dd));
        const weekDailyTarget = resolveWeekDailyTarget(dIso.isoYear, dIso.isoWeek);
        const log = dailyLogMap.get(d.dateKey);
        const isFrozen = log?.isFrozen || isMemberFrozenOnDate(member, d.dateKey);
        const steps = log?.steps ?? 0;
        const target = log && log.recordedTarget > 0 ? log.recordedTarget : weekDailyTarget;
        const pts = log?.pts ?? 0;
        const passed = steps >= target && target > 0;
        return {
          key: d.dateKey,
          label: d.label,
          fullLabel: `Ngày ${d.dm}/${y}`,
          sublabel: isFrozen ? '❄️ Đóng băng' : passed ? 'PASS' : d.dm,
          steps,
          target,
          pts,
          isCurrent: d.dateKey === todayDateKey,
          isSelected: d.dateKey === selectedDate,
          isFrozen,
          passed,
        };
      });
      const currentBar = bars.find((b) => b.isCurrent);
      const latestLoggedBar = [...bars].reverse().find((b) => b.steps > 0);
      const refTarget =
        currentBar?.target || latestLoggedBar?.target || bars[bars.length - 1]?.target || baseDailyTarget;
      return { bars, refTarget };
    };

    const buildYearMonthsBars = (y: number) => {
      const bars: ChartBarItem[] = Array.from({ length: 12 }, (_, i) => {
        const m = i + 1;
        const monthDays = getDatesOfMonth(y, m);
        const days = monthDays.map((d) => d.dateKey);
        // Compute exact monthly target by summing each day's historical week target
        let monthTargetSum = 0;
        let monthSteps = 0;
        let monthPts = 0;
        let monthPassDays = 0;
        let loggedCount = 0;
        for (const d of monthDays) {
          const [dy, dm, dd] = d.dateKey.split('-').map(Number);
          const dIso = getISOWeekInfo(new Date(dy, dm - 1, dd));
          const weekDailyTarget = resolveWeekDailyTarget(dIso.isoYear, dIso.isoWeek);
          const log = dailyLogMap.get(d.dateKey);
          const dayTarget = log && log.recordedTarget > 0 ? log.recordedTarget : weekDailyTarget;
          monthTargetSum += dayTarget;
          if (log) {
            loggedCount += 1;
            monthSteps += log.steps;
            monthPts += log.pts;
            if (log.steps >= dayTarget && dayTarget > 0) monthPassDays += 1;
          }
        }
        const hist = monthlyHistoryMap.get(`${y}-M${m}`);
        const isCurrent = y === currentYearNum && m === currentMonthNum;
        const steps =
          loggedCount > 0
            ? isCurrent
              ? Math.max(monthSteps, member.todaySteps)
              : monthSteps
            : isCurrent
            ? Math.max(hist?.steps ?? 0, member.todaySteps)
            : hist?.steps ?? 0;
        const target = monthTargetSum || hist?.target || baseDailyTarget * days.length;
        const pts = loggedCount > 0 ? monthPts : hist?.pts ?? 0;
        return {
          key: `${y}-M${m}`,
          label: `T${m}`,
          fullLabel: `Tháng ${m}/${y}`,
          sublabel: `${monthPassDays}/${days.length} ngày PASS`,
          steps,
          target,
          pts,
          isCurrent,
          passed: steps >= target && target > 0,
        };
      });
      const currentBar = bars.find((b) => b.isCurrent);
      const latestLoggedBar = [...bars].reverse().find((b) => b.steps > 0);
      const refTarget =
        currentBar?.target || latestLoggedBar?.target || bars[bars.length - 1]?.target || baseDailyTarget * 30;
      return { bars, refTarget };
    };

    if (rootMode === 'day') {
      const { bars, weekDailyTarget } = buildWeekDaysBars(viewYear, viewWeek);
      return {
        chartBars: bars,
        rangeTitle: `Tuần W${viewWeek} (${formatISOWeekDateRange(viewYear, viewWeek)})`,
        weekSpanLabel: '',
        chartReferenceTarget: weekDailyTarget,
      };
    }

    if (rootMode === 'week') {
      const { bars, span, refTarget } = buildMonthWeeksBars(viewYear, viewMonth);
      return {
        chartBars: bars,
        rangeTitle: `Tháng ${viewMonth}/${viewYear}${span ? ` · ${span}` : ''}`,
        weekSpanLabel: span,
        chartReferenceTarget: refTarget,
      };
    }

    if (rootMode === 'month') {
      const { bars, refTarget } = buildMonthDaysBars(viewYear, viewMonth);
      return {
        chartBars: bars,
        rangeTitle: `Tháng ${viewMonth}/${viewYear}`,
        weekSpanLabel: '',
        chartReferenceTarget: refTarget,
      };
    }

    // Root mode === 'year': 12 Months (T1–T12) of viewYear, stepping by Year
    const totalW = getISOWeeksInYear(viewYear);
    const { bars, refTarget } = buildYearMonthsBars(viewYear);
    return {
      chartBars: bars,
      rangeTitle: `Năm ${viewYear} · W1–W${totalW}`,
      weekSpanLabel: '',
      chartReferenceTarget: refTarget,
    };
  }, [
    rootMode,
    viewWeek,
    viewMonth,
    viewYear,
    dailyLogMap,
    weeklyHistoryMap,
    monthlyHistoryMap,
    resolveWeekDailyTarget,
    member,
    todayDateKey,
    selectedDate,
    isoWeek,
    isoYear,
    baseDailyTarget,
  ]);

  // Selected Day Summary Card data (strictly resolved against the selected date's historical week target)
  const selectedDaySummary = useMemo(() => {
    const [sy, sm, sd] = selectedDate.split('-').map(Number);
    const selIso =
      sy && sm && sd
        ? getISOWeekInfo(new Date(sy, sm - 1, sd))
        : { isoYear, isoWeek, label: `W${isoWeek}` };
    const weekDailyTarget = resolveWeekDailyTarget(selIso.isoYear, selIso.isoWeek);
    const log = dailyLogMap.get(selectedDate);
    const steps = log?.steps ?? 0;
    const target = log && log.recordedTarget > 0 ? log.recordedTarget : weekDailyTarget;
    const pct = target > 0 ? Math.round((steps / target) * 100) : 0;
    const pts = log?.pts ?? 0;
    const isFrozen = log?.isFrozen || isMemberFrozenOnDate(member, selectedDate);
    const passed = !isFrozen && steps >= target && target > 0;
    return {
      dateKey: selectedDate,
      dateLabel: formatSelectedDateVietnamese(selectedDate),
      isoWeekLabel: `W${selIso.isoWeek}`,
      isToday: selectedDate === todayDateKey,
      steps,
      target,
      pct,
      pts,
      isFrozen,
      passed,
      proofImageUrl: log?.proofImageUrl,
    };
  }, [selectedDate, todayDateKey, isoYear, isoWeek, resolveWeekDailyTarget, dailyLogMap, member]);

  // Smooth horizontal auto-scroll to active day (in Tháng mode) or active month (in Năm mode)
  useEffect(() => {
    if (rootMode !== 'month' && rootMode !== 'year') return;
    const container = chartScrollRef.current;
    if (!container) return;

    const rafId = requestAnimationFrame(() => {
      const targetEl = currentBarRef.current;
      if (targetEl) {
        const targetLeft =
          targetEl.offsetLeft - container.clientWidth / 2 + targetEl.offsetWidth / 2;
        container.scrollTo({
          left: Math.max(0, targetLeft),
          behavior: 'smooth',
        });
      } else {
        container.scrollTo({ left: 0, behavior: 'smooth' });
      }
    });

    return () => cancelAnimationFrame(rafId);
  }, [rootMode, viewMonth, viewYear, chartBars.length]);

  const displayedTarget = chartReferenceTarget > 0 ? chartReferenceTarget : baseDailyTarget;
  const chartMaxY = Math.max(1, displayedTarget, ...chartBars.map((b) => b.steps));
  const tooltipBar =
    activeTooltipIdx !== null && chartBars[activeTooltipIdx]
      ? chartBars[activeTooltipIdx]
      : null;

  const { totalStepsInView, nonZeroBars } = useMemo(() => {
    let total = 0;
    let active = 0;
    for (const b of chartBars) {
      total += b.steps;
      if (b.steps > 0) active += 1;
    }
    return { totalStepsInView: total, nonZeroBars: active };
  }, [chartBars]);

  const avgDailySteps = useMemo(() => {
    if (rootMode === 'day' || rootMode === 'month') {
      return Math.round(totalStepsInView / Math.max(1, nonZeroBars || 1));
    }
    const activeDays = member.joinedAtDate
      ? Math.max(1, daysSinceJoined)
      : Math.max(1, nonZeroBars * 7);
    return Math.round(totalStepsInView / activeDays);
  }, [rootMode, totalStepsInView, nonZeroBars, member.joinedAtDate, daysSinceJoined]);

  const careerPts = useMemo(
    () => getMemberTotalPts(member, weather, teamPassRate, todayDateKey),
    [member, weather, teamPassRate, todayDateKey]
  );
  const totalWeeksInViewYear = getISOWeeksInYear(viewYear);

  const handleShareChart = async () => {
    const { buildPersonalChartCanvas } = await import('../utils/shareOneTap');
    const canvas = await buildPersonalChartCanvas({
      member,
      modeTitle: rangeTitle,
      isoWeek: viewWeek,
      isoYear: viewYear,
      totalSteps: totalStepsInView,
      avgDailySteps,
      careerPts,
      rank: memberRank,
      totalMembers,
      barColor: userBarColor,
      referenceTarget: displayedTarget,
      bars: chartBars.map((b) => ({
        label: b.label,
        steps: b.steps,
        target: b.target,
        isCurrent: b.isCurrent,
        isFrozen: b.isFrozen,
      })),
      theme,
    });
    onShare({
      title: `${t.progress.personalReport} · ${member.name}`,
      highlight: `${rangeTitle}: ${totalStepsInView.toLocaleString()} ${t.weather.stepsUnit} · ${careerPts} PTS`,
      summary: `${t.progress.currentStreak}: ${member.streakDays} ${t.progress.daysUnit} · ${t.progress.badgesTitle}: ${member.unlockedBadgeIds.length}/12 · "${t.slogan}"`,
      canvas,
      member,
      theme,
      fileName: `TheWalkingWacom_${member.name.replace(/\s+/g, '')}_${rootMode}.png`,
    });
  };

  const switcherLabels: Record<RootChartMode, string> = {
    day: 'Ngày',
    week: 'Tuần',
    month: 'Tháng',
    year: 'Năm',
  };

  const targetLinePct = Math.min(
    100,
    Math.max(2, Number(((displayedTarget / chartMaxY) * 100).toFixed(2)))
  );

  const formatBarTopSteps = (steps: number): string => {
    if (steps <= 0) return rootMode === 'day' || rootMode === 'week' ? '0' : '';
    if (rootMode === 'day' || rootMode === 'week') return steps.toLocaleString('vi-VN');
    if (steps >= 100000) return `${Math.round(steps / 1000)}k`;
    if (steps >= 1000) return `${(steps / 1000).toFixed(1).replace(/\.0$/, '')}k`;
    return String(steps);
  };

  const isHorizontallyScrollable = rootMode === 'month' || rootMode === 'year';

  // Position tooltip cleanly inside top of chart without requiring dead top padding
  const tooltipAlignClass = (() => {
    if (!tooltipBar || activeTooltipIdx === null || isHorizontallyScrollable) {
      return 'left-1/2 -translate-x-1/2';
    }
    const ratioPos = chartBars.length > 1 ? activeTooltipIdx / (chartBars.length - 1) : 0.5;
    if (ratioPos < 0.25) return 'left-1 translate-x-0';
    if (ratioPos > 0.75) return 'right-1 translate-x-0';
    return 'left-1/2 -translate-x-1/2';
  })();

  return (
    <div className="space-y-5 pb-24 lg:pb-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <KpiBox
          label={t.progress.totalSteps}
          value={totalStepsInView.toLocaleString()}
          sub={rangeTitle.length > 26 ? `${rangeTitle.slice(0, 26)}…` : rangeTitle}
          accentClass="text-brand-cyan"
        />
        <KpiBox
          label={t.progress.avgDaily}
          value={avgDailySteps.toLocaleString()}
          sub={t.weather.stepsUnit}
          accentClass="text-brand-green"
        />
        <KpiBox
          label={t.progress.totalPts}
          value={`${careerPts}`}
          sub={memberRank && totalMembers ? `Hạng #${memberRank}/${totalMembers}` : 'PTS'}
          accentClass="text-brand-amber"
        />
        <KpiBox
          label={t.progress.currentStreak}
          value={`${member.streakDays}`}
          sub={t.progress.daysUnit}
          accentClass="text-brand-magenta"
        />
      </div>

      {/* Streamlined Personal Progress Chart (Synced with FeedTab UX) */}
      <section className="bg-surface-card border border-line rounded-2xl p-4 sm:p-6">
        {/* Compact Line 1: Title + 5 Wacom Color Dots + 4-Mode Switcher + Share */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3.5 border-b border-line">
          <div className="flex items-start gap-2.5 min-w-0">
            <UserAvatar user={member} size="md" showRing className="mt-0.5" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-semibold text-ink truncate">
                  {t.progress.personalReport}
                </h2>
                <span className="text-xs font-semibold text-ink-muted truncate">
                  · {member.name}
                </span>
                {onUpdateChartColor && (
                  <WacomColorPicker
                    value={userBarColor}
                    size="sm"
                    onChange={(hex) => {
                      onUpdateChartColor(hex).catch(() => {});
                    }}
                  />
                )}
              </div>
              <p className="text-xs text-ink-muted mt-0.5 font-mono tabular-nums">
                {t.progress.isoWeekLabel}: W{isoWeek}/{isoYear}
                {joinedFormatted ? ` · Gia nhập: ${joinedFormatted}` : ''}
                {inRookieGrace ? ` · 🌱 Tân binh (${daysSinceJoined}/3)` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2 flex-wrap">
            {/* 4-Timeframe 1-Tap Switcher (Click or Horizontal Swipe) */}
            <div
              onPointerDown={(e) => {
                switcherSwipeRef.current.startX = e.clientX;
              }}
              onPointerUp={(e) => {
                const sx = switcherSwipeRef.current.startX;
                switcherSwipeRef.current.startX = null;
                if (sx === null) return;
                const dx = e.clientX - sx;
                if (Math.abs(dx) < 36) return;
                const curIdx = ROOT_MODES.indexOf(rootMode);
                const nextIdx =
                  dx < 0
                    ? Math.min(ROOT_MODES.length - 1, curIdx + 1)
                    : Math.max(0, curIdx - 1);
                if (nextIdx !== curIdx) selectRootMode(ROOT_MODES[nextIdx]);
              }}
              className="inline-flex items-center p-1 rounded-xl bg-surface-sub border border-line touch-pan-y select-none"
            >
              {ROOT_MODES.map((m) => {
                const isActive = rootMode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => selectRootMode(m)}
                    style={isActive ? { backgroundColor: userBarColor } : undefined}
                    title={m === 'week' ? `Tuần (W1–W${totalWeeksInViewYear})` : switcherLabels[m]}
                    className={`min-h-[34px] px-2.5 sm:px-3 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                      isActive
                        ? userBarColor === '#F9D00E'
                          ? 'text-[#0F1115] font-bold shadow-sm'
                          : 'text-white font-bold shadow-sm'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {switcherLabels[m]}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                handleShareChart().catch(() => {});
              }}
              className="min-h-[38px] px-3 rounded-xl bg-surface-sub hover:bg-surface-hover border border-line text-xs font-medium text-ink flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Share2 className="w-3.5 h-3.5 text-brand-cyan" />
              <span>{t.progress.shareChart}</span>
            </button>
          </div>
        </div>

        {/* Compact Line 2: Context-Aware Period Navigator(s) + Quick Date Picker + Total Steps */}
        <div className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {rootMode === 'week' ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {/* Month Stepper */}
                <div className="inline-flex items-center gap-0.5 bg-surface-sub border border-line rounded-xl px-1 py-0.5">
                  <button
                    type="button"
                    onClick={() => handleStepMonth(-1)}
                    className="w-7 h-7 rounded-lg hover:bg-surface-hover flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                    aria-label="Tháng trước"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="px-1.5 font-semibold font-mono text-ink tabular-nums whitespace-nowrap">
                    Tháng {viewMonth}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleStepMonth(1)}
                    className="w-7 h-7 rounded-lg hover:bg-surface-hover flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                    aria-label="Tháng sau"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Year Stepper */}
                <div className="inline-flex items-center gap-0.5 bg-surface-sub border border-line rounded-xl px-1 py-0.5">
                  <button
                    type="button"
                    onClick={() => handleStepYear(-1)}
                    className="w-7 h-7 rounded-lg hover:bg-surface-hover flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                    aria-label="Năm trước"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="px-1.5 font-semibold font-mono text-ink tabular-nums whitespace-nowrap">
                    {viewYear}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleStepYear(1)}
                    className="w-7 h-7 rounded-lg hover:bg-surface-hover flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                    aria-label="Năm sau"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {weekSpanLabel && (
                  <span className="text-[11px] font-mono tabular-nums text-ink-muted px-1">
                    ({weekSpanLabel})
                  </span>
                )}
              </div>
            ) : (
              <div className="inline-flex items-center gap-1 bg-surface-sub border border-line rounded-xl px-1 py-0.5">
                <button
                  type="button"
                  onClick={() => {
                    if (rootMode === 'day') handleStepWeek(-1);
                    else if (rootMode === 'month') handleStepMonth(-1);
                    else handleStepYear(-1);
                  }}
                  className="w-7 h-7 rounded-lg hover:bg-surface-hover flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                  aria-label={
                    rootMode === 'day'
                      ? 'Tuần trước'
                      : rootMode === 'month'
                      ? 'Tháng trước'
                      : 'Năm trước'
                  }
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-1.5 sm:px-2 font-semibold font-mono text-ink tabular-nums">
                  {rangeTitle}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (rootMode === 'day') handleStepWeek(1);
                    else if (rootMode === 'month') handleStepMonth(1);
                    else handleStepYear(1);
                  }}
                  className="w-7 h-7 rounded-lg hover:bg-surface-hover flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                  aria-label={
                    rootMode === 'day'
                      ? 'Tuần sau'
                      : rootMode === 'month'
                      ? 'Tháng sau'
                      : 'Năm sau'
                  }
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Interactive Day Stepper + Direct Date Picker + 1-Tap "Hôm nay" Jump */}
            <div
              data-progress-date-picker
              className="inline-flex items-center gap-1 flex-wrap"
            >
              <div className="inline-flex items-center gap-0.5 bg-surface-sub border border-line rounded-xl px-1 py-0.5">
                <button
                  type="button"
                  onClick={() => handleSelectDate(shiftDateKey(selectedDate, -1))}
                  className="w-7 h-7 rounded-lg hover:bg-surface-hover flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                  aria-label="Ngày trước"
                  title="Ngày trước"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <div
                  onClick={() => {
                    const inputEl = dateInputRef.current as
                      | (HTMLInputElement & { showPicker?: () => void })
                      | null;
                    try {
                      inputEl?.showPicker?.();
                    } catch {
                      inputEl?.focus();
                    }
                  }}
                  className="relative inline-flex items-center gap-1.5 px-2 h-7 rounded-lg hover:bg-surface-hover cursor-pointer"
                  title="Chọn ngày bất kỳ để xem thành tích"
                >
                  <Calendar className="w-3.5 h-3.5 text-brand-cyan shrink-0 pointer-events-none" />
                  <span className="font-mono font-semibold tabular-nums text-ink whitespace-nowrap pointer-events-none">
                    {formatDateDDMMYYYY(selectedDate)}
                  </span>
                  <input
                    ref={dateInputRef}
                    type="date"
                    max={todayDateKey}
                    value={selectedDate}
                    onChange={(e) => {
                      if (e.target.value) handleSelectDate(e.target.value);
                    }}
                    aria-label="Chọn ngày xem báo cáo"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                </div>

                <button
                  type="button"
                  disabled={selectedDate >= todayDateKey}
                  onClick={() => handleSelectDate(shiftDateKey(selectedDate, 1))}
                  className="w-7 h-7 rounded-lg hover:bg-surface-hover disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                  aria-label="Ngày sau"
                  title={
                    selectedDate >= todayDateKey
                      ? 'Đang ở ngày hôm nay'
                      : 'Ngày sau'
                  }
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {selectedDate !== todayDateKey && (
                <button
                  type="button"
                  onClick={() => handleSelectDate(todayDateKey)}
                  className="min-h-[32px] px-2.5 rounded-xl bg-gradient-to-r from-[#00ADE3] to-[#E10E75] hover:opacity-95 text-white font-semibold text-[11px] flex items-center gap-1 cursor-pointer shadow-xs whitespace-nowrap transition-opacity"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Hôm nay</span>
                </button>
              )}
            </div>
          </div>

          <div className="font-mono tabular-nums text-ink-gold font-semibold">
            Tổng: {totalStepsInView.toLocaleString('vi-VN')} bước
          </div>
        </div>

        {/* Chart Canvas — Zero Giant Top Gap, Balanced h-[210px] sm:h-[250px] */}
        <div
          className="relative mt-1"
          onMouseLeave={() => {
            if (pinnedTooltipIndex === null) setHoveredIndex(null);
          }}
        >
          {/* Floating Single-Tap / Hover Pop-up Tooltip (Positioned outside scroller so never clipped) */}
          {tooltipBar && (
            <div
              role="tooltip"
              className={`absolute top-1 ${tooltipAlignClass} z-40 w-56 pointer-events-none rounded-xl bg-surface-card/98 backdrop-blur-md border border-line-strong shadow-2xl px-3 py-2 text-left`}
            >
              {(() => {
                const pctOfTarget =
                  tooltipBar.target > 0
                    ? Math.round((tooltipBar.steps / tooltipBar.target) * 100)
                    : 0;
                return (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <UserAvatar user={member} size="xs" />
                        <span className="text-xs font-bold font-mono text-ink-gold truncate">
                          {tooltipBar.fullLabel}
                        </span>
                      </div>
                      <span
                        className={`text-[10px] font-mono font-bold shrink-0 ${
                          tooltipBar.isFrozen
                            ? 'text-brand-cyan'
                            : tooltipBar.passed
                            ? 'text-brand-green'
                            : 'text-ink-muted'
                        }`}
                      >
                        {tooltipBar.isFrozen
                          ? '❄️ Đóng băng'
                          : tooltipBar.passed
                          ? 'PASS'
                          : `${pctOfTarget}%`}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] font-mono tabular-nums text-ink-body">
                      {tooltipBar.steps.toLocaleString('vi-VN')} /{' '}
                      {tooltipBar.target.toLocaleString('vi-VN')} bước
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] font-mono tabular-nums">
                      <span className="text-ink-muted">{pctOfTarget}% mục tiêu</span>
                      <span className="font-bold text-brand-amber">+{tooltipBar.pts} PTS</span>
                    </div>
                  </>
                );
              })()}
            </div>
          )}

          {/* Scrollable Plot Wrapper (smooth auto-scroll to active day in Tháng or month in Năm) */}
          <div
            ref={chartScrollRef}
            className={isHorizontallyScrollable ? 'overflow-x-auto pb-1' : 'overflow-visible'}
          >
            <div
              style={
                rootMode === 'month'
                  ? { minWidth: `${Math.max(680, chartBars.length * 36)}px` }
                  : rootMode === 'year'
                  ? { minWidth: '520px' }
                  : undefined
              }
            >
              {/* Fixed-height Plot Area with Top Headroom OUTSIDE the 0–100% Coordinate Box
                  so the dashed target line and every bar share the EXACT same pixel scale */}
              <div className="pt-9">
                <div
                  className={`relative h-[176px] sm:h-[214px] flex items-end ${
                    rootMode === 'month'
                      ? 'gap-1'
                      : rootMode === 'year'
                      ? 'gap-1.5 sm:gap-2'
                      : 'gap-2 sm:gap-3'
                  } px-1 border-b border-line/70`}
                >
                  {/* Dashed Horizontal Target Line aligned strictly to displayedTarget / chartMaxY */}
                  {chartBars.length > 0 && displayedTarget > 0 && (
                    <div
                      style={{ bottom: `${targetLinePct}%` }}
                      className="absolute inset-x-1 border-t border-dashed border-brand-amber/75 pointer-events-none z-20"
                    >
                      <span className="sticky left-1 sm:left-auto float-right -mt-6 text-[10px] sm:text-[11px] font-mono font-bold tabular-nums text-ink-gold bg-surface-card/95 border border-brand-amber/35 px-1.5 py-0.5 rounded-md shadow-xs whitespace-nowrap">
                        🎯 Mục tiêu: {displayedTarget.toLocaleString('vi-VN')} bước
                      </span>
                    </div>
                  )}

                  {chartBars.map((bar, idx) => {
                    const hasSteps = bar.steps > 0;
                    const exactPct = Number(((bar.steps / chartMaxY) * 100).toFixed(2));
                    const heightPct = hasSteps ? Math.max(3, Math.min(100, exactPct)) : 1.5;
                    const isTooltipOpen = activeTooltipIdx === idx;
                    const topStepsLabel = formatBarTopSteps(bar.steps);

                    const barFillColor = bar.isFrozen
                      ? '#00ADE3'
                      : !hasSteps
                      ? theme === 'light'
                        ? '#CBD5E1'
                        : '#2B3140'
                      : userBarColor;

                    return (
                      <button
                        key={bar.key}
                        ref={bar.isSelected || bar.isCurrent ? currentBarRef : undefined}
                        type="button"
                        data-progress-chart-bar
                        onMouseEnter={() => {
                          if (pinnedTooltipIndex === null) setHoveredIndex(idx);
                        }}
                        onClick={() => {
                          setPinnedTooltipIndex((prev) => (prev === idx ? null : idx));
                          setHoveredIndex(idx);
                          if (
                            (rootMode === 'day' || rootMode === 'month') &&
                            /^\d{4}-\d{2}-\d{2}$/.test(bar.key) &&
                            bar.key <= todayDateKey
                          ) {
                            setSelectedDate(bar.key);
                          }
                        }}
                        aria-label={`${bar.fullLabel}: ${bar.steps.toLocaleString('vi-VN')} bước`}
                        className={`relative flex-1 min-w-0 h-full flex items-end justify-center rounded-t-xl px-0.5 group cursor-pointer focus-visible:outline-none select-none z-10 transition-colors ${
                          isTooltipOpen || bar.isSelected
                            ? 'bg-brand-cyan/12 ring-1 ring-brand-cyan/55'
                            : bar.isCurrent
                            ? 'bg-brand-amber/8'
                            : 'hover:bg-surface-hover/50'
                        }`}
                      >
                        {/* Direct step count label perched right above bar top without altering bar scale */}
                        {topStepsLabel && (
                          <span
                            style={{ bottom: `calc(${heightPct}% + 4px)` }}
                            className={`absolute left-1/2 -translate-x-1/2 pointer-events-none z-30 font-mono tabular-nums leading-none whitespace-nowrap ${
                              rootMode === 'month' || rootMode === 'year'
                                ? 'text-[9px] sm:text-[10px]'
                                : 'text-[10px] sm:text-[11px]'
                            } ${
                              bar.isFrozen
                                ? 'text-brand-cyan font-bold'
                                : isTooltipOpen || bar.isSelected || bar.isCurrent
                                ? 'text-ink-gold font-bold'
                                : hasSteps
                                ? 'text-ink-body font-semibold'
                                : 'text-ink-faint'
                            }`}
                          >
                            {bar.isFrozen && !hasSteps ? '❄️' : topStepsLabel}
                          </span>
                        )}

                        <div
                          style={{
                            height: `${heightPct}%`,
                            backgroundColor: barFillColor,
                            opacity: !hasSteps
                              ? 0.42
                              : bar.isSelected || bar.isCurrent || isTooltipOpen
                              ? 1
                              : bar.passed
                              ? 0.94
                              : 0.72,
                          }}
                          className={`w-full ${
                            rootMode === 'month'
                              ? 'max-w-[22px] rounded-t-md'
                              : rootMode === 'year'
                              ? 'max-w-[32px] rounded-t-md'
                              : 'max-w-[44px] rounded-t-lg'
                          } transition-all duration-200 ${
                            isTooltipOpen || bar.isSelected
                              ? 'ring-2 ring-brand-cyan shadow-[0_0_12px_rgba(0,173,227,0.45)] scale-[1.03]'
                              : bar.isCurrent
                              ? 'ring-1 ring-ink-gold'
                              : 'group-hover:opacity-100'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* X-Axis Labels Row (cleanly aligned right under each bar) */}
              <div
                className={`mt-2 flex items-center ${
                  rootMode === 'month'
                    ? 'gap-1'
                    : rootMode === 'year'
                    ? 'gap-1.5 sm:gap-2'
                    : 'gap-2 sm:gap-3'
                } px-1`}
              >
                {chartBars.map((bar, idx) => {
                  const isTooltipOpen = activeTooltipIdx === idx;
                  return (
                    <div key={`${bar.key}-tick`} className="flex-1 min-w-0 text-center">
                      <span
                        className={`inline-block text-[10px] sm:text-[11px] font-mono tabular-nums pb-0.5 ${
                          isTooltipOpen || bar.isSelected
                            ? 'text-brand-cyan font-bold border-b-2 border-brand-cyan'
                            : bar.isCurrent
                            ? 'text-ink-gold font-bold border-b-2 border-brand-amber'
                            : 'text-ink-muted'
                        }`}
                      >
                        {bar.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Selected Day Summary Card */}
        <div
          data-progress-date-picker
          className="mt-4 p-3.5 sm:p-4 rounded-xl bg-surface-sub border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <UserAvatar user={member} size="sm" showRing />
              <span className="text-xs sm:text-sm font-bold text-ink">
                {selectedDaySummary.dateLabel}
              </span>
              <span className="text-[11px] font-mono tabular-nums text-ink-muted">
                · Tuần {selectedDaySummary.isoWeekLabel}
              </span>
              {selectedDaySummary.isToday && (
                <span className="text-[10px] font-mono font-bold uppercase tracking-wide text-brand-cyan">
                  • Hôm nay
                </span>
              )}
              <span
                className={`text-[11px] font-mono font-bold ${
                  selectedDaySummary.isFrozen
                    ? 'text-brand-cyan'
                    : selectedDaySummary.passed
                    ? 'text-brand-green'
                    : 'text-ink-muted'
                }`}
              >
                {selectedDaySummary.isFrozen
                  ? '❄️ Đóng băng'
                  : selectedDaySummary.passed
                  ? '✅ PASS'
                  : '⏳ Chưa đạt'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums">
              <span className="text-ink-body">
                <strong className="text-ink">
                  {selectedDaySummary.steps.toLocaleString('vi-VN')}
                </strong>{' '}
                / {selectedDaySummary.target.toLocaleString('vi-VN')} bước
              </span>
              <span className="text-ink-muted">·</span>
              <span
                className={
                  selectedDaySummary.passed ? 'text-brand-green font-bold' : 'text-ink-muted'
                }
              >
                {selectedDaySummary.pct}% mục tiêu
              </span>
              <span className="text-ink-muted">·</span>
              <span className="text-brand-amber font-bold">
                {selectedDaySummary.pts >= 0 ? '+' : ''}
                {selectedDaySummary.pts} PTS
              </span>
            </div>
          </div>

          {selectedDaySummary.proofImageUrl && (
            <button
              type="button"
              onClick={() => setEvidenceModalOpen(true)}
              className="min-h-[38px] px-3 rounded-xl bg-surface-card hover:bg-surface-hover border border-line-strong text-xs font-semibold text-ink flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <ImageIcon className="w-3.5 h-3.5 text-brand-cyan" />
              <span>Xem ảnh Evidence</span>
            </button>
          )}
        </div>

        <p className="mt-2.5 text-[11px] text-ink-muted">
          {rootMode === 'month'
            ? 'Vuốt ngang để xem đầy đủ các ngày trong tháng · Chạm vào từng cột hoặc dùng bộ chọn ngày để xem chi tiết.'
            : 'Chạm vào từng cột hoặc dùng bộ chọn 📅 ngày ở trên để xem lại thành tích, mục tiêu lịch sử & ảnh Evidence của bất kỳ ngày nào.'}
        </p>
      </section>

      {/* 12 Wacom Badges Collection */}
      <section className="bg-surface-card border border-line rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-line">
          <div>
            <div className="flex items-center gap-2">
              <Award className="w-5 h-5 text-brand-amber" />
              <h2 className="text-base font-semibold text-ink">{t.progress.badgesTitle}</h2>
            </div>
            <p className="text-xs text-ink-muted mt-1">{t.progress.badgesSubtitle}</p>
          </div>
          <div className="text-sm font-mono tabular-nums text-ink-gold font-semibold">
            {t.progress.unlockedCount}: {member.unlockedBadgeIds.length} / {WACOM_BADGES.length}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {WACOM_BADGES.map((badge) => {
            const unlocked = member.unlockedBadgeIds.includes(badge.id);
            const copy = t.badges[badge.id] || { name: badge.id, desc: '' };

            return (
              <div
                key={badge.id}
                className={`p-4 rounded-xl border transition-colors flex items-start gap-3.5 ${
                  unlocked
                    ? 'bg-surface-sub border-line hover:border-line-strong'
                    : 'bg-surface-sub/55 border-line/70 opacity-65'
                }`}
              >
                <WacomBadgeGlyph badge={badge} unlocked={unlocked} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-ink truncate">{copy.name}</h3>
                    {unlocked ? (
                      <button
                        type="button"
                        onClick={() =>
                          onShare({
                            title: `${member.name} · ${copy.name}`,
                            highlight: `+${badge.ptsReward} PTS · ${t.progress.badgesTitle}`,
                            summary: `${copy.desc} · The Walking Wacom — "${t.slogan}"`,
                            member,
                            theme,
                            fileName: `TheWalkingWacom_Badge_${badge.id}.png`,
                          })
                        }
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-ink-muted hover:text-brand-cyan cursor-pointer shrink-0"
                        title={t.feed.shareZalo}
                        aria-label={t.feed.shareZalo}
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-ink-faint shrink-0" />
                    )}
                  </div>
                  <p className="text-xs text-ink-muted mt-1 leading-relaxed">{copy.desc}</p>
                  <div className="mt-2 flex items-center gap-2 text-xs font-mono tabular-nums">
                    <span
                      className={
                        unlocked ? 'text-brand-green flex items-center gap-1' : 'text-ink-faint'
                      }
                    >
                      {unlocked && <CheckCircle2 className="w-3 h-3" />}
                      {unlocked ? t.progress.unlocked : t.progress.locked}
                    </span>
                    <span aria-hidden="true" className="text-line-strong">
                      ·
                    </span>
                    <span style={{ color: unlocked ? badge.accent : '#6B7280' }}>
                      +{badge.ptsReward} PTS
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Submitted Evidence Photo Lightbox for Selected Date */}
      {evidenceModalOpen && selectedDaySummary.proofImageUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Ảnh Evidence ${selectedDaySummary.dateLabel}`}
          onClick={() => setEvidenceModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-surface-card border border-line-strong rounded-2xl overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-line flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-ink truncate">
                  Ảnh Evidence · {selectedDaySummary.dateLabel}
                </div>
                <div className="text-xs font-mono tabular-nums text-ink-muted">
                  {selectedDaySummary.steps.toLocaleString('vi-VN')} /{' '}
                  {selectedDaySummary.target.toLocaleString('vi-VN')} bước ({selectedDaySummary.pct}
                  %)
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEvidenceModalOpen(false)}
                className="w-9 h-9 rounded-xl bg-surface-sub hover:bg-surface-hover flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer shrink-0"
                aria-label="Đóng ảnh Evidence"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-surface-sub flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={selectedDaySummary.proofImageUrl}
                alt={`Evidence ${selectedDaySummary.dateLabel}`}
                loading="lazy"
                decoding="async"
                className="max-w-full max-h-[68vh] rounded-xl object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

const KpiBox: React.FC<{
  label: string;
  value: string;
  sub: string;
  accentClass: string;
}> = ({ label, value, sub, accentClass }) => (
  <div className="bg-surface-card border border-line rounded-2xl p-4 sm:p-5">
    <div className="text-xs text-ink-muted">{label}</div>
    <div
      className={`mt-1.5 text-2xl sm:text-3xl font-bold font-mono tabular-nums ${accentClass}`}
    >
      {value}
    </div>
    <div className="mt-1 text-xs text-ink-muted font-mono tabular-nums truncate">{sub}</div>
  </div>
);
