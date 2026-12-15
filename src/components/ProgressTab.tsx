import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lock,
  Share2,
} from 'lucide-react';
import { getMemberChartColor } from '../config/gameRules';
import { WACOM_BADGES } from '../data/seedData';
import { Translations } from '../i18n/translations';
import {
  fetchMemberDailyLogsHistory,
  FirestoreDailyLogDoc,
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
  getISOWeeksInMonth,
  getISOWeeksInYear,
  getMemberTotalPts,
  getMemberWeeklyBaseTarget,
  isMemberFrozenOnDate,
  isRookieGracePeriod,
} from '../utils/scoring';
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

type DrillState =
  | { type: 'none' }
  | { type: 'week_days'; year: number; isoWeek: number; returnMode: RootChartMode }
  | {
      type: 'month_detail';
      year: number;
      month: number;
      subMode: 'weeks' | 'days';
      returnMode: RootChartMode;
    }
  | {
      type: 'year_detail';
      year: number;
      subMode: 'months' | 'weeks';
      returnMode: RootChartMode;
    };

interface ChartBarItem {
  key: string;
  label: string;
  fullLabel: string;
  sublabel: string;
  steps: number;
  target: number;
  pts: number;
  isCurrent: boolean;
  isFrozen?: boolean;
  passed: boolean;
  drillAction?: () => void;
}

const ROOT_MODES: RootChartMode[] = ['day', 'week', 'month', 'year'];

