import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  ChevronLeft,
  ChevronRight,
  Flame,
  Heart,
  Lock,
  Share2,
  Snowflake,
  Sparkles,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import {
  fetchTeamDailyLogsForRange,
  FirestoreDailyLogDoc,
} from '../lib/firestoreSync';
import {
  ActivityEvent,
  Language,
  Member,
  ReactionEmojiKey,
  SharePayload,
  SpecialEvent,
  SquadId,
  ThemeMode,
  TierId,
  WeatherData,
} from '../types/wacom';
import {
  getMemberChartColor,
  TEAM_BONUS_THRESHOLD,
} from '../config/gameRules';
import {
  calculateMemberTodayBreakdown,
  formatISOWeekDateRange,
  getDatesOfISOWeek,
  getDatesOfMonth,
  getISOWeeksInYear,
  getMemberTotalPts,
  getTodayTargetSteps,
  isMemberFrozenOnDate,
  isMemberPassedToday,
  TIER_CONFIGS,
  TIER_ORDER,
} from '../utils/scoring';
import { MidnightCountdown } from './MidnightCountdown';
import { SpecialEventArena } from './SpecialEventArena';
import { TeamAvatar } from './TeamAvatar';
import { UserAvatar } from './UserAvatar';
import { ResilientImage } from './WacomLogo';
import { FeedBattleHighlights } from '../features/teamBattle/FeedBattleHighlights';
import {
  formatCompactBattleSteps,
  isFogUnlockedForDate,
  isPureSystemAdmin,
  resolveActiveBattleStage,
  resolveTeamsWithMembers,
} from '../features/teamBattle/rules';
import {
  BottomUpLineupDoc,
  TeamBattleLifecycle,
  TeamBattleStateConfig,
} from '../features/teamBattle/types';

type TeamChartTimeframe = 'day' | 'week' | 'month' | 'year';

export interface FeedTeamBattleProps {
  lifecycle: TeamBattleLifecycle;
  config: TeamBattleStateConfig;
  battleLogs: FirestoreDailyLogDoc[];
  bottomUpLineups?: Record<string, BottomUpLineupDoc>;
  canSeeThroughFog: boolean;
  currentHour: number;
  onOpenBattleTab?: () => void;
}

interface FeedTabProps {
  t: Translations;
  language: Language;
  members: Member[];
  activeMember: Member;
  weather: WeatherData;
  todayDateKey: string;
  isoWeek: number;
  isoYear: number;
  activities: ActivityEvent[];
  specialEvents: SpecialEvent[];
  isoWeekLabel: string;
  theme: ThemeMode;
  onToggleReaction?: (
    activityId: string,
    emojiKey: ReactionEmojiKey,
    alreadyReacted: boolean
  ) => void;
  onShare: (payload: SharePayload) => void;
  teamBattle?: FeedTeamBattleProps;
}

const REACTION_BUTTONS: ReadonlyArray<{ key: ReactionEmojiKey; emoji: string; label: string }> = [
  { key: 'laugh', emoji: '😂', label: 'Haha' },
  { key: 'fire', emoji: '🔥', label: 'Cháy quá' },
  { key: 'clap', emoji: '👏', label: 'Vỗ tay' },
];

