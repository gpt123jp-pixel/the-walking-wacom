import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Flame,
  Heart,
  Share2,
  Shield,
  ShieldCheck,
  Snowflake,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import { Translations } from '../i18n/translations';
import {
  ActivityEvent,
  BuddyPair,
  Member,
  SeasonId,
  SharePayload,
  SquadId,
  ThemeMode,
  TierId,
  WeatherData,
} from '../types/wacom';
import { SEASON_ROADMAP, SQUAD_COLORS, TEAM_BONUS_THRESHOLD } from '../config/gameRules';
import {
  calculateMemberTodayBreakdown,
  getMemberTotalPts,
  getTodayTargetSteps,
  isMemberFrozenOnDate,
  isMemberPassedToday,
  TIER_CONFIGS,
  TIER_ORDER,
} from '../utils/scoring';
import { buildTeamOverviewCanvas } from '../utils/shareOneTap';
import { MidnightCountdown } from './MidnightCountdown';
import { MemberAvatar, ResilientImage } from './WacomLogo';

interface FeedTabProps {
  t: Translations;
  members: Member[];
  activeMember: Member;
  weather: WeatherData;
  todayDateKey: string;
  activeSeason: SeasonId;
  activities: ActivityEvent[];
  buddyPairs: BuddyPair[];
  isoWeekLabel: string;
  theme: ThemeMode;
  onSelectSeason: (season: SeasonId) => void;
  onDeployShield: (pairId: string, targetMemberId: string) => void;
  onShare: (payload: SharePayload) => void;
}