export const ProgressTab: React.FC<ProgressTabProps> = ({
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
  const [rootMode, setRootMode] = useState<RootChartMode>('day');
  const [viewWeek, setViewWeek] = useState<number>(isoWeek);
  const [viewYear, setViewYear] = useState<number>(isoYear);
  const [drill, setDrill] = useState<DrillState>({ type: 'none' });

  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [pinnedTooltipIndex, setPinnedTooltipIndex] = useState<number | null>(null);

  const [dailyLogs, setDailyLogs] = useState<FirestoreDailyLogDoc[]>([]);
  const [liveWeeklyHistory, setLiveWeeklyHistory] = useState<WeeklyHistoryEntry[] | null>(null);
  const [liveMonthlyHistory, setLiveMonthlyHistory] = useState<MonthlyHistoryEntry[] | null>(null);

  // Double-tap / double-click detection (300ms window)
  const lastTapRef = useRef<{ key: string; time: number }>({ key: '', time: 0 });
  // Horizontal drag/swipe on the 4-mode segmented control
  const switcherSwipeRef = useRef<{ startX: number | null }>({ startX: null });

  const activeTooltipIdx = pinnedTooltipIndex ?? hoveredIndex;
  const userBarColor = getMemberChartColor(member);

  // Keep viewWeek / viewYear synced when switching members or after midnight rollover
  useEffect(() => {
    setViewWeek(isoWeek);
    setViewYear(isoYear);
    setDrill({ type: 'none' });
    setSelectedIndex(null);
    setPinnedTooltipIndex(null);
    setHoveredIndex(null);
  }, [member.id, isoWeek, isoYear]);

  // Close floating tooltip when tapping/clicking anywhere outside a chart bar
  useEffect(() => {
    if (pinnedTooltipIndex === null) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-progress-chart-bar]')) {
        setPinnedTooltipIndex(null);
        setHoveredIndex(null);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [pinnedTooltipIndex]);

  // On-demand load of member's full historical dailyLogs (up to 400 days)
  useEffect(() => {
    let cancelled = false;
    fetchMemberDailyLogsHistory({
      userId: member.id,
      baseSteps: member.week1Capacity,
      currentIsoWeek: isoWeek,
      currentIsoYear: isoYear,
      frozenDates: member.frozenDates,
      joinedAtDate: member.joinedAtDate,
    })
      .then((res) => {
        if (cancelled) return;
        setDailyLogs(res.logs);
        if (res.weeklyHistory.length > 0) setLiveWeeklyHistory(res.weeklyHistory);
        if (res.monthlyHistory.length > 0) setLiveMonthlyHistory(res.monthlyHistory);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [
    member.id,
    member.week1Capacity,
    member.frozenDates,
    member.joinedAtDate,
    member.todaySteps,
    isoWeek,
    isoYear,
  ]);

  const joinedFormatted = formatJoinedDateDDMMYYYY(member.joinedAtDate);
  const inRookieGrace = isRookieGracePeriod(member.joinedAtDate, todayDateKey);
  const daysSinceJoined = getDaysSinceJoined(member.joinedAtDate, todayDateKey);
  const baseDailyTarget = getMemberWeeklyBaseTarget(member);

  // Map dailyLogs by YYYY-MM-DD, always overlaying today's live submission
  const dailyLogMap = useMemo(() => {
    const map = new Map<
      string,
      { steps: number; target: number; pts: number; passed: boolean; isFrozen: boolean }
    >();

    for (const log of dailyLogs) {
      if (!log.logDate) continue;
      const steps = Number(log.steps) || 0;
      const target = Number(log.targetSteps) || baseDailyTarget;
      const pts = Number(log.ptsEarned) || 0;
      const isFrozen = isMemberFrozenOnDate(member, log.logDate);
      map.set(log.logDate, {
        steps,
        target,
        pts,
        passed: steps >= target && target > 0,
        isFrozen,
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
        target: baseDailyTarget,
        pts: member.todaySteps > 0 ? todayBreakdown.totalTodayPts : existingToday?.pts ?? 0,
        passed: steps >= baseDailyTarget,
        isFrozen: todayFrozen,
      });
    }

    return map;
  }, [dailyLogs, member, weather, teamPassRate, todayDateKey, baseDailyTarget]);

  const effectiveWeeklyHistory = liveWeeklyHistory ?? member.weeklyHistory;
  const effectiveMonthlyHistory = liveMonthlyHistory ?? member.monthlyHistory;

  // Lookup maps for historical weekly/monthly aggregates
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

  // Helper to aggregate exact daily logs for a list of dates
  const aggregateDateKeys = (dateKeys: string[], fallbackSteps = 0, fallbackTarget = 0, fallbackPts = 0) => {
    let steps = 0;
    let target = 0;
    let pts = 0;
    let passDays = 0;
    let frozenDays = 0;
    let loggedCount = 0;

    for (const dk of dateKeys) {
      const log = dailyLogMap.get(dk);
      if (log) {
        loggedCount += 1;
        steps += log.steps;
        target += log.target;
        pts += log.pts;
        if (log.passed) passDays += 1;
        if (log.isFrozen) frozenDays += 1;
      } else {
        target += baseDailyTarget;
        if (isMemberFrozenOnDate(member, dk)) frozenDays += 1;
      }
    }

    if (loggedCount === 0 && fallbackSteps > 0) {
      return {
        steps: fallbackSteps,
        target: fallbackTarget || dateKeys.length * baseDailyTarget,
        pts: fallbackPts,
        passDays: Math.min(dateKeys.length, Math.round((fallbackSteps / Math.max(1, baseDailyTarget)))),
        frozenDays,
      };
    }

    return { steps, target: target || dateKeys.length * baseDailyTarget, pts, passDays, frozenDays };
  };

  // Switch root mode cleanly
  const selectRootMode = (nextMode: RootChartMode) => {
    setRootMode(nextMode);
    setDrill({ type: 'none' });
    setSelectedIndex(null);
    setPinnedTooltipIndex(null);
    setHoveredIndex(null);
  };

  // Navigate ‹ Trước / Sau ›
  const handleStepRange = (delta: -1 | 1) => {
    setSelectedIndex(null);
    setPinnedTooltipIndex(null);
    setHoveredIndex(null);

    if (drill.type === 'week_days') {
      let nextW = drill.isoWeek + delta;
      let nextY = drill.year;
      const maxW = getISOWeeksInYear(nextY);
      if (nextW < 1) {
        nextY -= 1;
        nextW = getISOWeeksInYear(nextY);
      } else if (nextW > maxW) {
        nextY += 1;
        nextW = 1;
      }
      setDrill({ ...drill, year: nextY, isoWeek: nextW });
      return;
    }

    if (drill.type === 'month_detail') {
      let nextM = drill.month + delta;
      let nextY = drill.year;
      if (nextM < 1) {
        nextY -= 1;
        nextM = 12;
      } else if (nextM > 12) {
        nextY += 1;
        nextM = 1;
      }
      setDrill({ ...drill, year: nextY, month: nextM });
      return;
    }

    if (drill.type === 'year_detail') {
      setDrill({ ...drill, year: drill.year + delta });
      return;
    }

    if (rootMode === 'day') {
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
    } else if (rootMode === 'week' || rootMode === 'month') {
      setViewYear((y) => y + delta);
    } else {
      setViewYear((y) => y + delta);
    }
  };

  // Build bars, range title, and breadcrumb for the active state
  const { chartBars, rangeTitle, breadcrumbLabel, isDenseBars } = useMemo(() => {
    const currentMonthNum = Number(todayDateKey.slice(5, 7)) || 1;
    const currentYearNum = Number(todayDateKey.slice(0, 4)) || isoYear;

    // 1. Helper: build 7-day bars (T2 – CN) for a specific ISO week
    const buildWeekDaysBars = (y: number, w: number): ChartBarItem[] => {
      const dates = getDatesOfISOWeek(y, w);
      return dates.map((d) => {
        const log = dailyLogMap.get(d.dateKey);
        const isFrozen = log?.isFrozen || isMemberFrozenOnDate(member, d.dateKey);
        const steps = log?.steps ?? 0;
        const target = log?.target ?? baseDailyTarget;
        const pts = log?.pts ?? 0;
        const passed = steps >= target && target > 0;
        return {
          key: d.dateKey,
          label: d.shortLabel,
          fullLabel: `${d.shortLabel} (${d.dm})`,
          sublabel: isFrozen ? '❄️ Đóng băng' : passed ? 'PASS' : `${d.dm}`,
          steps,
          target,
          pts,
          isCurrent: d.dateKey === todayDateKey,
          isFrozen,
          passed,
        };
      });
    };

    // 2. Helper: build all ISO weeks (W1..W52/53) for a year
    const buildYearWeeksBars = (y: number, returnMode: RootChartMode): ChartBarItem[] => {
      const totalW = getISOWeeksInYear(y);
      return Array.from({ length: totalW }, (_, i) => {
        const w = i + 1;
        const dates = getDatesOfISOWeek(y, w).map((d) => d.dateKey);
        const hist = weeklyHistoryMap.get(`${y}-W${w}`);
        const agg = aggregateDateKeys(
          dates,
          hist?.steps ?? 0,
          hist?.target ?? baseDailyTarget * 7,
          hist?.pts ?? 0
        );
        const isCurrent = y === isoYear && w === isoWeek;
        const steps = isCurrent ? Math.max(agg.steps, member.todaySteps) : agg.steps;
        return {
          key: `${y}-W${w}`,
          label: `W${w}`,
          fullLabel: `Tuần W${w} (${formatISOWeekDateRange(y, w)})`,
          sublabel: `${agg.passDays}/7 PASS`,
          steps,
          target: agg.target,
          pts: agg.pts,
          isCurrent,
          isFrozen: agg.frozenDays >= 7,
          passed: steps >= agg.target && agg.target > 0,
          drillAction: () => {
            setDrill({ type: 'week_days', year: y, isoWeek: w, returnMode });
            setSelectedIndex(null);
            setPinnedTooltipIndex(null);
            setHoveredIndex(null);
          },
        };
      });
    };

    // 3. Helper: build 12 months (T1..T12) for a year
    const buildYearMonthsBars = (y: number, returnMode: RootChartMode): ChartBarItem[] => {
      return Array.from({ length: 12 }, (_, i) => {
        const m = i + 1;
        const days = getDatesOfMonth(y, m).map((d) => d.dateKey);
        const hist = monthlyHistoryMap.get(`${y}-M${m}`);
        const agg = aggregateDateKeys(
          days,
          hist?.steps ?? 0,
          hist?.target ?? baseDailyTarget * days.length,
          hist?.pts ?? 0
        );
        const isCurrent = y === currentYearNum && m === currentMonthNum;
        const steps = isCurrent ? Math.max(agg.steps, member.todaySteps) : agg.steps;
        return {
          key: `${y}-M${m}`,
          label: `T${m}`,
          fullLabel: `Tháng ${m}/${y}`,
          sublabel: `${agg.passDays}/${days.length} PASS`,
          steps,
          target: agg.target,
          pts: agg.pts,
          isCurrent,
          passed: steps >= agg.target && agg.target > 0,
          drillAction: () => {
            setDrill({
              type: 'month_detail',
              year: y,
              month: m,
              subMode: 'days',
              returnMode,
            });
            setSelectedIndex(null);
            setPinnedTooltipIndex(null);
            setHoveredIndex(null);
          },
        };
      });
    };

    // --- DRILL-DOWN VIEWS ---
    if (drill.type === 'week_days') {
      return {
        chartBars: buildWeekDaysBars(drill.year, drill.isoWeek),
        rangeTitle: `Tuần W${drill.isoWeek} (${formatISOWeekDateRange(drill.year, drill.isoWeek)})`,
        breadcrumbLabel:
          drill.returnMode === 'month'
            ? 'Quay lại Tháng'
            : drill.returnMode === 'year'
            ? `Quay lại Năm ${drill.year}`
            : `Quay lại Danh sách Tuần ${drill.year}`,
        isDenseBars: false,
      };
    }

    if (drill.type === 'month_detail') {
      if (drill.subMode === 'weeks') {
        const weeks = getISOWeeksInMonth(drill.year, drill.month);
        const bars: ChartBarItem[] = weeks.map((wk) => {
          const agg = aggregateDateKeys(wk.dates);
          const isCurrent = wk.isoYear === isoYear && wk.isoWeek === isoWeek;
          return {
            key: `${wk.isoYear}-W${wk.isoWeek}`,
            label: wk.label,
            fullLabel: `Tuần ${wk.label} (${formatISOWeekDateRange(wk.isoYear, wk.isoWeek)})`,
            sublabel: `${agg.passDays}/${wk.dates.length} ngày PASS`,
            steps: agg.steps,
            target: agg.target,
            pts: agg.pts,
            isCurrent,
            passed: agg.steps >= agg.target && agg.target > 0,
            drillAction: () => {
              setDrill({
                type: 'week_days',
                year: wk.isoYear,
                isoWeek: wk.isoWeek,
                returnMode: 'month',
              });
              setSelectedIndex(null);
              setPinnedTooltipIndex(null);
              setHoveredIndex(null);
            },
          };
        });
        return {
          chartBars: bars,
          rangeTitle: `Tháng ${drill.month}/${drill.year} · Theo Tuần (${weeks[0]?.label}–${weeks[weeks.length - 1]?.label})`,
          breadcrumbLabel: `Quay lại 12 Tháng (${drill.year})`,
          isDenseBars: false,
        };
      }

      // Month Detail -> Theo Ngày trong tháng (1 - 31)
      const days = getDatesOfMonth(drill.year, drill.month);
      const bars: ChartBarItem[] = days.map((d) => {
        const log = dailyLogMap.get(d.dateKey);
        const isFrozen = log?.isFrozen || isMemberFrozenOnDate(member, d.dateKey);
        const steps = log?.steps ?? 0;
        const target = log?.target ?? baseDailyTarget;
        const pts = log?.pts ?? 0;
        const passed = steps >= target && target > 0;
        return {
          key: d.dateKey,
          label: d.label,
          fullLabel: `Ngày ${d.dm}/${drill.year}`,
          sublabel: isFrozen ? '❄️ Đóng băng' : passed ? 'PASS' : `${d.dm}`,
          steps,
          target,
          pts,
          isCurrent: d.dateKey === todayDateKey,
          isFrozen,
          passed,
        };
      });
      return {
        chartBars: bars,
        rangeTitle: `Tháng ${drill.month}/${drill.year} · Theo Ngày (1–${days.length})`,
        breadcrumbLabel: `Quay lại 12 Tháng (${drill.year})`,
        isDenseBars: true,
      };
    }

    if (drill.type === 'year_detail') {
      if (drill.subMode === 'months') {
        return {
          chartBars: buildYearMonthsBars(drill.year, 'year'),
          rangeTitle: `Năm ${drill.year} · 12 Tháng (T1–T12)`,
          breadcrumbLabel: 'Quay lại Các Năm',
          isDenseBars: false,
        };
      }
      const totalW = getISOWeeksInYear(drill.year);
      return {
        chartBars: buildYearWeeksBars(drill.year, 'year'),
        rangeTitle: `Năm ${drill.year} · ${totalW} Tuần (W1–W${totalW})`,
        breadcrumbLabel: 'Quay lại Các Năm',
        isDenseBars: true,
      };
    }

    // --- ROOT 4 MODES ---
    if (rootMode === 'day') {
      return {
        chartBars: buildWeekDaysBars(viewYear, viewWeek),
        rangeTitle: `Tuần W${viewWeek} (${formatISOWeekDateRange(viewYear, viewWeek)})`,
        breadcrumbLabel: null,
        isDenseBars: false,
      };
    }

    if (rootMode === 'week') {
      const totalW = getISOWeeksInYear(viewYear);
      return {
        chartBars: buildYearWeeksBars(viewYear, 'week'),
        rangeTitle: `Năm ${viewYear} · Tuần W1–W${totalW}`,
        breadcrumbLabel: null,
        isDenseBars: true,
      };
    }

    if (rootMode === 'month') {
      return {
        chartBars: buildYearMonthsBars(viewYear, 'month'),
        rangeTitle: `Năm ${viewYear} · Tháng T1–T12`,
        breadcrumbLabel: null,
        isDenseBars: false,
      };
    }

    // Root mode === 'year'
    const startYear = Math.min(viewYear - 2, isoYear - 1);
    const endYear = Math.max(viewYear + 1, isoYear + 1);
    const yearBars: ChartBarItem[] = [];
    for (let y = startYear; y <= endYear; y++) {
      const totalW = getISOWeeksInYear(y);
      const monthsBars = buildYearMonthsBars(y, 'year');
      const steps = monthsBars.reduce((acc, m) => acc + m.steps, 0);
      const pts =
        y === isoYear
          ? Math.max(
              monthsBars.reduce((acc, m) => acc + m.pts, 0),
              getMemberTotalPts(member, weather, teamPassRate, todayDateKey)
            )
          : monthsBars.reduce((acc, m) => acc + m.pts, 0);
      const target = baseDailyTarget * (y === isoYear && member.joinedAtDate ? Math.max(1, daysSinceJoined) : 365);
      yearBars.push({
        key: `Y-${y}`,
        label: String(y),
        fullLabel: `Năm ${y} (W1–W${totalW})`,
        sublabel: `W1–W${totalW}`,
        steps,
        target,
        pts,
        isCurrent: y === isoYear,
        passed: steps >= target && target > 0,
        drillAction: () => {
          setDrill({ type: 'year_detail', year: y, subMode: 'months', returnMode: 'year' });
          setSelectedIndex(null);
          setPinnedTooltipIndex(null);
          setHoveredIndex(null);
        },
      });
    }

    return {
      chartBars: yearBars,
      rangeTitle: `Tổng hợp Các Năm (${startYear} – ${endYear})`,
      breadcrumbLabel: null,
      isDenseBars: false,
    };
  }, [
    rootMode,
    drill,
    viewWeek,
    viewYear,
    dailyLogMap,
    weeklyHistoryMap,
    monthlyHistoryMap,
    member,
    weather,
    teamPassRate,
    todayDateKey,
    isoWeek,
    isoYear,
    baseDailyTarget,
    daysSinceJoined,
  ]);

  const maxBarVal = Math.max(1, ...chartBars.map((b) => Math.max(b.steps, b.target)));
  const activeBar =
    selectedIndex !== null && chartBars[selectedIndex]
      ? chartBars[selectedIndex]
      : chartBars.find((b) => b.isCurrent) || chartBars[chartBars.length - 1];

  const totalStepsInView = chartBars.reduce((acc, b) => acc + b.steps, 0);
  const nonZeroBars = chartBars.filter((b) => b.steps > 0).length;
  const avgDailySteps = useMemo(() => {
    if (rootMode === 'day' || drill.type === 'week_days') {
      return Math.round(totalStepsInView / Math.max(1, nonZeroBars || 1));
    }
    if (drill.type === 'month_detail' && drill.subMode === 'days') {
      return Math.round(totalStepsInView / Math.max(1, nonZeroBars || 1));
    }
    const activeDays = member.joinedAtDate ? Math.max(1, daysSinceJoined) : Math.max(1, nonZeroBars * 7);
    return Math.round(totalStepsInView / activeDays);
  }, [rootMode, drill, totalStepsInView, nonZeroBars, member.joinedAtDate, daysSinceJoined]);

  const careerPts = getMemberTotalPts(member, weather, teamPassRate, todayDateKey);
  const totalWeeksInViewYear = getISOWeeksInYear(viewYear);

  // Determine whether a bar is drillable
  const canAnyBarDrill = chartBars.some((b) => Boolean(b.drillAction));

  const handleBarInteraction = (bar: ChartBarItem, idx: number) => {
    const now = Date.now();
    const isDoubleTap =
      lastTapRef.current.key === bar.key && now - lastTapRef.current.time <= 300;
    lastTapRef.current = { key: bar.key, time: now };

    if (isDoubleTap && bar.drillAction) {
      lastTapRef.current = { key: '', time: 0 };
      bar.drillAction();
      return;
    }

    // Single tap/click -> show/pin tooltip
    setSelectedIndex(idx);
    setPinnedTooltipIndex((prev) => (prev === idx ? null : idx));
    setHoveredIndex(idx);
  };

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
    week: `Tuần (W1–W${totalWeeksInViewYear})`,
    month: 'Tháng',
    year: 'Năm',
  };

  // Determine sparse X-axis tick visibility when rendering 31 or 53 bars
  const shouldShowTickLabel = (idx: number, total: number, isCurrent: boolean): boolean => {
    if (total <= 12) return true;
    if (isCurrent || idx === 0 || idx === total - 1) return true;
    if (total <= 31) return (idx + 1) % 5 === 0;
    return (idx + 1) % 8 === 0;
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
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

      {/* Apple Health–Style Personal Progress Chart */}
      <section className="bg-surface-card border border-line rounded-2xl p-5 sm:p-6">
        {/* Header Row + Color Picker + Share */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-line">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-base font-semibold text-ink">{t.progress.personalReport}</h2>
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
            <p className="text-xs text-ink-muted mt-1 font-mono tabular-nums">
              {t.progress.isoWeekLabel}: W{isoWeek}/{isoYear}
              {joinedFormatted ? ` · Gia nhập: ${joinedFormatted}` : ''}
            </p>
            {inRookieGrace && (
              <p className="text-xs text-brand-green mt-1 font-medium">
                🌱 Tân binh (Miễn trừ điểm 3 ngày đầu · Ngày {daysSinceJoined}/3)
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* 4-Timeframe Segmented Switcher (Click or Horizontal Swipe/Drag) */}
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
              className="inline-flex items-center p-1 rounded-xl bg-surface-sub border border-line touch-pan-y select-none overflow-x-auto max-w-full"
            >
              {ROOT_MODES.map((m) => {
                const isActive = drill.type === 'none' && rootMode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => selectRootMode(m)}
                    style={isActive ? { backgroundColor: userBarColor } : undefined}
                    className={`min-h-[38px] px-3 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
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
              className="min-h-[42px] px-3.5 rounded-xl bg-surface-sub hover:bg-surface-hover border border-line text-xs font-medium text-ink flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Share2 className="w-3.5 h-3.5 text-brand-cyan" />
              <span>{t.progress.shareChart}</span>
            </button>
          </div>
        </div>

        {/* Range Navigator & Breadcrumb Row */}
        <div className="pt-4 pb-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            {breadcrumbLabel && (
              <button
                type="button"
                onClick={() => {
                  if (drill.type === 'week_days') {
                    setDrill({ type: 'none' });
                    setRootMode(drill.returnMode);
                  } else if (drill.type === 'month_detail') {
                    if (drill.returnMode === 'year') {
                      setDrill({
                        type: 'year_detail',
                        year: drill.year,
                        subMode: 'months',
                        returnMode: 'year',
                      });
                    } else {
                      setDrill({ type: 'none' });
                      setRootMode('month');
                    }
                  } else {
                    setDrill({ type: 'none' });
                    setRootMode('year');
                  }
                  setSelectedIndex(null);
                  setPinnedTooltipIndex(null);
                  setHoveredIndex(null);
                }}
                className="min-h-[34px] px-2.5 rounded-lg bg-surface-sub hover:bg-surface-hover border border-line text-xs font-semibold text-brand-cyan inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{breadcrumbLabel}</span>
              </button>
            )}

            <div className="inline-flex items-center gap-1.5 bg-surface-sub border border-line rounded-xl px-1.5 py-1">
              <button
                type="button"
                onClick={() => handleStepRange(-1)}
                className="w-7 h-7 rounded-lg hover:bg-surface-hover flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                aria-label="Khung thời gian trước"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 text-xs sm:text-sm font-semibold font-mono text-ink tabular-nums">
                {rangeTitle}
              </span>
              <button
                type="button"
                onClick={() => handleStepRange(1)}
                className="w-7 h-7 rounded-lg hover:bg-surface-hover flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                aria-label="Khung thời gian sau"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Sub-mode Toggle inside Month Detail or Year Detail */}
          {drill.type === 'month_detail' && (
            <div className="inline-flex items-center p-1 rounded-xl bg-surface-sub border border-line text-xs">
              <button
                type="button"
                onClick={() => setDrill({ ...drill, subMode: 'weeks' })}
                className={`px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer ${
                  drill.subMode === 'weeks'
                    ? 'bg-brand-cyan text-white dark:text-[#0F1115]'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                Theo Tuần
              </button>
              <button
                type="button"
                onClick={() => setDrill({ ...drill, subMode: 'days' })}
                className={`px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer ${
                  drill.subMode === 'days'
                    ? 'bg-brand-cyan text-white dark:text-[#0F1115]'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                Theo Ngày (1–31)
              </button>
            </div>
          )}

          {drill.type === 'year_detail' && (
            <div className="inline-flex items-center p-1 rounded-xl bg-surface-sub border border-line text-xs">
              <button
                type="button"
                onClick={() => setDrill({ ...drill, subMode: 'months' })}
                className={`px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer ${
                  drill.subMode === 'months'
                    ? 'bg-brand-cyan text-white dark:text-[#0F1115]'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                12 Tháng (T1–T12)
              </button>
              <button
                type="button"
                onClick={() => setDrill({ ...drill, subMode: 'weeks' })}
                className={`px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer ${
                  drill.subMode === 'weeks'
                    ? 'bg-brand-cyan text-white dark:text-[#0F1115]'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {getISOWeeksInYear(drill.year)} Tuần (W1–W{getISOWeeksInYear(drill.year)})
              </button>
            </div>
          )}
        </div>

        {/* Active Bar Readout Strip */}
        {activeBar && (
          <div className="py-2.5 flex flex-wrap items-baseline justify-between gap-2 text-sm border-b border-line/60">
            <div className="flex items-baseline gap-2">
              <span className="font-mono font-bold text-ink-gold text-sm sm:text-base">
                {activeBar.fullLabel}
              </span>
              <span className="text-xs text-ink-muted font-mono tabular-nums">
                {activeBar.sublabel}
              </span>
            </div>
            <div className="flex items-center gap-2.5 font-mono tabular-nums text-xs sm:text-sm">
              <span className="text-ink font-semibold">
                {activeBar.steps.toLocaleString()} {t.weather.stepsUnit}
              </span>
              <span aria-hidden="true" className="text-line-strong">
                /
              </span>
              <span className="text-ink-muted">{activeBar.target.toLocaleString()}</span>
              <span aria-hidden="true" className="text-line-strong">
                ·
              </span>
              <span className="text-brand-amber font-semibold">+{activeBar.pts} PTS</span>
            </div>
          </div>
        )}

        {/* Balanced Apple Health Bar Chart Canvas (Fixed h-60 = 240px) */}
        <div
          className="mt-2 pt-28"
          onMouseLeave={() => {
            if (pinnedTooltipIndex === null) setHoveredIndex(null);
          }}
        >
          {(() => {
            const referenceTarget =
              activeBar?.target || chartBars[0]?.target || baseDailyTarget;
            const targetLinePct = Math.min(
              86,
              Math.max(8, Math.round((referenceTarget / maxBarVal) * 84))
            );
            const formatBarTopSteps = (steps: number, totalBars: number): string => {
              if (steps <= 0) return totalBars <= 7 ? '0' : '';
              if (totalBars <= 7) return steps.toLocaleString('vi-VN');
              if (totalBars <= 12) {
                if (steps >= 100000) return `${Math.round(steps / 1000)}k`;
                if (steps >= 10000) return `${(steps / 1000).toFixed(1).replace(/\.0$/, '')}k`;
                return steps.toLocaleString('vi-VN');
              }
              // Dense 30-day or 53-week view: compact "10.5k" format so labels never overlap
              if (steps >= 1000) {
                const kVal = steps / 1000;
                return kVal >= 100
                  ? `${Math.round(kVal)}k`
                  : `${kVal.toFixed(1).replace(/\.0$/, '')}k`;
              }
              return String(steps);
            };

            return (
              <div>
                {/* Bar Plot Area (Fixed h-60 = 240px) with Target Dashed Line aligned to 84% bar scale */}
                <div
                  className={`h-60 flex items-end ${
                    isDenseBars ? 'gap-[2px] sm:gap-[3px]' : 'gap-2 sm:gap-3'
                  } px-1 relative`}
                >
                  {/* Unified Dashed Horizontal Target Line with exact step count */}
                  {chartBars.length > 0 && referenceTarget > 0 && (
                    <div
                      style={{ bottom: `${targetLinePct}%` }}
                      className="absolute inset-x-1 border-t border-dashed border-brand-amber/65 pointer-events-none z-20"
                    >
                      <span className="absolute right-0 -top-5 text-[10px] sm:text-[11px] font-mono font-bold tabular-nums text-ink-gold bg-surface-card/95 border border-brand-amber/35 px-1.5 py-0.5 rounded-md shadow-xs whitespace-nowrap">
                        🎯 Mục tiêu: {referenceTarget.toLocaleString('vi-VN')} bước
                      </span>
                    </div>
                  )}

                  {chartBars.map((bar, idx) => {
                    const hasSteps = bar.steps > 0;
                    const rawHeightPct = Math.round((bar.steps / maxBarVal) * 84);
                    const heightPct = hasSteps ? Math.max(5, Math.min(86, rawHeightPct)) : 2;
                    const pctOfTarget =
                      bar.target > 0 ? Math.round((bar.steps / bar.target) * 100) : 0;
                    const isSelected = activeBar?.key === bar.key;
                    const isTooltipOpen = activeTooltipIdx === idx;
                    const topStepsLabel = formatBarTopSteps(bar.steps, chartBars.length);

                    const barFillColor = bar.isFrozen
                      ? '#00ADE3'
                      : !hasSteps
                      ? theme === 'light'
                        ? '#CBD5E1'
                        : '#2B3140'
                      : userBarColor;

                    const ratioPos = chartBars.length > 1 ? idx / (chartBars.length - 1) : 0.5;
                    const tooltipAlignClass =
                      ratioPos < 0.22
                        ? 'left-0 translate-x-0'
                        : ratioPos > 0.78
                        ? 'right-0 translate-x-0'
                        : 'left-1/2 -translate-x-1/2';

                    return (
                      <button
                        key={bar.key}
                        type="button"
                        data-progress-chart-bar
                        onMouseEnter={() => {
                          if (pinnedTooltipIndex === null) setHoveredIndex(idx);
                        }}
                        onClick={() => handleBarInteraction(bar, idx)}
                        onDoubleClick={() => {
                          if (bar.drillAction) bar.drillAction();
                        }}
                        className="relative flex-1 min-w-0 h-full flex flex-col items-center justify-end group cursor-pointer focus-visible:outline-none select-none z-10"
                      >
                        {/* Floating Pop-up Tooltip */}
                        {isTooltipOpen && (
                          <div
                            role="tooltip"
                            className={`absolute bottom-[calc(100%+10px)] ${tooltipAlignClass} z-40 w-56 pointer-events-none rounded-xl bg-surface-card border border-line-strong shadow-2xl px-3 py-2.5 text-left`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold font-mono text-ink-gold truncate">
                                {bar.fullLabel}
                              </span>
                              <span
                                className={`text-[10px] font-mono font-bold shrink-0 ${
                                  bar.isFrozen
                                    ? 'text-brand-cyan'
                                    : bar.passed
                                    ? 'text-brand-green'
                                    : 'text-ink-muted'
                                }`}
                              >
                                {bar.isFrozen ? '❄️ Đóng băng' : bar.passed ? 'PASS' : `${pctOfTarget}%`}
                              </span>
                            </div>
                            <div className="mt-1 text-[11px] font-mono tabular-nums text-ink-body">
                              {bar.steps.toLocaleString()} / {bar.target.toLocaleString()} bước
                            </div>
                            <div className="mt-1 flex items-center justify-between text-[11px] font-mono tabular-nums">
                              <span className="text-ink-muted">{pctOfTarget}% mục tiêu</span>
                              <span className="font-bold text-brand-amber">+{bar.pts} PTS</span>
                            </div>
                            {bar.drillAction && (
                              <div className="mt-1.5 pt-1.5 border-t border-line text-[10px] text-brand-cyan font-medium">
                                👆 Nhấn đúp (double-click) để xem chi tiết bên trong
                              </div>
                            )}
                          </div>
                        )}

                        {/* Direct step count label perched right above bar top */}
                        {topStepsLabel && (
                          <span
                            className={`mb-1 font-mono tabular-nums leading-none whitespace-nowrap ${
                              isDenseBars
                                ? 'text-[8px] sm:text-[9px] tracking-tighter'
                                : chartBars.length > 7
                                ? 'text-[9px] sm:text-[10px]'
                                : 'text-[10px] sm:text-[11px]'
                            } ${
                              bar.isFrozen
                                ? 'text-brand-cyan font-bold'
                                : isTooltipOpen || bar.isCurrent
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
                              ? 0.45
                              : bar.isCurrent || isTooltipOpen || isSelected
                              ? 1
                              : bar.passed
                              ? 0.92
                              : 0.65,
                          }}
                          className={`w-full ${
                            isDenseBars ? 'max-w-[14px] rounded-t-[3px]' : 'max-w-[44px] rounded-t-lg'
                          } transition-all duration-200 ${
                            isTooltipOpen
                              ? 'ring-2 ring-ink scale-[1.03]'
                              : bar.isCurrent
                              ? 'ring-1 ring-ink-gold'
                              : 'group-hover:opacity-100'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>

                {/* X-Axis Labels Row (cleanly separated below the plot baseline) */}
                <div
                  className={`mt-2 flex items-center ${
                    isDenseBars ? 'gap-[2px] sm:gap-[3px]' : 'gap-2 sm:gap-3'
                  } px-1`}
                >
                  {chartBars.map((bar, idx) => {
                    const isTooltipOpen = activeTooltipIdx === idx;
                    const showTick = shouldShowTickLabel(idx, chartBars.length, bar.isCurrent);
                    return (
                      <div key={`${bar.key}-tick`} className="flex-1 min-w-0 text-center">
                        <span
                          className={`block text-[10px] sm:text-[11px] font-mono tabular-nums truncate ${
                            !showTick
                              ? 'opacity-0 select-none'
                              : isTooltipOpen
                              ? 'text-brand-cyan font-bold'
                              : bar.isCurrent
                              ? 'text-ink-gold font-bold'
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
            );
          })()}
        </div>

        <p className="mt-2.5 text-[11px] text-ink-muted">
          {canAnyBarDrill
            ? 'Rê chuột hoặc chạm 1 lần để xem Pop-up chi tiết · Nhấn đúp (double-click) vào bất kỳ cột Tuần/Tháng/Năm nào để mở sâu bên trong.'
            : 'Rê chuột hoặc chạm vào từng ngày để xem bước chân thực tế, mục tiêu, trạng thái PASS / ❄️ Đóng băng & điểm PTS.'}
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
    </div>
  );
};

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