export const FeedTab: React.FC<FeedTabProps> = React.memo(({
  t,
  language,
  members: rawMembers,
  activeMember,
  weather,
  todayDateKey,
  isoWeek,
  isoYear,
  activities,
  specialEvents,
  isoWeekLabel,
  theme,
  onToggleReaction,
  onShare,
  teamBattle,
}) => {
  // Always exclude pure system admin (`admin_sys`) from player charts, awards, and leaderboards
  const members = useMemo(
    () => rawMembers.filter((m) => !isPureSystemAdmin(m)),
    [rawMembers]
  );

  // Team Battle Fog of War permissions:
  // - Live Event + dedicated Admin (`canSeeThroughFog`): full X-Ray visibility + Admin badge
  // - Live Event + regular players (including Alex): lock global group bar chart & scope 21:00/22:00/23:59 reports to own team (unless public unlock day)
  // - Event ended or Web 1.00 / Coming Soon: automatically unlocked for everyone
  const isBattleLive = teamBattle?.lifecycle === 'live';
  const isAdminFogBypass = Boolean(teamBattle?.canSeeThroughFog);
  const isGroupChartLockedByFog = Boolean(isBattleLive && !isAdminFogBypass);

  const activeBattleStage = useMemo(
    () => (teamBattle ? resolveActiveBattleStage(teamBattle.config, todayDateKey) : null),
    [teamBattle, todayDateKey]
  );

  const resolvedBattleTeams = useMemo(() => {
    if (!teamBattle || !activeBattleStage) return [];
    return resolveTeamsWithMembers(teamBattle.config, activeBattleStage, members);
  }, [teamBattle, activeBattleStage, members]);

  const viewerBattleTeam = useMemo(() => {
    if (resolvedBattleTeams.length === 0) return null;
    return (
      resolvedBattleTeams.find((t) =>
        t.resolvedMembers.some((m) => m.id === activeMember.id)
      ) ?? null
    );
  }, [resolvedBattleTeams, activeMember.id]);

  const viewerBattleTeamId = viewerBattleTeam?.id ?? null;

  const isLeaderboardFogActive = useMemo(() => {
    if (!isBattleLive || isAdminFogBypass || !teamBattle || !activeBattleStage) return false;
    return !isFogUnlockedForDate(teamBattle.config, activeBattleStage, todayDateKey);
  }, [isBattleLive, isAdminFogBypass, teamBattle, activeBattleStage, todayDateKey]);

  const memberBattleTeamMap = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; color: string; orderIndex: number }
    >();
    resolvedBattleTeams.forEach((team, idx) => {
      team.resolvedMembers.forEach((m) => {
        map.set(m.id, {
          id: team.id,
          name: team.name,
          color: team.color,
          orderIndex: idx,
        });
      });
    });
    return map;
  }, [resolvedBattleTeams]);

  const viewerBattleTeamMemberIds = useMemo(() => {
    if (!viewerBattleTeam) return null;
    return new Set(viewerBattleTeam.resolvedMembers.map((m) => m.id));
  }, [viewerBattleTeam]);

  const viewerBattleTeamMemberNames = useMemo(() => {
    if (!viewerBattleTeam) return null;
    return new Set(viewerBattleTeam.resolvedMembers.map((m) => m.name.trim().toLowerCase()));
  }, [viewerBattleTeam]);

  // Scope internal team snapshot cards (09:00 officialRecap_*_team_* & 23:59 tb_nightly_*) strictly to viewer's own team or pure system Admin
  const visibleActivities = useMemo(() => {
    return activities.filter((act) => {
      const isOfficialTeamRecap =
        act.officialRecapKind === 'team' ||
        (act.id.startsWith('officialRecap_') && act.id.includes('_team_'));
      if (isOfficialTeamRecap) {
        if (isAdminFogBypass) return true;
        if (!viewerBattleTeamId) return false;
        const targetId = act.recapTeamId || act.targetMemberId;
        return targetId === viewerBattleTeamId || act.id.endsWith(`_${viewerBattleTeamId}`);
      }

      if (!act.id.startsWith('tb_nightly_')) return true;
      if (!isBattleLive || isAdminFogBypass) return true;
      if (teamBattle && activeBattleStage) {
        const snapDate = act.snapshotDate || todayDateKey;
        if (isFogUnlockedForDate(teamBattle.config, activeBattleStage, snapDate)) return true;
      }
      if (!viewerBattleTeamId) return false;
      return act.targetMemberId === viewerBattleTeamId || act.id.endsWith(`_${viewerBattleTeamId}`);
    });
  }, [
    activities,
    isBattleLive,
    isAdminFogBypass,
    teamBattle,
    activeBattleStage,
    todayDateKey,
    viewerBattleTeamId,
  ]);

  const [leaderboardFilter, setLeaderboardFilter] = useState<'all' | TierId | SquadId>('all');
  const [hoveredBarId, setHoveredBarId] = useState<string | null>(null);
  const [pinnedBarId, setPinnedBarId] = useState<string | null>(null);
  const [teamTimeframe, setTeamTimeframe] = useState<TeamChartTimeframe>('day');
  const [viewWeek, setViewWeek] = useState<number>(isoWeek);
  const [viewMonth, setViewMonth] = useState<number>(
    Number(todayDateKey.slice(5, 7)) || new Date().getMonth() + 1
  );
  const [viewYear, setViewYear] = useState<number>(isoYear);
  const [rangeLogsCache, setRangeLogsCache] = useState<Record<string, FirestoreDailyLogDoc[]>>({});
  const fetchedRangeKeysRef = useRef<Set<string>>(new Set());
  const [loadingRangeLogs, setLoadingRangeLogs] = useState(false);

  const activeTooltipId = pinnedBarId ?? hoveredBarId;

  // Determine the active date range for Tuần / Tháng / Năm team comparison
  const activeRangeMeta = useMemo(() => {
    if (teamTimeframe === 'week') {
      const days = getDatesOfISOWeek(viewYear, viewWeek);
      const startDate = days[0]?.dateKey || `${viewYear}-01-01`;
      const endDate = days[days.length - 1]?.dateKey || `${viewYear}-12-31`;
      return {
        cacheKey: `week:${viewYear}-W${viewWeek}`,
        startDate,
        endDate,
        title: `Tuần W${viewWeek} (${formatISOWeekDateRange(viewYear, viewWeek)})`,
      };
    }
    if (teamTimeframe === 'month') {
      const days = getDatesOfMonth(viewYear, viewMonth);
      const startDate = days[0]?.dateKey || `${viewYear}-01-01`;
      const endDate = days[days.length - 1]?.dateKey || `${viewYear}-12-31`;
      return {
        cacheKey: `month:${viewYear}-${String(viewMonth).padStart(2, '0')}`,
        startDate,
        endDate,
        title: `Tháng ${viewMonth}/${viewYear}`,
      };
    }
    if (teamTimeframe === 'year') {
      return {
        cacheKey: `year:${viewYear}`,
        startDate: `${viewYear}-01-01`,
        endDate: `${viewYear}-12-31`,
        title: `Năm ${viewYear}`,
      };
    }
    return {
      cacheKey: `day:${todayDateKey}`,
      startDate: todayDateKey,
      endDate: todayDateKey,
      title: `Hôm nay (${todayDateKey})`,
    };
  }, [teamTimeframe, viewWeek, viewMonth, viewYear, todayDateKey]);

  // Lazy-load multi-day team logs when switching to Tuần / Tháng / Năm (skipped while Fog of War locks the chart)
  useEffect(() => {
    if (isGroupChartLockedByFog) return;
    if (teamTimeframe === 'day') return;
    if (fetchedRangeKeysRef.current.has(activeRangeMeta.cacheKey)) return;
    let cancelled = false;
    fetchedRangeKeysRef.current.add(activeRangeMeta.cacheKey);
    setLoadingRangeLogs(true);
    fetchTeamDailyLogsForRange({
      startDate: activeRangeMeta.startDate,
      endDate: activeRangeMeta.endDate,
      todayDateKey,
      stripProofImages: true,
      maxDocs: teamTimeframe === 'year' ? 2000 : 1200,
    })
      .then((logs) => {
        if (cancelled) return;
        setRangeLogsCache((prev) => ({ ...prev, [activeRangeMeta.cacheKey]: logs }));
      })
      .catch(() => {
        fetchedRangeKeysRef.current.delete(activeRangeMeta.cacheKey);
      })
      .finally(() => {
        if (!cancelled) setLoadingRangeLogs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isGroupChartLockedByFog, teamTimeframe, activeRangeMeta, todayDateKey]);

  const handleStepTeamRange = (delta: -1 | 1) => {
    setPinnedBarId(null);
    setHoveredBarId(null);
    if (teamTimeframe === 'week') {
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
    } else if (teamTimeframe === 'month') {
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
    } else if (teamTimeframe === 'year') {
      setViewYear((y) => y + delta);
    }
  };

  // Close pinned chart tooltip when tapping/clicking anywhere outside a bar
  useEffect(() => {
    if (!pinnedBarId) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-team-chart-bar]')) {
        setPinnedBarId(null);
        setHoveredBarId(null);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [pinnedBarId]);

  // Exclude frozen members from Team Bonus (>=80%) denominator!
  const teamStats = useMemo(() => {
    const activeMembersToday = members.filter((m) => !isMemberFrozenOnDate(m, todayDateKey));
    const frozenCount = members.length - activeMembersToday.length;
    const passedCount = activeMembersToday.filter((m) => isMemberPassedToday(m, weather)).length;
    const totalCount = activeMembersToday.length;
    const passRate = totalCount > 0 ? passedCount / totalCount : 0;
    const bonusActive = totalCount > 0 && passRate >= TEAM_BONUS_THRESHOLD;
    const neededFor80 = Math.max(0, Math.ceil(totalCount * TEAM_BONUS_THRESHOLD) - passedCount);
    return { passedCount, totalCount, frozenCount, passRate, bonusActive, neededFor80 };
  }, [members, weather, todayDateKey]);

  const enrichedMembers = useMemo(() => {
    return members.map((m) => {
      const target = getTodayTargetSteps(m, weather);
      const isFrozen = isMemberFrozenOnDate(m, todayDateKey);
      const breakdown = calculateMemberTodayBreakdown(
        m,
        weather,
        teamStats.passRate,
        undefined,
        undefined,
        0,
        todayDateKey
      );
      const totalPts = getMemberTotalPts(m, weather, teamStats.passRate, todayDateKey);
      return {
        member: m,
        target,
        isFrozen,
        breakdown,
        totalPts,
      };
    });
  }, [members, weather, teamStats.passRate, todayDateKey]);

  // Overall career leaderboard rank map (#1, #2, ...) for tooltips & PNG cards
  const { rankByMemberId, top3Leaders } = useMemo(() => {
    const ranked = [...enrichedMembers].sort((a, b) => {
      if (b.totalPts !== a.totalPts) return b.totalPts - a.totalPts;
      return b.member.todaySteps - a.member.todaySteps;
    });
    const map = new Map<string, number>();
    ranked.forEach((item, idx) => map.set(item.member.id, idx + 1));
    return {
      rankByMemberId: map,
      top3Leaders: ranked.slice(0, 3).map((item) => ({
        member: item.member,
        totalPts: item.totalPts,
        percent: item.breakdown.percent,
      })),
    };
  }, [enrichedMembers]);

  // 4 Honor Awards
  const honors = useMemo(() => {
    if (enrichedMembers.length === 0) return null;
    const mvp = [...enrichedMembers].sort((a, b) => b.totalPts - a.totalPts)[0];
    const endurance = [...enrichedMembers].sort(
      (a, b) => b.member.streakDays - a.member.streakDays
    )[0];
    const comeback = [...enrichedMembers].sort(
      (a, b) =>
        Math.max(b.member.bestSingleDayPct, b.breakdown.percent) -
        Math.max(a.member.bestSingleDayPct, a.breakdown.percent)
    )[0];
    const inspiration = [...enrichedMembers].sort(
      (a, b) => b.member.momentsLikesReceived - a.member.momentsLikesReceived
    )[0];
    return { mvp, endurance, comeback, inspiration };
  }, [enrichedMembers]);

  // Filtered Multi-Tier Leaderboard
  const sortedLeaderboard = useMemo(() => {
    const filtered = enrichedMembers.filter((e) => {
      if (leaderboardFilter === 'all') return true;
      if (
        leaderboardFilter === 'cyan' ||
        leaderboardFilter === 'magenta' ||
        leaderboardFilter === 'green'
      ) {
        return e.member.squad === leaderboardFilter;
      }
      return e.member.currentTier === leaderboardFilter;
    });
    return filtered.sort((a, b) => b.totalPts - a.totalPts);
  }, [enrichedMembers, leaderboardFilter]);

  // Fog-of-War Group-by-Team Leaderboard:
  // Viewer's own team first (sorted by pts desc with full stats), then remaining teams in order
  // (Team 1 -> Team 2 -> Team 3 -> Team 4) sorted alphabetically so opponent performance order never leaks.
  const leaderboardTeamGroups = useMemo(() => {
    if (!isLeaderboardFogActive) return [];

    const buckets = new Map<
      string,
      {
        teamId: string;
        teamName: string;
        teamColor: string;
        orderIndex: number;
        isOwnTeam: boolean;
        items: typeof sortedLeaderboard;
      }
    >();

    resolvedBattleTeams.forEach((team, idx) => {
      buckets.set(team.id, {
        teamId: team.id,
        teamName: team.name,
        teamColor: team.color,
        orderIndex: idx,
        isOwnTeam: team.id === viewerBattleTeamId,
        items: [],
      });
    });

    for (const entry of sortedLeaderboard) {
      const assigned = memberBattleTeamMap.get(entry.member.id);
      if (assigned && buckets.has(assigned.id)) {
        buckets.get(assigned.id)!.items.push(entry);
      } else {
        const key = '__unassigned__';
        if (!buckets.has(key)) {
          buckets.set(key, {
            teamId: key,
            teamName: 'Chưa xếp đội',
            teamColor: '#6B7280',
            orderIndex: 99,
            isOwnTeam: false,
            items: [],
          });
        }
        buckets.get(key)!.items.push(entry);
      }
    }

    const groups = Array.from(buckets.values()).filter((g) => g.items.length > 0);
    groups.sort((a, b) => {
      if (a.isOwnTeam !== b.isOwnTeam) return a.isOwnTeam ? -1 : 1;
      return a.orderIndex - b.orderIndex;
    });

    for (const g of groups) {
      if (g.isOwnTeam) {
        g.items.sort(
          (a, b) => b.totalPts - a.totalPts || a.member.name.localeCompare(b.member.name, 'vi')
        );
      } else {
        // Alphabetical order for opponent teams so ranking never leaks under Fog of War
        g.items.sort((a, b) => a.member.name.localeCompare(b.member.name, 'vi'));
      }
    }

    return groups;
  }, [
    isLeaderboardFogActive,
    resolvedBattleTeams,
    sortedLeaderboard,
    viewerBattleTeamId,
    memberBattleTeamMap,
  ]);

  const memberMap = useMemo(() => {
    const map = new Map<string, Member>();
    members.forEach((m) => map.set(m.id, m));
    return map;
  }, [members]);

  // Compute multi-timeframe team comparison dataset (Ngày / Tuần / Tháng / Năm)
  // Short-circuits to empty array while Fog of War locks the group chart during Live Event
  const teamChartItems = useMemo(() => {
    if (isGroupChartLockedByFog) return [];
    if (teamTimeframe === 'day') {
      return [...enrichedMembers]
        .sort((a, b) => {
          if (b.breakdown.percent !== a.breakdown.percent) {
            return b.breakdown.percent - a.breakdown.percent;
          }
          if (b.member.todaySteps !== a.member.todaySteps) {
            return b.member.todaySteps - a.member.todaySteps;
          }
          return a.member.name.localeCompare(b.member.name);
        })
        .map((e, idx) => ({
          member: e.member,
          target: e.target,
          isFrozen: e.isFrozen,
          passed: e.breakdown.passed,
          percent: e.breakdown.percent,
          steps: e.member.todaySteps,
          pts: e.breakdown.totalTodayPts,
          careerPts: e.totalPts,
          passDays: e.breakdown.passed ? 1 : 0,
          rank: rankByMemberId.get(e.member.id) ?? idx + 1,
          barValue: e.breakdown.percent,
          barTopLabel: e.isFrozen ? '❄️' : `${e.breakdown.percent}%`,
        }));
    }

    const logs = rangeLogsCache[activeRangeMeta.cacheKey] || [];
    const includesToday =
      todayDateKey >= activeRangeMeta.startDate && todayDateKey <= activeRangeMeta.endDate;

    const perUser = new Map<
      string,
      Map<string, { steps: number; pts: number; passed: boolean }>
    >();

    for (const log of logs) {
      if (!log.userId || !log.logDate) continue;
      let uMap = perUser.get(log.userId);
      if (!uMap) {
        uMap = new Map();
        perUser.set(log.userId, uMap);
      }
      uMap.set(log.logDate, {
        steps: Number(log.steps) || 0,
        pts: Number(log.ptsEarned) || 0,
        passed: (Number(log.pctAchieved) || 0) >= 100,
      });
    }

    const rows = enrichedMembers.map((e) => {
      const uMap = perUser.get(e.member.id) || new Map();
      if (includesToday && e.member.todaySteps > 0) {
        const existingToday = uMap.get(todayDateKey);
        uMap.set(todayDateKey, {
          steps: Math.max(e.member.todaySteps, existingToday?.steps ?? 0),
          pts: Math.max(e.breakdown.totalTodayPts, existingToday?.pts ?? 0),
          passed: e.breakdown.passed || Boolean(existingToday?.passed),
        });
      }

      let steps = 0;
      let pts = 0;
      let passDays = 0;
      for (const rec of uMap.values()) {
        steps += rec.steps;
        pts += rec.pts;
        if (rec.passed) passDays += 1;
      }

      // If yearly view of current year and member has careerPts higher than fetched subset, ensure PTS reflects cumulative reality
      if (teamTimeframe === 'year' && viewYear === isoYear) {
        pts = Math.max(pts, e.totalPts);
      }

      const compactLabel =
        steps >= 1_000_000
          ? `${(steps / 1_000_000).toFixed(1)}M`
          : steps >= 1000
          ? `${(steps / 1000).toFixed(steps >= 100_000 ? 0 : 1)}k`
          : String(steps);

      return {
        member: e.member,
        target: e.target,
        isFrozen: false,
        passed: passDays > 0,
        percent: e.breakdown.percent,
        steps,
        pts,
        careerPts: e.totalPts,
        passDays,
        rank: 1,
        barValue: steps,
        barTopLabel: compactLabel,
      };
    });

    rows.sort((a, b) => {
      if (b.steps !== a.steps) return b.steps - a.steps;
      if (b.pts !== a.pts) return b.pts - a.pts;
      return a.member.name.localeCompare(b.member.name);
    });
    rows.forEach((r, idx) => {
      r.rank = idx + 1;
    });
    return rows;
  }, [
    isGroupChartLockedByFog,
    teamTimeframe,
    enrichedMembers,
    rankByMemberId,
    rangeLogsCache,
    activeRangeMeta,
    todayDateKey,
    viewYear,
    isoYear,
  ]);

  const { effectiveMaxVal, totalTeamStepsInRange } = useMemo(() => {
    const maxVal =
      teamTimeframe === 'day'
        ? Math.max(120, ...teamChartItems.map((e) => e.barValue))
        : Math.max(1, ...teamChartItems.map((e) => e.barValue));
    return {
      effectiveMaxVal: Math.round(maxVal * 1.15),
      totalTeamStepsInRange: teamChartItems.reduce((sum, item) => sum + item.steps, 0),
    };
  }, [teamTimeframe, teamChartItems]);

  const formatRelativeTime = (iso: string) => {
    const mins = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    if (mins < 60) return `${mins}m`;
    const hrs = Math.round(mins / 60);
    return `${hrs}h`;
  };

  const handleShareTeamChart = async () => {
    const sharerItem = teamChartItems.find((i) => i.member.id === activeMember.id);
    const sharerRank = sharerItem?.rank ?? rankByMemberId.get(activeMember.id);
    const isDay = teamTimeframe === 'day';

    const { buildTeamOverviewCanvas } = await import('../utils/shareOneTap');
    const canvas = await buildTeamOverviewCanvas({
      members: teamChartItems.map((item) => ({
        member: item.member,
        percent: item.percent,
        passed: item.passed,
        isFrozen: item.isFrozen,
        value: item.barValue,
        valueLabel: item.barTopLabel,
      })),
      sharer: activeMember,
      sharerRank,
      totalMembers: members.length,
      top3: isDay
        ? top3Leaders
        : teamChartItems.slice(0, 3).map((item) => ({
            member: item.member,
            totalPts: item.pts,
            percent: item.passDays,
          })),
      passedCount: teamStats.passedCount,
      totalCount: teamStats.totalCount,
      frozenCount: teamStats.frozenCount,
      passRate: teamStats.passRate,
      isoWeekLabel,
      dateKey: todayDateKey,
      temperature: weather.temperature,
      timeframeTitle: activeRangeMeta.title,
      metricMode: isDay ? 'pct' : 'steps',
      summaryBadgeText: isDay
        ? undefined
        : `${totalTeamStepsInRange.toLocaleString()} bước toàn đội`,
      theme,
    });
    onShare({
      title: `${t.feed.teamOverview} · ${activeRangeMeta.title}`,
      highlight: isDay
        ? `${teamStats.passedCount}/${teamStats.totalCount} PASS (${Math.round(
            teamStats.passRate * 100
          )}%)${teamStats.bonusActive ? ' · +3 PTS Team Bonus!' : ''}`
        : `${activeRangeMeta.title}: ${totalTeamStepsInRange.toLocaleString()} bước toàn đội`,
      summary: `The Walking Wacom — "${t.slogan}" · TP. Bắc Ninh (${weather.temperature.toFixed(1)}°C)`,
      canvas,
      member: activeMember,
      theme,
      fileName: `TheWalkingWacom_Team_${teamTimeframe}_${todayDateKey}.png`,
    });
  };

  return (
    <div className="space-y-6">
      {/* Team Battle Feed Highlights: Coming Soon PR Awards / Live Top 2 Daily MVP + 23:59 Internal Chart + 06:00 AM Finale */}
      {teamBattle && (
        <FeedBattleHighlights
          lifecycle={teamBattle.lifecycle}
          config={teamBattle.config}
          members={members}
          activeMember={activeMember}
          battleLogs={teamBattle.battleLogs}
          bottomUpLineups={teamBattle.bottomUpLineups}
          activities={activities}
          todayDateKey={todayDateKey}
          currentHour={teamBattle.currentHour}
          canSeeThroughFog={teamBattle.canSeeThroughFog}
          theme={theme}
          onShare={onShare}
          onOpenBattleTab={teamBattle.onOpenBattleTab}
        />
      )}

      {/* Part 5: Special Event Arena (Automatically rendered on top whenever an Event is Active) */}
      <SpecialEventArena
        events={specialEvents}
        members={members}
        weather={weather}
        todayDateKey={todayDateKey}
        teamPassRate={teamStats.passRate}
        theme={theme}
        onShare={onShare}
      />

      {/* Part 3: Multi-Timeframe Team Comparison Bar Chart (Locked by Fog of War for regular users during Live Event) */}
      {isGroupChartLockedByFog ? (
        <section className="relative overflow-hidden bg-surface-card border border-brand-amber/40 rounded-2xl p-5 sm:p-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 -right-12 w-48 h-48 rounded-full bg-brand-amber/10 blur-3xl"
          />
          <div className="relative flex flex-col sm:flex-row sm:items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-brand-amber/15 border border-brand-amber/35 flex items-center justify-center text-brand-amber shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1 space-y-2.5">
              <h2 className="text-base sm:text-lg font-bold text-ink">
                🔒 Biểu đồ tổng quan toàn hội đang tạm khóa trong Event
              </h2>
              <p className="text-xs sm:text-sm text-ink-body leading-relaxed">
                Để đảm bảo luật Sương mù chiến thuật (Fog of War) công bằng cho giải đấu Team
                Battle, bảng so sánh trực tiếp toàn bộ thành viên tạm thời ẩn với người chơi. Các
                đội sẽ chỉ nhìn thấy dữ liệu đối thủ vào các ngày mở khóa công khai (chu kỳ 3
                ngày/lần).
              </p>
              <div className="pt-1 flex flex-wrap items-center gap-3">
                {teamBattle?.onOpenBattleTab && (
                  <button
                    type="button"
                    onClick={teamBattle.onOpenBattleTab}
                    className="min-h-[42px] px-4 rounded-xl bg-brand-amber hover:brightness-105 text-[#14161A] font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer shrink-0"
                  >
                    <span>⚔️ Xem đấu trường Team Battle</span>
                  </button>
                )}
                <span className="text-[11px] font-mono text-ink-muted">
                  Tự động mở lại ngay khi Event kết thúc!
                </span>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className="bg-surface-card border border-line rounded-2xl p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-line">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-semibold text-ink">{t.feed.teamOverview}</h2>
                {isBattleLive && isAdminFogBypass && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-brand-amber/15 border border-brand-amber/40 text-[11px] font-semibold text-brand-amber whitespace-nowrap">
                    🛡️ Chế độ Admin (Xuyên Sương mù)
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-muted mt-0.5 font-mono tabular-nums">
                {teamTimeframe === 'day' ? (
                  <>
                    {t.feed.resetMidnightNote} · {t.weather.resetIn}{' '}
                    <MidnightCountdown timezone={weather.timezone} />
                  </>
                ) : (
                  <>
                    So sánh toàn đội · {activeRangeMeta.title}
                    {loadingRangeLogs ? ' · Đang tải...' : ''}
                  </>
                )}
              </p>
            </div>
          <div className="flex items-center gap-2 flex-wrap">
            {/* 4-Timeframe Switcher */}
            <div className="inline-flex items-center p-1 rounded-xl bg-surface-sub border border-line">
              {(
                [
                  ['day', 'Ngày'],
                  ['week', 'Tuần'],
                  ['month', 'Tháng'],
                  ['year', 'Năm'],
                ] as [TeamChartTimeframe, string][]
              ).map(([tf, label]) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => {
                    setTeamTimeframe(tf);
                    setPinnedBarId(null);
                    setHoveredBarId(null);
                  }}
                  className={`min-h-[36px] px-2.5 sm:px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    teamTimeframe === tf
                      ? 'bg-brand-cyan text-white dark:text-[#0F1115] font-semibold'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                handleShareTeamChart().catch(() => {});
              }}
              className="min-h-[40px] px-3.5 rounded-xl bg-surface-sub hover:bg-surface-hover border border-line text-xs font-medium text-ink flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Share2 className="w-3.5 h-3.5 text-brand-cyan" />
              <span>{t.feed.shareZalo} / Teams</span>
            </button>
          </div>
        </div>

        {/* Period Navigator (for Tuần / Tháng / Năm) or Daily 80% Team Bonus Strip */}
        {teamTimeframe === 'day' ? (
          <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-medium">
              <Users
                className={`w-4 h-4 ${
                  teamStats.bonusActive ? 'text-brand-green' : 'text-brand-cyan'
                }`}
              />
              <span className={teamStats.bonusActive ? 'text-brand-green' : 'text-ink'}>
                {teamStats.bonusActive
                  ? t.feed.teamBonusUnlocked
                  : `${t.feed.teamBonusNeeded} (+${teamStats.neededFor80})`}
              </span>
            </div>
            <div className="font-mono tabular-nums text-ink-gold font-semibold flex items-center gap-2">
              <span>
                {teamStats.passedCount} / {teamStats.totalCount} PASS (
                {Math.round(teamStats.passRate * 100)}%)
              </span>
              {teamStats.frozenCount > 0 && (
                <span className="text-brand-cyan">· ❄️ {teamStats.frozenCount} đóng băng</span>
              )}
            </div>
          </div>
        ) : (
          <div className="py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="inline-flex items-center gap-1.5 bg-surface-sub border border-line rounded-xl px-1.5 py-1">
              <button
                type="button"
                onClick={() => handleStepTeamRange(-1)}
                className="w-7 h-7 rounded-lg hover:bg-surface-hover flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                aria-label="Kỳ trước"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 font-mono font-semibold text-ink tabular-nums">
                {activeRangeMeta.title}
              </span>
              <button
                type="button"
                onClick={() => handleStepTeamRange(1)}
                className="w-7 h-7 rounded-lg hover:bg-surface-hover flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                aria-label="Kỳ sau"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="font-mono tabular-nums text-ink-gold font-semibold">
              Tổng toàn đội: {totalTeamStepsInRange.toLocaleString()} bước
            </div>
          </div>
        )}

        {/* Interactive Hover & Touch Team Bar Chart with Member Wacom Chart Colors */}
        <div
          className="overflow-x-auto pb-2"
          onMouseLeave={() => {
            if (!pinnedBarId) setHoveredBarId(null);
          }}
        >
          <div className="min-w-[560px] pt-28">
            <div className="relative h-56 flex items-end gap-2">
              {teamTimeframe === 'day' && (
                <div
                  style={{ bottom: `${(100 / effectiveMaxVal) * 100}%` }}
                  className="absolute inset-x-0 border-t border-dashed border-brand-amber/60 pointer-events-none flex justify-end z-10"
                >
                  <span className="text-[10px] font-mono tabular-nums text-brand-amber -mt-4 bg-surface-card px-1">
                    100% PASS
                  </span>
                </div>
              )}

              {teamChartItems.map((item, barIdx) => {
                const { member, target, isFrozen } = item;
                const rawBarH = (item.barValue / Math.max(1, effectiveMaxVal)) * 100;
                const barH = item.barValue > 0 ? Math.max(4, Math.min(88, rawBarH)) : 2.5;
                const isMe = member.id === activeMember.id;
                const isTooltipOpen = activeTooltipId === member.id;
                const personalColor = getMemberChartColor(member);

                const barColor =
                  isFrozen && teamTimeframe === 'day'
                    ? '#00ADE3'
                    : item.barValue > 0
                    ? personalColor
                    : theme === 'light'
                    ? '#E2DDD2'
                    : '#262A34';

                const tooltipAlignClass =
                  barIdx <= 1
                    ? 'left-0 translate-x-0'
                    : barIdx >= teamChartItems.length - 2
                    ? 'right-0 translate-x-0'
                    : 'left-1/2 -translate-x-1/2';

                return (
                  <div
                    key={member.id}
                    data-team-chart-bar
                    role="button"
                    tabIndex={0}
                    onMouseEnter={() => {
                      if (!pinnedBarId) setHoveredBarId(member.id);
                    }}
                    onClick={() => {
                      setPinnedBarId((prev) => (prev === member.id ? null : member.id));
                      setHoveredBarId(member.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setPinnedBarId((prev) => (prev === member.id ? null : member.id));
                      }
                    }}
                    aria-label={`${member.name}: ${item.steps.toLocaleString()} bước`}
                    className={`relative flex-1 h-full flex flex-col items-center justify-end min-w-[40px] rounded-t-xl px-1 transition-colors cursor-pointer select-none focus-visible:outline-none ${
                      isTooltipOpen
                        ? 'bg-brand-cyan/10 ring-1 ring-brand-cyan/50'
                        : isMe
                        ? 'bg-brand-amber/10 ring-1 ring-brand-amber/40'
                        : 'hover:bg-surface-hover/60'
                    }`}
                  >
                    {/* Floating Pop-up Tooltip */}
                    {isTooltipOpen && (
                      <div
                        role="tooltip"
                        className={`absolute bottom-[calc(100%+8px)] ${tooltipAlignClass} z-30 w-56 pointer-events-none rounded-xl bg-surface-card border border-line-strong shadow-xl px-3 py-2.5 text-left`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <UserAvatar user={member} size="sm" showRing />
                            <span className="text-xs font-bold text-ink truncate">
                              {member.name}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono font-bold text-brand-amber shrink-0">
                            Hạng #{item.rank}
                          </span>
                        </div>
                        {teamTimeframe === 'day' ? (
                          <>
                            <div className="mt-1 text-[11px] font-mono tabular-nums text-ink-body">
                              {item.steps.toLocaleString()} / {target.toLocaleString()} bước
                            </div>
                            <div className="mt-1 flex items-center justify-between text-[11px] font-mono tabular-nums">
                              <span
                                className={
                                  isFrozen
                                    ? 'text-brand-cyan font-semibold'
                                    : item.passed
                                    ? 'text-brand-green font-semibold'
                                    : 'text-ink-muted'
                                }
                              >
                                {isFrozen ? '❄️ Đóng băng' : `${item.percent}% mục tiêu`}
                              </span>
                              <span className="font-bold text-brand-cyan">
                                {item.pts >= 0 ? '+' : ''}
                                {item.pts} PTS
                              </span>
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="mt-1 text-[11px] font-mono tabular-nums text-ink-body">
                              Tổng bước: <strong>{item.steps.toLocaleString()}</strong>
                            </div>
                            <div className="mt-1 flex items-center justify-between text-[11px] font-mono tabular-nums">
                              <span className="text-brand-green font-semibold">
                                {item.passDays} ngày PASS
                              </span>
                              <span className="font-bold text-brand-amber">
                                {item.pts.toLocaleString()} PTS
                              </span>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    <span
                      className={`text-[10px] font-mono tabular-nums mb-1 leading-none ${
                        isFrozen && teamTimeframe === 'day'
                          ? 'text-brand-cyan font-bold'
                          : isMe || isTooltipOpen
                          ? 'text-brand-amber font-bold'
                          : 'text-ink-muted'
                      }`}
                    >
                      {item.barTopLabel}
                    </span>
                    <div
                      style={{
                        height: `${barH}%`,
                        backgroundColor: barColor,
                        opacity:
                          isFrozen && teamTimeframe === 'day'
                            ? 0.55
                            : teamTimeframe === 'day' && !item.passed && item.barValue > 0
                            ? 0.72
                            : 0.95,
                      }}
                      className={`w-full max-w-[30px] rounded-t-md transition-all duration-300 ${
                        isTooltipOpen
                          ? 'ring-2 ring-brand-cyan opacity-100 scale-[1.03]'
                          : isMe
                          ? 'ring-2 ring-ink-gold shadow-[0_0_12px_rgba(249,208,14,0.3)]'
                          : ''
                      }`}
                    />
                  </div>
                );
              })}
            </div>

            <div className="mt-2 flex items-start gap-2">
              {teamChartItems.map(({ member }) => {
                const isMe = member.id === activeMember.id;
                const isSelected = activeTooltipId === member.id;
                return (
                  <div
                    key={`${member.id}-label`}
                    className="flex-1 min-w-[40px] flex flex-col items-center gap-1"
                  >
                    <UserAvatar
                      user={member}
                      size="xs"
                      showRing={isMe || isSelected}
                    />
                    <span
                      className={`text-[11px] truncate max-w-[46px] text-center pb-0.5 ${
                        isSelected
                          ? 'text-brand-cyan font-bold border-b-2 border-brand-cyan'
                          : isMe
                          ? 'text-brand-amber font-bold border-b-2 border-brand-amber'
                          : 'text-ink-muted'
                      }`}
                      title={member.name}
                    >
                      {member.name.split(' ')[0]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <p className="mt-1.5 text-[11px] text-ink-muted">
          Mỗi cột hiển thị đúng màu Wacom riêng của thành viên · Chạm hoặc rê chuột để xem số bước, số ngày PASS, PTS &amp; thứ hạng.
        </p>
      </section>
      )}

      {/* 4 Honor Awards Board */}
      {honors && (
        <section className="bg-surface-card border border-line rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between pb-4 border-b border-line">
            <h2 className="text-base font-semibold text-ink">{t.feed.honorsTitle}</h2>
            <span className="text-xs font-mono tabular-nums text-ink-muted">{isoWeekLabel}</span>
          </div>

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <HonorCard
              icon={<Trophy className="w-4 h-4 text-brand-amber" />}
              title={t.feed.honors.mvp.title}
              subtitle={t.feed.honors.mvp.subtitle}
              member={honors.mvp.member}
              metric={`${honors.mvp.totalPts} PTS`}
              accentClass="text-brand-amber"
              onShare={() =>
                onShare({
                  title: `${t.feed.honors.mvp.title} · ${honors.mvp.member.name}`,
                  highlight: `${honors.mvp.totalPts} PTS`,
                  summary: `The Walking Wacom ${isoWeekLabel} — "${t.slogan}"`,
                  member: honors.mvp.member,
                  theme,
                  fileName: `TheWalkingWacom_MVP_${honors.mvp.member.name.replace(/\s+/g, '_')}.png`,
                })
              }
            />
            <HonorCard
              icon={<Flame className="w-4 h-4 text-brand-cyan" />}
              title={t.feed.honors.endurance.title}
              subtitle={t.feed.honors.endurance.subtitle}
              member={honors.endurance.member}
              metric={`${honors.endurance.member.streakDays} ${t.progress.daysUnit}`}
              accentClass="text-brand-cyan"
              onShare={() =>
                onShare({
                  title: `${t.feed.honors.endurance.title} · ${honors.endurance.member.name}`,
                  highlight: `${honors.endurance.member.streakDays} ${t.progress.daysUnit} PASS Streak`,
                  summary: `The Walking Wacom ${isoWeekLabel} — "${t.slogan}"`,
                  member: honors.endurance.member,
                  theme,
                  fileName: `TheWalkingWacom_Streak_${honors.endurance.member.name.replace(/\s+/g, '_')}.png`,
                })
              }
            />
            <HonorCard
              icon={<TrendingUp className="w-4 h-4 text-brand-green" />}
              title={t.feed.honors.comeback.title}
              subtitle={t.feed.honors.comeback.subtitle}
              member={honors.comeback.member}
              metric={`${Math.max(
                honors.comeback.member.bestSingleDayPct,
                honors.comeback.breakdown.percent
              )}%`}
              accentClass="text-brand-green"
              onShare={() =>
                onShare({
                  title: `${t.feed.honors.comeback.title} · ${honors.comeback.member.name}`,
                  highlight: `${Math.max(
                    honors.comeback.member.bestSingleDayPct,
                    honors.comeback.breakdown.percent
                  )}% Peak Target`,
                  summary: `The Walking Wacom ${isoWeekLabel} — "${t.slogan}"`,
                  member: honors.comeback.member,
                  theme,
                  fileName: `TheWalkingWacom_Comeback_${honors.comeback.member.name.replace(/\s+/g, '_')}.png`,
                })
              }
            />
            <HonorCard
              icon={<Heart className="w-4 h-4 text-brand-magenta" />}
              title={t.feed.honors.inspiration.title}
              subtitle={t.feed.honors.inspiration.subtitle}
              member={honors.inspiration.member}
              metric={`${honors.inspiration.member.momentsLikesReceived} ♥`}
              accentClass="text-brand-magenta"
              onShare={() =>
                onShare({
                  title: `${t.feed.honors.inspiration.title} · ${honors.inspiration.member.name}`,
                  highlight: `${honors.inspiration.member.momentsLikesReceived} ${t.moments.likesLabel}`,
                  summary: `The Walking Wacom ${isoWeekLabel} — "${t.slogan}"`,
                  member: honors.inspiration.member,
                  theme,
                  fileName: `TheWalkingWacom_Inspiration_${honors.inspiration.member.name.replace(/\s+/g, '_')}.png`,
                })
              }
            />
          </div>
        </section>
      )}

      {/* Desktop 2-column split: Multi-Tier Leaderboard + Live Activity Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Multi-Tier Leaderboard */}
        <section className="lg:col-span-7 bg-surface-card border border-line rounded-2xl p-5 sm:p-6">
          <div className="flex flex-col gap-3 pb-4 border-b border-line">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-ink">{t.feed.leaderboardTitle}</h2>
                {isLeaderboardFogActive && (
                  <p className="mt-0.5 text-[11px] font-mono text-brand-amber">
                    🔒 Sương mù chiến thuật · Gom nhóm theo đội (chỉ hiển thị thành tích đội bạn)
                  </p>
                )}
              </div>
              <span className="text-xs font-mono tabular-nums text-ink-muted shrink-0">
                {sortedLeaderboard.length} members
              </span>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <FilterBtn
                active={leaderboardFilter === 'all'}
                onClick={() => setLeaderboardFilter('all')}
                label={t.feed.filterAll}
              />
              {TIER_ORDER.map((tid) => (
                <FilterBtn
                  key={tid}
                  active={leaderboardFilter === tid}
                  onClick={() => setLeaderboardFilter(tid)}
                  label={t.tiers[tid].name}
                />
              ))}
              {(['cyan', 'magenta', 'green'] as SquadId[]).map((sq) => (
                <FilterBtn
                  key={sq}
                  active={leaderboardFilter === sq}
                  onClick={() => setLeaderboardFilter(sq)}
                  label={sq.charAt(0).toUpperCase() + sq.slice(1)}
                />
              ))}
            </div>
          </div>

          {isLeaderboardFogActive ? (
            <div className="mt-3 space-y-4">
              {leaderboardTeamGroups.map((group) => (
                <div
                  key={group.teamId}
                  className={`rounded-xl border overflow-hidden ${
                    group.isOwnTeam
                      ? 'border-brand-cyan/45 bg-brand-cyan/4'
                      : 'border-line bg-surface-sub/40'
                  }`}
                >
                  {/* Subtle Team Group Header */}
                  <div className="px-3 py-2 bg-surface-sub/90 border-b border-line flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <TeamAvatar
                        teamId={group.teamId}
                        teamName={group.teamName}
                        size="sm"
                        showRing={group.isOwnTeam}
                      />
                      <span
                        className="font-bold truncate"
                        style={{ color: group.teamColor }}
                      >
                        {group.teamName}
                      </span>
                      {group.isOwnTeam && (
                        <span className="text-[11px] font-semibold text-brand-cyan shrink-0">
                          · Đội của bạn
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-mono text-ink-muted shrink-0">
                      {group.isOwnTeam
                        ? `${group.items.length} thành viên`
                        : `🔒 Ẩn thành tích · ${group.items.length} TV`}
                    </span>
                  </div>

                  {/* Grouped Team Rows */}
                  <div className="divide-y divide-line/70 px-3">
                    {group.items.map(({ member, breakdown, totalPts, isFrozen }, idx) => {
                      const tierCfg = TIER_CONFIGS[member.currentTier];
                      const isMe = member.id === activeMember.id;
                      const showFullStats = group.isOwnTeam || isMe;

                      return (
                        <div
                          key={member.id}
                          className={`py-2.5 flex items-center justify-between gap-3 ${
                            isMe ? 'bg-brand-cyan/10 -mx-2 px-2 rounded-lg' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {showFullStats ? (
                              <span
                                className={`w-6 text-center font-mono font-bold text-xs tabular-nums shrink-0 ${
                                  idx === 0
                                    ? 'text-brand-amber'
                                    : idx === 1
                                    ? 'text-ink-body'
                                    : idx === 2
                                    ? 'text-brand-cyan'
                                    : 'text-ink-faint'
                                }`}
                              >
                                #{idx + 1}
                              </span>
                            ) : (
                              <span
                                className="w-6 flex items-center justify-center shrink-0"
                                aria-hidden="true"
                              >
                                <span
                                  className="w-2 h-2 rounded-full opacity-75"
                                  style={{ backgroundColor: group.teamColor }}
                                />
                              </span>
                            )}
                            <UserAvatar
                              user={{ ...member, teamColor: group.teamColor }}
                              size="md"
                              showRing={isMe}
                              ringColor={group.teamColor}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-sm font-semibold text-ink truncate">
                                  {member.name}
                                </span>
                                <span
                                  style={{
                                    color: group.teamColor,
                                    borderColor: `${group.teamColor}55`,
                                    backgroundColor: `${group.teamColor}16`,
                                  }}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-bold leading-none shrink-0"
                                >
                                  <TeamAvatar
                                    teamId={group.teamId}
                                    teamName={group.teamName}
                                    size={14}
                                  />
                                  <span>{group.teamName}</span>
                                </span>
                                {member.accessRole === 'admin' && (
                                  <span className="text-[11px] font-mono text-brand-cyan shrink-0">
                                    Admin
                                  </span>
                                )}
                                {showFullStats && isFrozen && (
                                  <span className="text-[11px] font-mono text-brand-cyan inline-flex items-center gap-0.5 shrink-0">
                                    <Snowflake className="w-3 h-3" /> Đóng băng
                                  </span>
                                )}
                              </div>
                              {showFullStats ? (
                                <div className="flex items-center gap-1.5 text-xs text-ink-muted font-mono tabular-nums mt-0.5">
                                  <span style={{ color: tierCfg.accentColor }}>
                                    {t.tiers[member.currentTier].name}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {member.todaySteps.toLocaleString()} ({breakdown.percent}%)
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>{member.streakDays}d</span>
                                </div>
                              ) : (
                                <div className="flex items-center gap-1.5 text-[11px] text-ink-muted font-mono mt-0.5">
                                  <span style={{ color: tierCfg.accentColor }}>
                                    {t.tiers[member.currentTier].name}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>

                          {showFullStats ? (
                            <div className="flex items-center gap-2 shrink-0">
                              <div className="text-right font-mono tabular-nums">
                                <div className="text-sm font-bold text-ink-gold">{totalPts}</div>
                                <div className="text-[11px] text-ink-muted">
                                  {breakdown.totalTodayPts >= 0
                                    ? `+${breakdown.totalTodayPts}`
                                    : breakdown.totalTodayPts}{' '}
                                  today
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  onShare({
                                    title: `#${idx + 1} ${member.name} · The Walking Wacom`,
                                    highlight: `${totalPts} PTS · ${member.todaySteps.toLocaleString()} ${t.weather.stepsUnit} (${breakdown.percent}%)`,
                                    summary: `${t.tiers[member.currentTier].name} · Streak ${member.streakDays}d · "${t.slogan}"`,
                                    member,
                                    theme,
                                    fileName: `TheWalkingWacom_Rank_${idx + 1}_${member.name.replace(/\s+/g, '_')}.png`,
                                  })
                                }
                                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-ink-muted hover:text-brand-cyan cursor-pointer"
                                aria-label={t.feed.shareZalo}
                              >
                                <Share2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-surface-card border border-line text-[11px] font-mono text-ink-muted shrink-0">
                              <Lock className="w-3 h-3 text-brand-amber shrink-0" />
                              <span>Thành tích đang ẩn</span>
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="divide-y divide-line">
              {sortedLeaderboard.map(({ member, breakdown, totalPts, isFrozen }, idx) => {
                const tierCfg = TIER_CONFIGS[member.currentTier];
                const isMe = member.id === activeMember.id;
                const battleTeam = isBattleLive ? memberBattleTeamMap.get(member.id) : undefined;
                return (
                  <div
                    key={member.id}
                    className={`py-3 flex items-center justify-between gap-3 ${
                      isMe ? 'bg-brand-cyan/8 -mx-2 px-2 rounded-xl' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-6 text-center font-mono font-bold text-xs tabular-nums shrink-0 ${
                          idx === 0
                            ? 'text-brand-amber'
                            : idx === 1
                            ? 'text-ink-body'
                            : idx === 2
                            ? 'text-brand-cyan'
                            : 'text-ink-faint'
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <UserAvatar
                        user={
                          battleTeam
                            ? { ...member, teamColor: battleTeam.color }
                            : member
                        }
                        size="md"
                        showRing={isMe}
                        ringColor={battleTeam?.color}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-sm font-semibold text-ink truncate">
                            {member.name}
                          </span>
                          {battleTeam && (
                            <span
                              style={{
                                color: battleTeam.color,
                                borderColor: `${battleTeam.color}55`,
                                backgroundColor: `${battleTeam.color}16`,
                              }}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-mono font-bold leading-none shrink-0"
                            >
                              <TeamAvatar
                                teamId={battleTeam.id}
                                teamName={battleTeam.name}
                                size={14}
                              />
                              <span>{battleTeam.name}</span>
                            </span>
                          )}
                          {member.accessRole === 'admin' && (
                            <span className="text-[11px] font-mono text-brand-cyan shrink-0">
                              Admin
                            </span>
                          )}
                          {isFrozen && (
                            <span className="text-[11px] font-mono text-brand-cyan inline-flex items-center gap-0.5 shrink-0">
                              <Snowflake className="w-3 h-3" /> Đóng băng
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-ink-muted font-mono tabular-nums">
                          <span style={{ color: tierCfg.accentColor }}>
                            {t.tiers[member.currentTier].name}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {member.todaySteps.toLocaleString()} ({breakdown.percent}%)
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{member.streakDays}d</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-sm font-bold text-ink-gold">{totalPts}</div>
                        <div className="text-[11px] text-ink-muted">
                          {breakdown.totalTodayPts >= 0
                            ? `+${breakdown.totalTodayPts}`
                            : breakdown.totalTodayPts}{' '}
                          today
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onShare({
                            title: `#${idx + 1} ${member.name} · The Walking Wacom`,
                            highlight: `${totalPts} PTS · ${member.todaySteps.toLocaleString()} ${t.weather.stepsUnit} (${breakdown.percent}%)`,
                            summary: `${t.tiers[member.currentTier].name} · Streak ${member.streakDays}d · "${t.slogan}"`,
                            member,
                            theme,
                            fileName: `TheWalkingWacom_Rank_${idx + 1}_${member.name.replace(/\s+/g, '_')}.png`,
                          })
                        }
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-ink-muted hover:text-brand-cyan cursor-pointer"
                        aria-label={t.feed.shareZalo}
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Live Activity Stream (limit 25 from Firestore) */}
        <section className="lg:col-span-5 bg-surface-card border border-line rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between pb-4 border-b border-line">
            <h2 className="text-base font-semibold text-ink">{t.feed.liveActivityTitle}</h2>
            <span className="text-xs font-mono tabular-nums text-brand-cyan">Live</span>
          </div>

          <div className="divide-y divide-line">
            {visibleActivities.slice(0, 18).map((act) => {
              // Part 7: 09:00 AM Official Daily Recap Cards + 21:00 / 22:00 / 23:59 Step Ranking Chart Cards
              if (act.type === 'daily_chart_snapshot') {
                const snapshotDate = act.snapshotDate || todayDateKey;
                const snapParts = snapshotDate.split('-');
                const snapDM =
                  snapParts.length === 3 ? `${snapParts[2]}/${snapParts[1]}` : snapshotDate;
                const isSnapshotFogRevealed =
                  !isBattleLive ||
                  isAdminFogBypass ||
                  Boolean(
                    teamBattle &&
                      activeBattleStage &&
                      isFogUnlockedForDate(teamBattle.config, activeBattleStage, snapshotDate)
                  );

                const isOfficialPublicRecap =
                  act.officialRecapKind === 'public' ||
                  (act.id.startsWith('officialRecap_') && act.id.endsWith('_public'));
                const isOfficialTeamRecap =
                  act.officialRecapKind === 'team' ||
                  (act.id.startsWith('officialRecap_') && act.id.includes('_team_'));

                // CARD 1: 09:00 AM Public Full-League Official Daily Recap (3 Teams: Main + Bottom-Up + Total)
                if (isOfficialPublicRecap && Array.isArray(act.recapTeamRows) && act.recapTeamRows.length > 0) {
                  const rows = [...act.recapTeamRows].sort((a, b) => a.rank - b.rank);
                  const hasBottomUp = Boolean(act.recapHasBottomUp);

                  const handleShareOfficialPublic = async () => {
                    const { buildOfficial0900PublicRecapCanvas } = await import(
                      '../features/teamBattle/TeamBattleChartShare'
                    );
                    const canvas = await buildOfficial0900PublicRecapCanvas({
                      dateLabel: snapDM,
                      rows,
                      hasBottomUp,
                      fogActive: isBattleLive && !isSnapshotFogRevealed,
                      viewerTeamId: viewerBattleTeamId,
                      canSeeAll: isAdminFogBypass || isSnapshotFogRevealed,
                      theme,
                    });
                    onShare({
                      title: `🏁 Kết Quả Chính Thức Ngày ${snapDM} (Chốt sổ 09:00 AM)`,
                      highlight: act.message || `Bảng điểm chính thức ngày ${snapDM}`,
                      summary: `Giải Chính (7v7v7) + Trận Phụ (4v4v4) · "${t.slogan}"`,
                      canvas,
                      member: activeMember,
                      theme,
                      fileName: `Wacom_OfficialRecap_${snapshotDate}_Public.png`,
                    });
                  };

                  return (
                    <div key={act.id} className="py-3.5">
                      <div className="p-3.5 rounded-xl border-2 border-brand-amber/55 bg-brand-amber/10 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[11px] font-bold uppercase tracking-wide text-brand-amber">
                                🏁 KẾT QUẢ CHÍNH THỨC NGÀY {snapDM} (Chốt sổ 09:00 AM)
                              </span>
                              <span className="text-[10px] font-mono font-semibold text-brand-cyan bg-brand-cyan/12 border border-brand-cyan/35 px-1.5 py-0.5 rounded">
                                {isSnapshotFogRevealed ? '🔓 Công khai toàn giải' : '🔒 Sương mù (ẩn bước đối thủ)'}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              handleShareOfficialPublic().catch(() => {});
                            }}
                            className="min-h-[34px] px-2.5 rounded-lg bg-surface-card hover:bg-surface-hover border border-line text-[11px] font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                            title="Share Ảnh Báo Cáo (.PNG)"
                          >
                            <Share2 className="w-3.5 h-3.5 text-brand-amber" />
                            <span>Share .PNG</span>
                          </button>
                        </div>

                        {/* 3-Team Scoreboard Table (Giải Chính | Trận Đấu Phụ | Tổng Điểm) */}
                        <div className="rounded-xl bg-surface-card/95 border border-line overflow-hidden">
                          <div className="grid grid-cols-12 gap-1 px-3 py-2 text-[10px] font-mono font-bold uppercase tracking-wider text-ink-muted border-b border-line bg-surface-sub/60">
                            <div className="col-span-5">Đội thi đấu</div>
                            <div className="col-span-2 text-right">Chính</div>
                            <div className="col-span-2 text-right">Phụ 4v4</div>
                            <div className="col-span-3 text-right">Tổng điểm</div>
                          </div>
                          <div className="divide-y divide-line">
                            {rows.map((row, idx) => {
                              const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉';
                              const canRevealSteps =
                                isSnapshotFogRevealed || row.teamId === viewerBattleTeamId;
                              return (
                                <div
                                  key={row.teamId}
                                  className={`grid grid-cols-12 gap-1 items-center px-3 py-2.5 ${
                                    idx === 0 ? 'bg-brand-amber/8' : ''
                                  }`}
                                >
                                  <div className="col-span-5 flex items-center gap-2 min-w-0">
                                    <TeamAvatar
                                      teamId={row.teamId}
                                      teamName={row.teamName}
                                      size="sm"
                                      showRing={idx === 0}
                                    />
                                    <div className="min-w-0">
                                      <div
                                        style={{ color: row.color }}
                                        className="text-xs font-bold truncate"
                                      >
                                        {medal} #{row.rank} {row.teamName}
                                      </div>
                                      <div className="text-[10px] font-mono text-ink-muted truncate">
                                        {canRevealSteps
                                          ? `${row.effectiveSteps.toLocaleString('en-US')} bước QĐ`
                                          : '🔒 Đang ẩn bước'}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="col-span-2 text-right text-xs font-mono font-semibold tabular-nums text-ink">
                                    {row.mainPoints}đ
                                  </div>
                                  <div className="col-span-2 text-right text-xs font-mono font-semibold tabular-nums text-brand-green">
                                    {hasBottomUp ? `+${row.bottomUpPoints}đ` : '—'}
                                  </div>
                                  <div className="col-span-3 text-right text-sm font-mono font-bold tabular-nums text-ink-gold">
                                    {row.totalPoints}đ
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Emoji Reactions + Timestamp */}
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2 flex-wrap">
                            {REACTION_BUTTONS.map(({ key, emoji, label }) => {
                              const list = act.reactions?.[key] || [];
                              const reacted = list.includes(activeMember.id);
                              return (
                                <button
                                  key={key}
                                  type="button"
                                  onClick={() => onToggleReaction?.(act.id, key, reacted)}
                                  title={label}
                                  className={`min-h-[30px] px-2.5 py-1 rounded-full text-xs font-mono tabular-nums inline-flex items-center gap-1 border transition-colors cursor-pointer ${
                                    reacted
                                      ? 'bg-brand-cyan/20 border-brand-cyan text-ink font-bold'
                                      : 'bg-surface-card border-line text-ink-muted hover:text-ink hover:border-line-strong'
                                  }`}
                                >
                                  <span>{emoji}</span>
                                  {list.length > 0 && <span>{list.length}</span>}
                                </button>
                              );
                            })}
                          </div>
                          <span className="text-[11px] font-mono text-ink-muted">
                            {formatRelativeTime(act.timestamp)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                }

                // CARD 2 (09:00 AM Internal Team Step Ranking) + ALL OTHER SNAPSHOTS (21:00 / 22:00 / 23:59 / tb_nightly_)
                const slot = act.snapshotSlot || '2100';
                const isTeamBattleNightly = act.id.startsWith('tb_nightly_');
                const recapTeamId = act.recapTeamId || act.targetMemberId || viewerBattleTeam?.id || '';
                const recapTeamName =
                  act.recapTeamName ||
                  resolvedBattleTeams.find((bt) => bt.id === recapTeamId)?.name ||
                  viewerBattleTeam?.name ||
                  'Đội bạn';
                const recapTeamColor =
                  act.recapTeamColor ||
                  resolvedBattleTeams.find((bt) => bt.id === recapTeamId)?.color ||
                  viewerBattleTeam?.color ||
                  '#00ADE3';

                const slotMeta = isOfficialTeamRecap
                  ? {
                      label: `📊 Xếp Hạng Nội Bộ ${recapTeamName} — Ngày ${snapDM}`,
                      borderClass: 'border-brand-cyan/55',
                      bgClass: 'bg-brand-cyan/10',
                      badgeClass: 'text-brand-cyan',
                    }
                  : slot === '2359'
                  ? {
                      label: '🏁 23:59 · Chốt sổ ngày',
                      borderClass: 'border-brand-green/45',
                      bgClass: 'bg-brand-green/10',
                      badgeClass: 'text-brand-green',
                    }
                  : slot === '2200'
                  ? {
                      label: '🕙 22:00 · Nước rút',
                      borderClass: 'border-brand-amber/45',
                      bgClass: 'bg-brand-amber/10',
                      badgeClass: 'text-brand-amber',
                    }
                  : {
                      label: '🕘 21:00 · Điểm danh',
                      borderClass: 'border-brand-cyan/45',
                      bgClass: 'bg-brand-cyan/10',
                      badgeClass: 'text-brand-cyan',
                    };

                const isSnapshotScopedToOwnTeam = Boolean(
                  !isOfficialTeamRecap &&
                    !isTeamBattleNightly &&
                    isBattleLive &&
                    !isSnapshotFogRevealed
                );

                const rawBars = act.snapshotBars || [];
                const scopedBars = isSnapshotScopedToOwnTeam
                  ? viewerBattleTeamMemberIds
                    ? rawBars.filter((b) => viewerBattleTeamMemberIds.has(b.memberId))
                    : []
                  : rawBars;

                // Always sort descending by step count (NO personal target % ranking!)
                const bars = [...scopedBars].sort(
                  (a, b) => b.steps - a.steps || a.name.localeCompare(b.name)
                );

                const maxSteps = Math.max(1000, ...bars.map((b) => b.steps));
                const activeCnt = bars.filter((b) => !b.frozen && b.steps > 0).length;
                const totalCnt = isSnapshotScopedToOwnTeam
                  ? bars.filter((b) => !b.frozen).length
                  : act.totalCount ?? bars.filter((b) => !b.frozen).length;
                const totalBarSteps = bars.reduce((sum, b) => sum + Math.max(0, b.steps || 0), 0);

                const missingNames = isSnapshotScopedToOwnTeam
                  ? viewerBattleTeamMemberNames
                    ? (act.missingMemberNames || []).filter((name) =>
                        viewerBattleTeamMemberNames.has(name.trim().toLowerCase())
                      )
                    : []
                  : act.missingMemberNames || [];

                const headline =
                  isOfficialTeamRecap || isTeamBattleNightly
                    ? act.message || ''
                    : isSnapshotScopedToOwnTeam
                    ? viewerBattleTeam
                      ? `Chế độ Sương mù · Xếp hạng bước chân nội bộ ${viewerBattleTeam.name}: ${activeCnt}/${totalCnt} TV đã nộp · Tổng ${totalBarSteps.toLocaleString('en-US')} bước. Dữ liệu đội đối thủ đang ẩn theo luật Fog of War.`
                      : 'Chế độ Sương mù · Tài khoản chưa được xếp đội nên tạm ẩn biểu đồ tổng hợp trong thời gian Event.'
                    : act.banterTexts?.[language] ||
                      act.banterTexts?.VN ||
                      act.message ||
                      '';

                const handleShareSnapshot = async () => {
                  if (isOfficialTeamRecap) {
                    const { buildOfficial0900InternalTeamCanvas } = await import(
                      '../features/teamBattle/TeamBattleChartShare'
                    );
                    const canvas = await buildOfficial0900InternalTeamCanvas({
                      teamId: recapTeamId,
                      teamName: recapTeamName,
                      teamColor: recapTeamColor,
                      dateLabel: snapDM,
                      totalSteps: act.steps ?? totalBarSteps,
                      dayPoints: act.pts,
                      bars,
                      theme,
                    });
                    onShare({
                      title: `📊 Xếp Hạng Nội Bộ ${recapTeamName} — Ngày ${snapDM}`,
                      highlight: headline,
                      summary: `${activeCnt}/${totalCnt} TV · Tổng ${(act.steps ?? totalBarSteps).toLocaleString('en-US')} bước QĐ · "${t.slogan}"`,
                      canvas,
                      member: activeMember,
                      theme,
                      fileName: `Wacom_InternalRecap_${recapTeamId}_${snapshotDate}.png`,
                    });
                    return;
                  }

                  const snapshotMembers = bars.map((b) => {
                    const liveM = memberMap.get(b.memberId);
                    const memberObj: Member = liveM
                      ? { ...liveM, todaySteps: b.steps, chartColor: b.chartColor }
                      : {
                          ...activeMember,
                          id: b.memberId,
                          name: b.name,
                          avatarUrl: undefined,
                          chartColor: b.chartColor,
                          todaySteps: b.steps,
                        };
                    return {
                      member: memberObj,
                      percent: b.pct,
                      passed: b.steps > 0,
                      isFrozen: b.frozen,
                      value: b.steps,
                      valueLabel: b.steps > 0 ? formatCompactBattleSteps(b.steps) : '0',
                    };
                  });
                  const frozenCnt = bars.filter((b) => b.frozen).length;
                  const scopeSuffix =
                    (isSnapshotScopedToOwnTeam || isTeamBattleNightly) && viewerBattleTeam
                      ? ` · ${viewerBattleTeam.name}`
                      : '';
                  const { buildTeamOverviewCanvas } = await import('../utils/shareOneTap');
                  const canvas = await buildTeamOverviewCanvas({
                    members: snapshotMembers,
                    sharer: activeMember,
                    totalMembers: bars.length,
                    passedCount: activeCnt,
                    totalCount: totalCnt,
                    frozenCount: frozenCnt,
                    passRate: totalCnt > 0 ? activeCnt / totalCnt : 0,
                    isoWeekLabel,
                    dateKey: snapshotDate,
                    temperature: weather.temperature,
                    timeframeTitle: `${slotMeta.label}${scopeSuffix} (${snapshotDate})`,
                    metricMode: 'steps',
                    summaryBadgeText: `${activeCnt}/${totalCnt} TV · ${totalBarSteps.toLocaleString('en-US')} bước`,
                    theme,
                  });
                  onShare({
                    title: `The Walking Wacom · ${slotMeta.label}${scopeSuffix}`,
                    highlight: headline,
                    summary: `${activeCnt}/${totalCnt} TV tham gia · ${totalBarSteps.toLocaleString('en-US')} bước · "${t.slogan}"`,
                    canvas,
                    member: activeMember,
                    theme,
                    fileName: `TheWalkingWacom_Snapshot_${snapshotDate}_${slot}.png`,
                  });
                };

                return (
                  <div key={act.id} className="py-3.5">
                    <div
                      className={`p-3.5 rounded-xl border ${slotMeta.bgClass} ${slotMeta.borderClass} space-y-3`}
                    >
                      {/* Header */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`text-[11px] font-bold uppercase tracking-wide ${slotMeta.badgeClass}`}
                            >
                              {slotMeta.label}
                            </span>
                            {(isOfficialTeamRecap || isSnapshotScopedToOwnTeam || isTeamBattleNightly) && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-brand-amber bg-brand-amber/12 border border-brand-amber/35 px-1.5 py-0.5 rounded">
                                {(isOfficialTeamRecap ? recapTeamId : viewerBattleTeam?.id) && (
                                  <TeamAvatar
                                    teamId={
                                      isOfficialTeamRecap
                                        ? recapTeamId
                                        : viewerBattleTeam?.id || ''
                                    }
                                    teamName={
                                      isOfficialTeamRecap
                                        ? recapTeamName
                                        : viewerBattleTeam?.name
                                    }
                                    size={14}
                                  />
                                )}
                                <span>
                                  {isOfficialTeamRecap
                                    ? '🔒 Nội bộ đội (09:00 AM)'
                                    : isTeamBattleNightly
                                    ? '⚔️ Nội bộ Team Battle'
                                    : `🌫️ Nội bộ ${viewerBattleTeam ? viewerBattleTeam.name : 'Đội bạn'}`}
                                </span>
                              </span>
                            )}
                            {isBattleLive &&
                              !isOfficialTeamRecap &&
                              !isTeamBattleNightly &&
                              !isSnapshotScopedToOwnTeam && (
                                <span className="text-[10px] font-mono font-semibold text-brand-amber bg-brand-amber/12 border border-brand-amber/35 px-1.5 py-0.5 rounded">
                                  {isAdminFogBypass ? '🛡️ Admin' : '🔓 Mở khóa công khai'}
                                </span>
                              )}
                            <span className="text-[11px] font-mono tabular-nums text-ink-muted">
                              · {activeCnt}/{totalCnt} TV · {totalBarSteps.toLocaleString('en-US')} bước
                            </span>
                          </div>
                          <p className="mt-1 text-sm text-ink leading-relaxed font-medium">
                            {headline}
                          </p>
                        </div>

                        {bars.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              handleShareSnapshot().catch(() => {});
                            }}
                            className={
                              isOfficialTeamRecap
                                ? 'min-h-[34px] px-2.5 rounded-lg bg-surface-card hover:bg-surface-hover border border-line text-[11px] font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer shrink-0'
                                : 'min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-ink-muted hover:text-brand-cyan cursor-pointer shrink-0'
                            }
                            title="📲 Share Ảnh Báo Cáo (.PNG)"
                            aria-label="Share Ảnh Báo Cáo (.PNG)"
                          >
                            <Share2 className="w-3.5 h-3.5 text-brand-cyan" />
                            {isOfficialTeamRecap && <span>Share .PNG</span>}
                          </button>
                        )}
                      </div>

                      {/* Embedded Vertical Step-Count Bar Chart (Sorted #1 -> #N by steps, NO % target) */}
                      {bars.length > 0 && (
                        <div className="p-2.5 rounded-xl bg-surface-card/90 border border-line overflow-x-auto">
                          <div
                            className="relative h-32 flex items-end gap-1.5 pt-5"
                            style={{ minWidth: `${Math.max(260, bars.length * 42)}px` }}
                          >
                            {bars.map((bar, idx) => {
                              const barH =
                                bar.steps > 0
                                  ? Math.max(8, Math.min(88, Math.round((bar.steps / maxSteps) * 100)))
                                  : 4;
                              const barColor = bar.frozen
                                ? '#00ADE3'
                                : bar.steps > 0
                                ? bar.chartColor
                                : theme === 'light'
                                ? '#E2DDD2'
                                : '#262A34';
                              const multSuffix =
                                bar.multiplier && bar.multiplier > 1
                                  ? ` · ×${bar.multiplier}`
                                  : '';
                              const rawSuffix =
                                typeof bar.rawSteps === 'number' &&
                                bar.rawSteps > 0 &&
                                bar.rawSteps !== bar.steps
                                  ? ` (gốc ${bar.rawSteps.toLocaleString('en-US')}${multSuffix})`
                                  : '';
                              return (
                                <div
                                  key={bar.memberId}
                                  title={`#${idx + 1} ${bar.name}: ${bar.steps.toLocaleString('en-US')} bước${rawSuffix}`}
                                  className="flex-1 min-w-[34px] h-full flex flex-col items-center justify-end"
                                >
                                  <span
                                    className={`text-[9px] font-mono tabular-nums mb-0.5 leading-none ${
                                      bar.frozen
                                        ? 'text-brand-cyan font-bold'
                                        : idx === 0 && bar.steps > 0
                                        ? 'text-ink-gold font-bold'
                                        : bar.steps > 0
                                        ? 'text-ink font-semibold'
                                        : 'text-ink-muted'
                                    }`}
                                  >
                                    {bar.frozen
                                      ? '❄️'
                                      : bar.steps > 0
                                      ? formatCompactBattleSteps(bar.steps)
                                      : '0'}
                                  </span>
                                  <div
                                    style={{
                                      height: `${barH}%`,
                                      backgroundColor: barColor,
                                      opacity: bar.frozen ? 0.55 : bar.steps > 0 ? 0.95 : 0.45,
                                    }}
                                    className={`w-full max-w-[26px] rounded-t ${
                                      bar.memberId === activeMember.id
                                        ? 'ring-2 ring-brand-amber'
                                        : ''
                                    }`}
                                  />
                                </div>
                              );
                            })}
                          </div>

                          {/* Member rank + avatar + name axis */}
                          <div
                            className="mt-1.5 flex items-start gap-1.5"
                            style={{ minWidth: `${Math.max(260, bars.length * 42)}px` }}
                          >
                            {bars.map((bar, idx) => (
                              <div
                                key={`${bar.memberId}-lbl`}
                                className="flex-1 min-w-[34px] flex flex-col items-center gap-0.5 text-center"
                              >
                                <UserAvatar
                                  user={
                                    memberMap.get(bar.memberId) ?? {
                                      id: bar.memberId,
                                      name: bar.name,
                                      chartColor: bar.chartColor,
                                    }
                                  }
                                  size="xs"
                                />
                                <span className="text-[10px] text-ink font-medium truncate max-w-[42px] block">
                                  {bar.name.split(' ')[0]}
                                </span>
                                <span className="text-[9px] font-mono text-ink-muted leading-none">
                                  #{idx + 1}
                                  {bar.multiplier && bar.multiplier > 1
                                    ? `·×${bar.multiplier}`
                                    : ''}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Missing members reminder strip (for 21:00 & 22:00) */}
                      {slot !== '2359' && slot !== '0900' && missingNames.length > 0 && (
                        <div className="text-[11px] text-ink-muted leading-relaxed">
                          <span className="font-semibold text-brand-magenta">
                            Chưa lên sóng ({missingNames.length}):
                          </span>{' '}
                          {missingNames.join(', ')}
                        </div>
                      )}

                      {/* Emoji Reactions (😂 🔥 👏) + Timestamp */}
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          {REACTION_BUTTONS.map(({ key, emoji, label }) => {
                            const list = act.reactions?.[key] || [];
                            const reacted = list.includes(activeMember.id);
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => onToggleReaction?.(act.id, key, reacted)}
                                title={label}
                                className={`min-h-[30px] px-2.5 py-1 rounded-full text-xs font-mono tabular-nums inline-flex items-center gap-1 border transition-colors cursor-pointer ${
                                  reacted
                                    ? 'bg-brand-cyan/20 border-brand-cyan text-ink font-bold'
                                    : 'bg-surface-card border-line text-ink-muted hover:text-ink hover:border-line-strong'
                                }`}
                              >
                                <span>{emoji}</span>
                                {list.length > 0 && <span>{list.length}</span>}
                              </button>
                            );
                          })}
                        </div>
                        <span className="text-[11px] font-mono text-ink-muted">
                          {formatRelativeTime(act.timestamp)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              }

              const actor = memberMap.get(act.memberId);
              if (!actor) return null;
              const targetMember = act.targetMemberId
                ? memberMap.get(act.targetMemberId)
                : undefined;
              const badgeTitle = act.badgeId ? t.badges[act.badgeId]?.name || act.badgeId : '';

              // Part 4: Humorous Auto Cross-Banter Card with 4-language resolution & emoji reactions
              if (act.type === 'cross_banter') {
                const banterText =
                  act.banterTexts?.[language] ||
                  act.banterTexts?.VN ||
                  act.message ||
                  '';

                return (
                  <div key={act.id} className="py-3.5">
                    <div className="p-3.5 rounded-xl bg-brand-amber/10 border border-brand-amber/35 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <UserAvatar user={actor} size="md" showRing />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-brand-amber">
                                <Sparkles className="w-3 h-3" />
                                Khịa Vui Wacom
                              </span>
                              <span className="text-[11px] font-mono text-ink-muted">
                                · {formatRelativeTime(act.timestamp)}
                              </span>
                            </div>
                            <p className="mt-1 text-sm text-ink leading-relaxed font-medium">
                              {banterText}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            onShare({
                              title: `The Walking Wacom · Khịa Vui`,
                              highlight: banterText,
                              summary: `"${t.slogan}"`,
                              member: actor,
                              theme,
                              fileName: `TheWalkingWacom_Banter_${actor.name.replace(/\s+/g, '')}.png`,
                            })
                          }
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-ink-muted hover:text-brand-cyan cursor-pointer shrink-0"
                          title={t.feed.shareZalo}
                          aria-label={t.feed.shareZalo}
                        >
                          <Share2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Interactive Emoji Reactions (😂 🔥 👏) */}
                      <div className="pl-11 flex items-center gap-2 flex-wrap">
                        {REACTION_BUTTONS.map(({ key, emoji, label }) => {
                          const list = act.reactions?.[key] || [];
                          const reacted = list.includes(activeMember.id);
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() =>
                                onToggleReaction?.(act.id, key, reacted)
                              }
                              title={label}
                              className={`min-h-[30px] px-2.5 py-1 rounded-full text-xs font-mono tabular-nums inline-flex items-center gap-1 border transition-colors cursor-pointer ${
                                reacted
                                  ? 'bg-brand-cyan/20 border-brand-cyan text-ink font-bold'
                                  : 'bg-surface-card border-line text-ink-muted hover:text-ink hover:border-line-strong'
                              }`}
                            >
                              <span>{emoji}</span>
                              {list.length > 0 && <span>{list.length}</span>}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              }

              const isMaskedOpponentStep = Boolean(
                isLeaderboardFogActive &&
                  act.type === 'step_submit' &&
                  actor.id !== activeMember.id &&
                  !viewerBattleTeamMemberIds?.has(actor.id)
              );

              let sentence = '';
              if (act.type === 'step_submit') {
                sentence = isMaskedOpponentStep
                  ? 'vừa cập nhật ảnh bước chân (🔒 Đang ẩn thành tích trong ngày Sương mù)'
                  : `${t.feed.stepSubmittedText} ${(act.steps || 0).toLocaleString()} ${t.weather.stepsUnit} (${act.percent || 0}%)`;
              } else if (act.type === 'badge_unlock') {
                sentence = `${t.feed.badgeUnlockedText} "${badgeTitle}"`;
              } else if (act.type === 'moment_post') {
                sentence = t.feed.momentPostedText;
              } else if (act.type === 'shield_save') {
                sentence = `${t.feed.shieldSavedText} ${targetMember?.name || ''}`;
              } else if (act.type === 'freeze_active') {
                sentence = act.message || 'đã kích hoạt chế độ ❄️ Đóng băng thành tích';
              } else {
                sentence = t.feed.memberJoinedText;
              }

              return (
                <div key={act.id} className="py-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <UserAvatar user={actor} size="md" />
                      <div className="min-w-0 text-sm">
                        <span className="font-semibold text-ink">{actor.name}</span>{' '}
                        <span className="text-ink-body">
                          {act.type === 'freeze_active'
                            ? sentence.replace(actor.name, '').trim()
                            : sentence}
                        </span>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted font-mono tabular-nums">
                          <span>{formatRelativeTime(act.timestamp)}</span>
                          {!isMaskedOpponentStep && act.pts !== undefined && act.pts > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-brand-green">+{act.pts} PTS</span>
                            </>
                          )}
                          {act.type === 'badge_unlock' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <Award className="w-3 h-3 text-brand-amber" />
                            </>
                          )}
                          {act.type === 'freeze_active' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-brand-cyan">❄️ Đang đóng băng</span>
                            </>
                          )}
                          {act.type === 'step_submit' && act.isDateVerified === false && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-brand-magenta inline-flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3" />
                                Ảnh khác ngày ({act.ocrDateText || 'chưa xác thực'})
                              </span>
                            </>
                          )}
                          {act.type === 'step_submit' && act.isManualEdited && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-brand-amber">Đã chỉnh tay</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {!isMaskedOpponentStep && (
                      <button
                        type="button"
                        onClick={() =>
                          onShare({
                            title: `The Walking Wacom · ${actor.name}`,
                            highlight: `${actor.name} ${sentence}`,
                            summary: `${act.pts ? `+${act.pts} PTS · ` : ''}"${t.slogan}"`,
                            imageDataUrl: act.imageUrl,
                            member: actor,
                            theme,
                            fileName: `TheWalkingWacom_Activity_${actor.name.replace(/\s+/g, '')}.png`,
                          })
                        }
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-ink-muted hover:text-brand-cyan cursor-pointer shrink-0"
                        title={t.feed.shareZalo}
                        aria-label={t.feed.shareZalo}
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {act.imageUrl && !isMaskedOpponentStep && (
                    <div className="pl-11">
                      <ResilientImage
                        src={act.imageUrl}
                        alt={`${actor.name} update`}
                        className="w-full h-32 object-cover rounded-xl border border-line"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
});

const HonorCard: React.FC<{
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  member: Member;
  metric: string;
  accentClass: string;
  onShare: () => void;
}> = ({ icon, title, subtitle, member, metric, accentClass, onShare }) => (
  <div className="p-4 rounded-xl bg-surface-sub border border-line flex flex-col justify-between gap-3">
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          {icon}
          <span className="truncate">{title}</span>
        </div>
        <div className="text-[11px] text-ink-muted mt-0.5 truncate">{subtitle}</div>
      </div>
      <button
        type="button"
        onClick={onShare}
        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-ink-muted hover:text-brand-cyan cursor-pointer shrink-0"
        aria-label="Share honor"
      >
        <Share2 className="w-3.5 h-3.5" />
      </button>
    </div>

    <div className="flex items-center justify-between gap-2 pt-2 border-t border-line">
      <div className="flex items-center gap-2 min-w-0">
        <UserAvatar user={member} size="md" />
        <span className="text-sm font-medium text-ink truncate">{member.name}</span>
      </div>
      <span className={`text-sm font-bold font-mono tabular-nums shrink-0 ${accentClass}`}>
        {metric}
      </span>
    </div>
  </div>
);

const FilterBtn: React.FC<{
  active: boolean;
  label: string;
  onClick: () => void;
}> = ({ active, label, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`min-h-[40px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
      active
        ? 'bg-brand-cyan text-white dark:text-[#0F1115] font-semibold'
        : 'bg-surface-sub text-ink-muted hover:text-ink border border-line'
    }`}
  >
    {label}
  </button>
);