export const FeedTab: React.FC<FeedTabProps> = ({
  t,
  members,
  activeMember,
  weather,
  todayDateKey,
  activeSeason,
  activities,
  buddyPairs,
  isoWeekLabel,
  theme,
  onSelectSeason,
  onDeployShield,
  onShare,
}) => {
  const [leaderboardFilter, setLeaderboardFilter] = useState<'all' | TierId | SquadId>('all');
  const [hoveredBarId, setHoveredBarId] = useState<string | null>(null);
  const [pinnedBarId, setPinnedBarId] = useState<string | null>(null);
  const chartContainerRef = useRef<HTMLDivElement>(null);

  const activeTooltipId = pinnedBarId ?? hoveredBarId;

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

  // Squad standings for Season 1
  const squadStandings = useMemo(() => {
    const squads: SquadId[] = ['cyan', 'magenta', 'green'];
    return squads
      .map((sq) => {
        const list = enrichedMembers.filter((e) => e.member.squad === sq);
        const activeList = list.filter((e) => !e.isFrozen);
        const totalPts = list.reduce((acc, e) => acc + e.totalPts, 0);
        const passCount = activeList.filter((e) => e.breakdown.passed).length;
        const avgPct =
          activeList.length > 0
            ? Math.round(
                activeList.reduce((acc, e) => acc + e.breakdown.percent, 0) / activeList.length
              )
            : 0;
        return {
          id: sq,
          color: SQUAD_COLORS[sq],
          label:
            sq === 'cyan'
              ? t.feed.squadCyan
              : sq === 'magenta'
              ? t.feed.squadMagenta
              : t.feed.squadGreen,
          count: activeList.length,
          passCount,
          totalPts,
          avgPct,
        };
      })
      .sort((a, b) => b.totalPts - a.totalPts);
  }, [enrichedMembers, t]);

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

  const memberMap = useMemo(() => {
    const map = new Map<string, Member>();
    members.forEach((m) => map.set(m.id, m));
    return map;
  }, [members]);

  const chartMembers = useMemo(() => {
    return [...enrichedMembers].sort((a, b) => {
      if (b.breakdown.percent !== a.breakdown.percent) {
        return b.breakdown.percent - a.breakdown.percent;
      }
      if (b.member.todaySteps !== a.member.todaySteps) {
        return b.member.todaySteps - a.member.todaySteps;
      }
      return a.member.name.localeCompare(b.member.name);
    });
  }, [enrichedMembers]);

  const maxChartPct = Math.max(120, ...chartMembers.map((e) => e.breakdown.percent));
  const effectiveMaxPct = Math.round(maxChartPct * 1.15);

  const formatRelativeTime = (iso: string) => {
    const mins = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
    if (mins < 60) return `${mins}m`;
    const hrs = Math.round(mins / 60);
    return `${hrs}h`;
  };

  const handleShareTeamChart = async () => {
    const sharerRank = rankByMemberId.get(activeMember.id);
    const canvas = await buildTeamOverviewCanvas({
      members: chartMembers.map((item) => ({
        member: item.member,
        percent: item.breakdown.percent,
        passed: item.breakdown.passed,
        isFrozen: item.isFrozen,
      })),
      sharer: activeMember,
      sharerRank,
      totalMembers: members.length,
      top3: top3Leaders,
      passedCount: teamStats.passedCount,
      totalCount: teamStats.totalCount,
      frozenCount: teamStats.frozenCount,
      passRate: teamStats.passRate,
      isoWeekLabel,
      dateKey: todayDateKey,
      temperature: weather.temperature,
      theme,
    });
    onShare({
      title: `${t.feed.teamOverview} · ${isoWeekLabel}`,
      highlight: `${teamStats.passedCount}/${teamStats.totalCount} PASS (${Math.round(
        teamStats.passRate * 100
      )}%)${teamStats.bonusActive ? ' · +3 PTS Team Bonus!' : ''}`,
      summary: `The Walking Wacom — "${t.slogan}" · TP. Bắc Ninh (${weather.temperature.toFixed(1)}°C)`,
      canvas,
      member: activeMember,
      theme,
      fileName: `TheWalkingWacom_Team_${todayDateKey}.png`,
    });
  };

  return (
    <div className="space-y-6">
      {/* Team Daily Overview Bar Chart */}
      <section className="bg-surface-card border border-line rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-line">
          <div>
            <h2 className="text-base font-semibold text-ink">{t.feed.teamOverview}</h2>
            <p className="text-xs text-ink-muted mt-0.5 font-mono tabular-nums">
              {t.feed.resetMidnightNote} · {t.weather.resetIn}{' '}
              <MidnightCountdown timezone={weather.timezone} />
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                handleShareTeamChart().catch(() => {});
              }}
              className="min-h-[42px] px-3.5 rounded-xl bg-surface-sub hover:bg-surface-hover border border-line text-xs font-medium text-ink flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Share2 className="w-3.5 h-3.5 text-brand-cyan" />
              <span>{t.feed.shareZalo} / Teams</span>
            </button>
          </div>
        </div>

        {/* Team Bonus 80% Progress Strip (Frozen members excluded from denominator) */}
        <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-medium">
            <Users
              className={`w-4 h-4 ${teamStats.bonusActive ? 'text-brand-green' : 'text-brand-cyan'}`}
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

        {/* Interactive Hover & Touch Bar Chart with Floating Pop-up Tooltip */}
        <div
          ref={chartContainerRef}
          className="overflow-x-auto pb-2"
          onMouseLeave={() => {
            if (!pinnedBarId) setHoveredBarId(null);
          }}
        >
          <div className="min-w-[560px] pt-24">
            <div className="relative h-52 flex items-end gap-2">
              <div
                style={{ bottom: `${(100 / effectiveMaxPct) * 100}%` }}
                className="absolute inset-x-0 border-t border-dashed border-brand-amber/60 pointer-events-none flex justify-end z-10"
              >
                <span className="text-[10px] font-mono tabular-nums text-brand-amber -mt-4 bg-surface-card px-1">
                  100% PASS
                </span>
              </div>

              {chartMembers.map(({ member, target, breakdown, isFrozen }, barIdx) => {
                const rawBarH = (breakdown.percent / effectiveMaxPct) * 100;
                const barH = breakdown.percent > 0 ? Math.max(4, Math.min(88, rawBarH)) : 2.5;
                const isMe = member.id === activeMember.id;
                const isTooltipOpen = activeTooltipId === member.id;
                const memberRank = rankByMemberId.get(member.id) ?? barIdx + 1;

                const barColor = isFrozen
                  ? theme === 'light'
                    ? '#008FB8'
                    : '#00ADE3'
                  : isMe
                  ? breakdown.passed
                    ? SQUAD_COLORS[member.squad]
                    : theme === 'light'
                    ? '#B58900'
                    : '#F9D00E'
                  : breakdown.passed
                  ? SQUAD_COLORS[member.squad]
                  : member.todaySteps > 0
                  ? theme === 'light'
                    ? '#94A3B8'
                    : '#4B5565'
                  : theme === 'light'
                  ? '#E2DDD2'
                  : '#262A34';

                // Smart edge clamping so tooltip never clips left or right
                const tooltipAlignClass =
                  barIdx <= 1
                    ? 'left-0 translate-x-0'
                    : barIdx >= chartMembers.length - 2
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
                    aria-label={`${member.name}: ${member.todaySteps.toLocaleString()} / ${target.toLocaleString()} bước (${breakdown.percent}%)`}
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
                        className={`absolute bottom-[calc(100%+8px)] ${tooltipAlignClass} z-30 w-52 pointer-events-none rounded-xl bg-surface-card border border-line-strong shadow-xl px-3 py-2.5 text-left`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-ink truncate">
                            {member.name}
                          </span>
                          <span className="text-[11px] font-mono font-bold text-brand-amber shrink-0">
                            #{memberRank}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] font-mono tabular-nums text-ink-body">
                          {member.todaySteps.toLocaleString()} / {target.toLocaleString()} bước
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px] font-mono tabular-nums">
                          <span
                            className={
                              isFrozen
                                ? 'text-brand-cyan font-semibold'
                                : breakdown.passed
                                ? 'text-brand-green font-semibold'
                                : 'text-ink-muted'
                            }
                          >
                            {isFrozen ? '❄️ Đóng băng' : `${breakdown.percent}% mục tiêu`}
                          </span>
                          <span className="font-bold text-brand-cyan">
                            {breakdown.totalTodayPts >= 0 ? '+' : ''}
                            {breakdown.totalTodayPts} PTS
                          </span>
                        </div>
                      </div>
                    )}

                    <span
                      className={`text-[10px] font-mono tabular-nums mb-1 leading-none ${
                        isFrozen
                          ? 'text-brand-cyan font-bold'
                          : isMe || isTooltipOpen
                          ? 'text-brand-amber font-bold'
                          : 'text-ink-muted'
                      }`}
                    >
                      {isFrozen ? '❄️' : `${breakdown.percent}%`}
                    </span>
                    <div
                      style={{
                        height: `${barH}%`,
                        backgroundColor: barColor,
                      }}
                      className={`w-full max-w-[30px] rounded-t-md transition-all duration-300 ${
                        isTooltipOpen
                          ? 'ring-2 ring-brand-cyan opacity-100 scale-[1.03]'
                          : isMe
                          ? 'ring-2 ring-ink-gold shadow-[0_0_12px_rgba(249,208,14,0.3)]'
                          : isFrozen
                          ? 'opacity-55'
                          : 'opacity-90'
                      }`}
                    />
                  </div>
                );
              })}
            </div>

            <div className="mt-2 flex items-start gap-2">
              {chartMembers.map(({ member }) => {
                const isMe = member.id === activeMember.id;
                const isSelected = activeTooltipId === member.id;
                return (
                  <div
                    key={`${member.id}-label`}
                    className="flex-1 min-w-[40px] flex flex-col items-center"
                  >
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
          Chạm hoặc rê chuột vào từng cột để xem chi tiết số bước, hạng &amp; điểm PTS hôm nay.
        </p>
      </section>

      {/* 3-Season Roadmap Switcher + Interactive Season Module */}
      <section className="bg-surface-card border border-line rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-line">
          <div>
            <h2 className="text-base font-semibold text-ink">{t.feed.seasonRoadmap}</h2>
            <p className="text-xs text-ink-muted mt-0.5">
              {t.feed.seasons[activeSeason].subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onShare({
                title: `The Walking Wacom — ${t.slogan}`,
                highlight: `${t.feed.seasons[activeSeason].dateTag} · ${t.feed.seasons[activeSeason].title}`,
                summary: `${t.feed.seasons[activeSeason].desc} · "${t.slogan}"`,
                member: activeMember,
                theme,
                fileName: `TheWalkingWacom_Season_${activeSeason}.png`,
              })
            }
            className="min-h-[40px] px-3 rounded-xl bg-surface-sub hover:bg-surface-hover border border-line text-xs font-medium text-ink-gold flex items-center gap-1.5 cursor-pointer self-start sm:self-auto whitespace-nowrap transition-colors"
          >
            <Share2 className="w-3.5 h-3.5 text-ink-gold" />
            <span>{t.feed.shareSlogan}</span>
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {SEASON_ROADMAP.map((season) => {
            const sCopy = t.feed.seasons[season.id];
            const active = activeSeason === season.id;
            const accent = season.accent;
            return (
              <button
                key={season.id}
                type="button"
                onClick={() => onSelectSeason(season.id)}
                style={active ? { borderColor: accent } : undefined}
                className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                  active
                    ? 'bg-surface-sub shadow-sm'
                    : 'bg-surface-sub/55 border-line hover:border-line-strong'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
                  <span style={active ? { color: accent } : undefined} className={`font-semibold ${active ? '' : 'text-ink-muted'}`}>
                    {sCopy.dateTag}
                  </span>
                  <span className="text-ink-faint">{season.shortCode}</span>
                </div>
                <div className="mt-1 text-sm font-semibold text-ink truncate">
                  {sCopy.title}
                </div>
                <div className="mt-0.5 text-xs text-ink-muted line-clamp-1">{sCopy.subtitle}</div>
              </button>
            );
          })}
        </div>

        <div className="mt-5 pt-4 border-t border-line">
          {activeSeason === 'season0' && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <div className="font-handwritten text-2xl text-ink-gold">“{t.slogan}”</div>
                <p className="text-sm text-ink-body leading-relaxed">
                  {t.feed.seasons.season0.desc}
                </p>
              </div>
              <div className="text-left sm:text-right font-mono tabular-nums shrink-0">
                <div className="text-xs text-ink-muted">{t.progress.isoWeekLabel}</div>
                <div className="text-xl font-bold text-brand-cyan">
                  {isoWeekLabel} · {members.length} Walkers
                </div>
              </div>
            </div>
          )}

          {activeSeason === 'season1' && (
            <div className="space-y-4">
              <div className="text-sm font-semibold text-ink">{t.feed.squadBattleTitle}</div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {squadStandings.map((sq, rankIdx) => (
                  <div
                    key={sq.id}
                    className="p-4 rounded-xl bg-surface-sub border border-line space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span style={{ color: sq.color }} className="text-sm font-bold">
                        #{rankIdx + 1} · {sq.label}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-ink-muted">
                        {sq.passCount}/{sq.count} PASS
                      </span>
                    </div>
                    <div className="text-2xl font-bold font-mono tabular-nums text-ink">
                      {sq.totalPts.toLocaleString()}{' '}
                      <span className="text-xs text-ink-muted">PTS</span>
                    </div>
                    <div className="h-2 w-full bg-surface-card rounded-full overflow-hidden border border-line">
                      <div
                        style={{
                          width: `${Math.min(100, sq.avgPct)}%`,
                          backgroundColor: sq.color,
                        }}
                        className="h-full rounded-full"
                      />
                    </div>
                    <div className="text-xs text-ink-muted font-mono tabular-nums">
                      Avg today: {sq.avgPct}%
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeSeason === 'season2' && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-ink">
                  {t.feed.buddyPairsTitle}
                </span>
                <span className="text-xs text-ink-muted font-mono tabular-nums">
                  {buddyPairs.length} Pairs · Shield waives -5 PTS
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {buddyPairs.map((pair) => {
                  const mA = memberMap.get(pair.memberAId);
                  const mB = memberMap.get(pair.memberBId);
                  if (!mA || !mB) return null;
                  const aPassed = isMemberPassedToday(mA, weather);
                  const bPassed = isMemberPassedToday(mB, weather);
                  const targetToProtect = !bPassed ? mB : !aPassed ? mA : null;

                  return (
                    <div
                      key={pair.id}
                      className="p-3.5 rounded-xl bg-surface-sub border border-line flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div style={{ color: pair.accent }} className="text-xs font-semibold">
                          {pair.name}
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-sm text-ink truncate">
                          <span className={aPassed ? 'text-brand-green' : 'text-ink-body'}>
                            {mA.name}
                          </span>
                          <span className="text-ink-faint">&amp;</span>
                          <span className={bPassed ? 'text-brand-green' : 'text-brand-magenta'}>
                            {mB.name}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs text-ink-muted font-mono tabular-nums">
                          {mA.shieldsRemaining + mB.shieldsRemaining} {t.feed.shieldsLeft}
                        </div>
                      </div>

                      {targetToProtect ? (
                        targetToProtect.shieldActiveToday ? (
                          <span className="text-xs font-medium text-brand-green flex items-center gap-1 shrink-0">
                            <ShieldCheck className="w-4 h-4" />
                            <span>{t.feed.shieldActiveLabel}</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onDeployShield(pair.id, targetToProtect.id)}
                            className="min-h-[40px] px-3 rounded-lg bg-brand-green/15 hover:bg-brand-green/25 border border-brand-green/40 text-xs font-semibold text-brand-green flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                          >
                            <Shield className="w-3.5 h-3.5" />
                            <span>{t.feed.deployShieldBtn}</span>
                          </button>
                        )
                      ) : (
                        <span className="text-xs font-mono text-brand-green shrink-0">2/2 PASS</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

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
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-ink">{t.feed.leaderboardTitle}</h2>
              <span className="text-xs font-mono tabular-nums text-ink-muted">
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

          <div className="divide-y divide-line">
            {sortedLeaderboard.map(({ member, breakdown, totalPts, isFrozen }, idx) => {
              const tierCfg = TIER_CONFIGS[member.currentTier];
              const isMe = member.id === activeMember.id;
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
                    <MemberAvatar member={member} size={36} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-semibold text-ink truncate">
                          {member.name}
                        </span>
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
        </section>

        {/* Live Activity Stream (limit 25 from Firestore) */}
        <section className="lg:col-span-5 bg-surface-card border border-line rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between pb-4 border-b border-line">
            <h2 className="text-base font-semibold text-ink">{t.feed.liveActivityTitle}</h2>
            <span className="text-xs font-mono tabular-nums text-brand-cyan">Live</span>
          </div>

          <div className="divide-y divide-line">
            {activities.slice(0, 15).map((act) => {
              const actor = memberMap.get(act.memberId);
              if (!actor) return null;
              const targetMember = act.targetMemberId
                ? memberMap.get(act.targetMemberId)
                : undefined;
              const badgeTitle = act.badgeId ? t.badges[act.badgeId]?.name || act.badgeId : '';

              let sentence = '';
              if (act.type === 'step_submit') {
                sentence = `${t.feed.stepSubmittedText} ${(act.steps || 0).toLocaleString()} ${t.weather.stepsUnit} (${act.percent || 0}%)`;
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
                      <MemberAvatar member={actor} size={34} />
                      <div className="min-w-0 text-sm">
                        <span className="font-semibold text-ink">{actor.name}</span>{' '}
                        <span className="text-ink-body">
                          {act.type === 'freeze_active' ? sentence.replace(actor.name, '').trim() : sentence}
                        </span>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted font-mono tabular-nums">
                          <span>{formatRelativeTime(act.timestamp)}</span>
                          {act.pts !== undefined && act.pts > 0 && (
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
                  </div>

                  {act.imageUrl && (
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
};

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
        <MemberAvatar member={member} size={30} />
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
