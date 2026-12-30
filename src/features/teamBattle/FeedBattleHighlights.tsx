import React, { useMemo, useState } from 'react';
import {
  Award,
  Crown,
  Flame,
  Lock,
  Share2,
  Sparkles,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import { TeamAvatar } from '../../components/TeamAvatar';
import { UserAvatar } from '../../components/UserAvatar';
import { FirestoreDailyLogDoc } from '../../lib/firestoreSync';
import { ActivityEvent, Member, SharePayload, ThemeMode } from '../../types/wacom';
import {
  computeBattleStandings,
  findMemberBattleTeam,
  formatCompactBattleSteps,
  getStageDateBounds,
  isFogUnlockedForDate,
  resolveActiveBattleStage,
} from './rules';
import { BottomUpLineupDoc, TeamBattleLifecycle, TeamBattleStateConfig } from './types';

interface FeedBattleHighlightsProps {
  lifecycle: TeamBattleLifecycle;
  config: TeamBattleStateConfig;
  members: Member[];
  activeMember: Member;
  battleLogs: FirestoreDailyLogDoc[];
  bottomUpLineups?: Record<string, BottomUpLineupDoc>;
  activities: ActivityEvent[];
  todayDateKey: string;
  currentHour: number;
  canSeeThroughFog: boolean;
  theme: ThemeMode;
  onShare: (payload: SharePayload) => void;
  onOpenBattleTab?: () => void;
}

const formatDM = (dateKey: string) => {
  const parts = dateKey.split('-');
  return parts.length === 3 ? `${parts[2]}/${parts[1]}` : dateKey;
};

export const FeedBattleHighlights: React.FC<FeedBattleHighlightsProps> = React.memo(({
  lifecycle,
  config,
  members,
  activeMember,
  battleLogs,
  bottomUpLineups = {},
  activities,
  todayDateKey,
  currentHour,
  canSeeThroughFog,
  theme,
  onShare,
  onOpenBattleTab,
}) => {
  const activeStage = useMemo(
    () => resolveActiveBattleStage(config, todayDateKey),
    [config, todayDateKey]
  );
  const stageBounds = useMemo(
    () => getStageDateBounds(config, activeStage),
    [config, activeStage]
  );

  const [adminSelectedTeamId, setAdminSelectedTeamId] = useState<string>('');
  const memberById = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  const { dayStandings, dailyMvps, seasonSummary } = useMemo(() => {
    if (lifecycle !== 'live') {
      return {
        dayStandings: [],
        dailyMvps: [],
        seasonSummary: null,
      };
    }
    return computeBattleStandings({
      config,
      stage: activeStage,
      members,
      logs: battleLogs,
      selectedDateKey: todayDateKey,
      todayDateKey,
      currentHour,
      persistedBottomUpLineups: bottomUpLineups,
    });
  }, [lifecycle, config, activeStage, members, battleLogs, todayDateKey, currentHour, bottomUpLineups]);

  const viewerTeam = useMemo(
    () => findMemberBattleTeam(config, activeStage, members, activeMember.id),
    [config, activeStage, members, activeMember.id]
  );

  const dailyTopTeam = useMemo(
    () => dayStandings.find((t) => t.rank === 1 && t.dayEffectiveSteps > 0) || null,
    [dayStandings]
  );

  const isFogToday = useMemo(
    () => !isFogUnlockedForDate(config, activeStage, todayDateKey),
    [config, activeStage, todayDateKey]
  );

  // Determine which team's 23:59 internal chart to display
  const internalTeamStanding = useMemo(() => {
    if (dayStandings.length === 0) return null;
    if (canSeeThroughFog) {
      if (adminSelectedTeamId) {
        return dayStandings.find((t) => t.teamId === adminSelectedTeamId) || dayStandings[0];
      }
      return dayStandings[0];
    }
    if (viewerTeam) {
      return dayStandings.find((t) => t.teamId === viewerTeam.id) || null;
    }
    return null;
  }, [dayStandings, canSeeThroughFog, adminSelectedTeamId, viewerTeam]);

  // Show 06:00 AM Next-Day Finale card once stage is finished & >= 06:00 AM next day (or if Admin published finale)
  const hasPublishedFinaleActivity = useMemo(
    () => activities.some((a) => a.id.startsWith(`tb_finale_${activeStage}`)),
    [activities, activeStage]
  );

  const shouldShowFinaleSummary =
    lifecycle === 'live' &&
    Boolean(seasonSummary) &&
    (hasPublishedFinaleActivity ||
      todayDateKey > stageBounds.finaleDate ||
      (todayDateKey === stageBounds.finaleDate && currentHour >= 6));

  if (lifecycle === 'web_1_00') {
    return null;
  }

  // PHASE 1: COMING SOON PR Giải Thưởng & Danh Hiệu Teaser Card
  if (lifecycle === 'coming_soon') {
    return (
      <section className="relative overflow-hidden bg-surface-card border border-brand-amber/40 rounded-2xl p-5 sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -right-12 w-56 h-56 rounded-full bg-brand-amber/10 blur-3xl"
        />
        <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-line">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-brand-amber">
              <Sparkles className="w-3.5 h-3.5" />
              <span>COMING SOON · GIẢI THƯỞNG &amp; DANH HIỆU TEAM BATTLE</span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-ink">
              ⚔️ 4 Hạng Mục Vinh Danh Chính Thức — Khai Mạc 00:00 Ngày 17/12/2026
            </h2>
          </div>
          {onOpenBattleTab && (
            <button
              type="button"
              onClick={onOpenBattleTab}
              className="min-h-[44px] px-4 rounded-xl bg-brand-amber text-[#14161A] font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 hover:brightness-105 transition-all cursor-pointer shrink-0"
            >
              <Swords className="w-4 h-4" />
              <span>Xem Đội Hình 4 Team</span>
            </button>
          )}
        </div>

        <div className="relative mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-4 rounded-xl bg-surface-sub border border-brand-cyan/30 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-brand-cyan uppercase tracking-wide">
              <Flame className="w-4 h-4 shrink-0" />
              <span>Vinh Danh Mỗi Ngày</span>
            </div>
            <div className="text-sm font-semibold text-ink">
              🔥 Top 2 MVP Ngày &amp; 🏆 Top 1 Team
            </div>
            <p className="text-xs text-ink-muted leading-relaxed">
              Vinh danh 2 cá nhân có bước quy đổi cao nhất toàn giải và 🏆 Top 1 Thành Tích Team dẫn đầu điểm ngày (Main 20đ + Bottom-Up +6đ).
            </p>
          </div>

          <div className="p-4 rounded-xl bg-surface-sub border border-brand-amber/35 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-brand-amber uppercase tracking-wide">
              <Trophy className="w-4 h-4 shrink-0" />
              <span>🏆 Wacom chân dẻo</span>
            </div>
            <div className="text-sm font-semibold text-ink">
              Giải Vô Địch Đồng Đội
            </div>
            <p className="text-xs text-ink-muted leading-relaxed">
              Đội có tổng điểm xếp hạng (Chính + Bottom-Up) cao nhất cả mùa (bằng điểm xét tổng bước quy đổi).
            </p>
          </div>

          <div className="p-4 rounded-xl bg-surface-sub border border-brand-green/35 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-brand-green uppercase tracking-wide">
              <Crown className="w-4 h-4 shrink-0" />
              <span>👟 Chiếc Giày Vàng Wacom</span>
            </div>
            <div className="text-sm font-semibold text-ink">
              Giải Đặc Biệt — Top #1 Đội Vô Địch
            </div>
            <p className="text-xs text-ink-muted leading-relaxed">
              Người bước nhiều nhất thuộc Đội Vô Địch (Wacom chân dẻo), tính theo bước quy đổi trần 15.000/ngày (Tie-Breaker: Tổng bước thô không trần).
            </p>
          </div>

          <div className="p-4 rounded-xl bg-surface-sub border border-brand-magenta/35 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-brand-magenta uppercase tracking-wide">
              <Award className="w-4 h-4 shrink-0" />
              <span>🦴 Sống Lưng &amp; 🌸 Nữ Runner</span>
            </div>
            <div className="text-sm font-semibold text-ink">
              Giải 1–2–3 &amp; Giải 4 Nữ Xuất Sắc
            </div>
            <p className="text-xs text-ink-muted leading-relaxed">
              Top 3 cá nhân xuất sắc nhất toàn giải (trừ người đạt Chiếc Giày Vàng) nhận Sống Lưng Vàng–Bạc–Đồng; nữ VĐV cao điểm nhất ngoài 4 giải trên nhận Giải 4.
            </p>
          </div>
        </div>
      </section>
    );
  }

  // PHASE 2: LIVE EVENT — Top 2 Daily MVP + 23:59 Nightly Internal Team Chart + 06:00 AM Finale Card
  const handleShareInternalNightly = async () => {
    if (!internalTeamStanding) return;
    const { buildInternalTeamNightlyCanvas } = await import('./TeamBattleChartShare');
    const canvas = await buildInternalTeamNightlyCanvas({
      team: internalTeamStanding,
      dateLabel: formatDM(todayDateKey),
      theme,
    });
    onShare({
      title: `Chốt Sổ 23:59 · ${internalTeamStanding.teamName}`,
      highlight: `${internalTeamStanding.dayEffectiveSteps.toLocaleString('en-US')} bước quy đổi (${formatDM(
        todayDateKey
      )})`,
      summary: `Báo cáo nội bộ ${internalTeamStanding.teamName} · The Walking Wacom Team Battle`,
      canvas,
      member: activeMember,
      theme,
      fileName: `Wacom_TeamBattle_2359_${internalTeamStanding.teamId}_${todayDateKey}.png`,
    });
  };

  const handleShareSeasonFinale = async () => {
    if (!seasonSummary) return;
    const { buildSeasonFinaleCanvas } = await import('./TeamBattleChartShare');
    const canvas = await buildSeasonFinaleCanvas({
      summary: seasonSummary,
      theme,
    });
    const champ = seasonSummary.standings[0];
    onShare({
      title: `Tổng Kết Chung Cuộc · ${seasonSummary.stageLabel}`,
      highlight: champ
        ? `🏆 Wacom chân dẻo: ${champ.teamName} (${champ.cumulativeRankPoints}đ · ${champ.cumulativeEffectiveSteps.toLocaleString(
            'en-US'
          )} bước)`
        : 'Tổng kết mùa giải The Walking Wacom Team Battle',
      summary: `${
        seasonSummary.goldenBoot
          ? `👟 Chiếc giày vàng Wacom: ${seasonSummary.goldenBoot.name} · `
          : ''
      }The Walking Wacom Team Battle`,
      canvas,
      member: activeMember,
      theme,
      fileName: `Wacom_TeamBattle_Finale_${seasonSummary.stage}_${seasonSummary.endDate}.png`,
    });
  };

  return (
    <div className="space-y-5">
      {/* 1. 06:00 AM Next-Day Finale Broadcast (when stage finishes or Admin publishes) */}
      {shouldShowFinaleSummary && seasonSummary && (
        <section className="bg-surface-card border-2 border-brand-amber/60 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-line">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-brand-amber">
                <Trophy className="w-4 h-4" />
                <span>BẢN TIN TỔNG KẾT CHUNG CUỘC (06:00 AM)</span>
              </div>
              <h2 className="mt-1 text-lg sm:text-xl font-bold text-ink">
                🏆 Kết Quả Chính Thức — {seasonSummary.stageLabel}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                handleShareSeasonFinale().catch(() => {});
              }}
              className="min-h-[44px] px-4 rounded-xl bg-brand-amber text-[#14161A] font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 hover:brightness-105 cursor-pointer shrink-0"
            >
              <Share2 className="w-4 h-4" />
              <span>Share Poster Chung Cuộc (.PNG)</span>
            </button>
          </div>

          {/* Final Team Standings */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {seasonSummary.standings.map((team, idx) => {
              const medal = idx === 0 ? '🏆' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : '4️⃣';
              const isChampion = team.rank === 1 && team.cumulativeEffectiveSteps > 0;
              return (
                <div
                  key={team.teamId}
                  style={{ borderColor: isChampion ? team.teamColor : undefined }}
                  className={`p-4 rounded-xl border ${
                    isChampion ? 'bg-brand-amber/10' : 'bg-surface-sub border-line'
                  } space-y-1.5`}
                >
                  {isChampion && (
                    <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-brand-amber">
                      🏆 Wacom chân dẻo · Vô Địch
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <TeamAvatar
                        teamId={team.teamId}
                        teamName={team.teamName}
                        size="sm"
                        showRing={isChampion}
                      />
                      <span style={{ color: team.teamColor }} className="text-sm font-bold truncate">
                        {team.rank > 0 ? `${medal} #${team.rank}` : '—'} {team.teamName}
                      </span>
                    </div>
                    <span className="text-xs font-mono font-bold text-ink-gold shrink-0">
                      {team.cumulativeRankPoints}đ
                    </span>
                  </div>
                  <div className="text-lg font-bold font-mono tabular-nums text-ink">
                    {team.cumulativeEffectiveSteps.toLocaleString('en-US')}
                    <span className="text-[11px] font-normal text-ink-muted ml-1">bước QĐ</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Chiếc giày vàng Wacom + Sống lưng Vàng – Bạc – Đồng Wacom */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {seasonSummary.goldenBoot && (
              <div className="p-4 rounded-xl bg-brand-amber/12 border border-brand-amber/45 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatar
                    user={
                      memberById.get(seasonSummary.goldenBoot.memberId) ?? {
                        id: seasonSummary.goldenBoot.memberId,
                        name: seasonSummary.goldenBoot.name,
                        teamColor: seasonSummary.goldenBoot.teamColor,
                      }
                    }
                    size="md"
                    showRing
                    ringColor="#F9D00E"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold uppercase tracking-wide text-brand-amber">
                      👟 Chiếc giày vàng Wacom (Golden Boot)
                    </div>
                    <div className="mt-0.5 text-base font-bold text-ink truncate">
                      {seasonSummary.goldenBoot.name}
                    </div>
                    <div className="text-xs text-ink-muted truncate">
                      Wacom chân dẻo · {seasonSummary.goldenBoot.teamName}
                    </div>
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="text-lg font-bold text-ink-gold">
                    {seasonSummary.goldenBoot.totalEffectiveSteps.toLocaleString('en-US')}
                  </div>
                  <div className="text-[11px] text-ink-muted">bước quy đổi</div>
                </div>
              </div>
            )}

            <div className="p-4 rounded-xl bg-surface-sub border border-line space-y-2">
              <div>
                <div className="text-xs font-bold uppercase tracking-wide text-brand-magenta">
                  🦴 Sống lưng Vàng – Bạc – Đồng Wacom
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5">
                  {seasonSummary.stage === 'demo'
                    ? 'GĐ Demo (4 đội): Top 1 mỗi đội Hạng 2, 3, 4 xếp hạng cá nhân'
                    : 'Top 3 cá nhân xuất sắc nhất toàn giải (trừ người đạt Chiếc Giày Vàng)'}
                </div>
              </div>
              <div className="space-y-1.5">
                {seasonSummary.backboneAwards.map((award) => (
                  <div
                    key={award.awardKey}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <UserAvatar
                        user={
                          memberById.get(award.memberId) ?? {
                            id: award.memberId,
                            name: award.name,
                            teamColor: award.teamColor,
                          }
                        }
                        size="xs"
                        ringColor={award.teamColor}
                      />
                      <span className="text-ink font-semibold truncate">
                        {award.emoji} {award.title}:{' '}
                        <strong style={{ color: award.teamColor }}>{award.name}</strong>{' '}
                        <span className="text-ink-muted">({award.teamName})</span>
                      </span>
                    </div>
                    <span className="font-mono font-bold tabular-nums text-ink shrink-0">
                      {award.totalEffectiveSteps.toLocaleString('en-US')}
                    </span>
                  </div>
                ))}

                {seasonSummary.femaleBestRunner && (
                  <div className="pt-1.5 mt-1.5 border-t border-line flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <UserAvatar
                        user={
                          memberById.get(seasonSummary.femaleBestRunner.memberId) ?? {
                            id: seasonSummary.femaleBestRunner.memberId,
                            name: seasonSummary.femaleBestRunner.name,
                            teamColor: seasonSummary.femaleBestRunner.teamColor,
                          }
                        }
                        size="xs"
                        showRing
                        ringColor="#E10E75"
                      />
                      <span className="text-ink font-semibold truncate">
                        🌸 Giải 4 · Nữ Runner Xuất Sắc:{' '}
                        <strong className="text-brand-magenta">
                          {seasonSummary.femaleBestRunner.name}
                        </strong>{' '}
                        <span className="text-ink-muted">
                          ({seasonSummary.femaleBestRunner.teamName})
                        </span>
                      </span>
                    </div>
                    <span className="font-mono font-bold tabular-nums text-brand-magenta shrink-0">
                      {seasonSummary.femaleBestRunner.totalEffectiveSteps.toLocaleString('en-US')}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 2. Top 2 Daily MVP (Public across ALL teams) + 23:59 Internal Team Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Public Top 2 Daily MVP */}
        <section className="lg:col-span-5 bg-surface-card border border-brand-amber/35 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-line">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-brand-amber">
                  <Flame className="w-3.5 h-3.5" />
                  <span>VINH DANH MỖI NGÀY · CÔNG KHAI</span>
                </div>
                <h2 className="mt-0.5 text-base font-bold text-ink">
                  🔥 Top 2 MVP Ngày &amp; 🏆 Top 1 Team ({formatDM(todayDateKey)})
                </h2>
              </div>
              {onOpenBattleTab && (
                <button
                  type="button"
                  onClick={onOpenBattleTab}
                  className="min-h-[38px] px-3 rounded-xl bg-surface-sub hover:bg-surface-hover border border-line text-xs font-semibold text-brand-cyan cursor-pointer shrink-0"
                >
                  ⚔️ Đấu Trường
                </button>
              )}
            </div>

            {/* 🏆 Top 1 Thành Tích Team (Main 20/15/10 + Bottom-Up +6/+4/+2) */}
            {dailyTopTeam && (
              <div className="p-3 rounded-xl bg-brand-cyan/10 border border-brand-cyan/35 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <TeamAvatar
                    teamId={dailyTopTeam.teamId}
                    teamName={dailyTopTeam.teamName}
                    size="md"
                    showRing
                  />
                  <div className="min-w-0">
                    <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-brand-cyan">
                      🏆 Top 1 Thành Tích Team Hôm Nay
                    </div>
                    <div
                      style={{ color: dailyTopTeam.teamColor }}
                      className="text-sm font-bold truncate"
                    >
                      {dailyTopTeam.teamName}
                    </div>
                    {dailyTopTeam.teamSlogan && (
                      <div className="text-[10px] text-ink-muted italic truncate">
                        “{dailyTopTeam.teamSlogan}”
                      </div>
                    )}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="text-sm font-bold text-ink-gold">
                    {dailyTopTeam.dayRankPoints}đ
                    {activeStage === 'main' && dailyTopTeam.dayBottomUpPoints > 0 && (
                      <span className="text-[10px] text-brand-green ml-1">
                        ({dailyTopTeam.dayMainPoints}+{dailyTopTeam.dayBottomUpPoints})
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-ink-muted">
                    {isFogToday && !canSeeThroughFog && dailyTopTeam.teamId !== viewerTeam?.id
                      ? '🔒 Ẩn bước QĐ'
                      : `${dailyTopTeam.dayEffectiveSteps.toLocaleString('en-US')} bước QĐ`}
                  </div>
                </div>
              </div>
            )}

            {dailyMvps.length === 0 ? (
              <div className="p-4 rounded-xl bg-surface-sub border border-line text-xs text-ink-muted text-center">
                Chưa có ai nộp ảnh bước chân hôm nay. Hãy là người mở hàng 🔥 Top 2 MVP Ngày!
              </div>
            ) : (
              <div className="space-y-2.5">
                {dailyMvps.map((mvp) => (
                  <div
                    key={mvp.memberId}
                    className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                      mvp.rank === 1
                        ? 'bg-brand-amber/12 border-brand-amber/45'
                        : 'bg-surface-sub border-line'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xl shrink-0" aria-hidden="true">
                        {mvp.rank === 1 ? '🥇' : '🥈'}
                      </span>
                      <UserAvatar
                        user={
                          memberById.get(mvp.memberId) ?? {
                            id: mvp.memberId,
                            name: mvp.name,
                            avatarUrl: mvp.avatarUrl,
                            teamColor: mvp.teamColor,
                          }
                        }
                        size="md"
                        showRing
                        ringColor={mvp.rank === 1 ? '#F9D00E' : mvp.teamColor}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-ink truncate">
                          Top {mvp.rank} MVP · {mvp.name}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-mono text-ink-muted flex-wrap">
                          <span className="inline-flex items-center gap-1">
                            <TeamAvatar
                              teamId={mvp.teamId}
                              teamName={mvp.teamName}
                              size={14}
                            />
                            <span style={{ color: mvp.teamColor }} className="font-semibold">
                              {mvp.teamName}
                            </span>
                          </span>
                          <span>·</span>
                          <span>Gốc {mvp.rawSteps.toLocaleString('en-US')}</span>
                          {mvp.multiplier > 1 && (
                            <span className="text-brand-amber font-bold">×{mvp.multiplier}</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="text-base font-bold text-ink-gold">
                        {mvp.effectiveSteps.toLocaleString('en-US')}
                      </div>
                      <div className="text-[10px] text-ink-muted">bước QĐ</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <p className="text-[11px] text-ink-muted">
            🔥 Top 2 MVP Ngày &amp; 🏆 Top 1 Thành Tích Team ({activeStage === 'main' ? 'Chính 20đ + Bottom-Up +6đ' : '4đ'}) luôn hiển thị công khai hàng ngày (giữ kín bước quy đổi đội đối thủ trong ngày Sương mù).
          </p>
        </section>

        {/* 23:59 Nightly Internal Team Chart (Strictly scoped to viewer's own team) */}
        <section className="lg:col-span-7 bg-surface-card border border-line rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-line">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-brand-cyan">
                <Users className="w-3.5 h-3.5" />
                <span>TỔNG KẾT NỘI BỘ 23:59 · CHỈ ĐỘI BẠN THẤY</span>
              </div>
              <h2 className="mt-0.5 text-base font-bold text-ink flex items-center gap-2 flex-wrap">
                {internalTeamStanding && (
                  <TeamAvatar
                    teamId={internalTeamStanding.teamId}
                    teamName={internalTeamStanding.teamName}
                    size="sm"
                  />
                )}
                <span>
                  📊 Biểu Đồ Nội Bộ{' '}
                  {internalTeamStanding ? internalTeamStanding.teamName : 'Đội Của Bạn'}
                </span>
              </h2>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {canSeeThroughFog && dayStandings.length > 1 && (
                <select
                  value={internalTeamStanding?.teamId || ''}
                  onChange={(e) => setAdminSelectedTeamId(e.target.value)}
                  className="min-h-[40px] px-2.5 rounded-xl bg-surface-sub border border-line text-xs font-semibold text-ink cursor-pointer"
                  aria-label="Admin chọn đội xem biểu đồ 23:59"
                >
                  {dayStandings.map((t) => (
                    <option key={t.teamId} value={t.teamId}>
                      🛡️ {t.teamName}
                    </option>
                  ))}
                </select>
              )}

              {internalTeamStanding && (
                <button
                  type="button"
                  onClick={() => {
                    handleShareInternalNightly().catch(() => {});
                  }}
                  className="min-h-[40px] px-3.5 rounded-xl bg-surface-sub hover:bg-surface-hover border border-line text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5 text-brand-cyan" />
                  <span>Share 23:59 (.PNG)</span>
                </button>
              )}
            </div>
          </div>

          {!internalTeamStanding ? (
            <div className="p-5 rounded-xl bg-surface-sub border border-line text-xs text-ink-muted flex items-center gap-2">
              <Lock className="w-4 h-4 text-brand-amber shrink-0" />
              <span>
                Tài khoản hiện tại chưa được xếp vào đội nào trong giai đoạn này. Hãy liên hệ Admin để cập nhật đội hình.
              </span>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                <span
                  style={{ color: internalTeamStanding.teamColor }}
                  className="font-bold inline-flex items-center gap-1.5"
                >
                  <TeamAvatar
                    teamId={internalTeamStanding.teamId}
                    teamName={internalTeamStanding.teamName}
                    size="xs"
                  />
                  <span>
                    {internalTeamStanding.teamName} · {internalTeamStanding.activeCount}/
                    {internalTeamStanding.memberCount} thành viên đã nộp hôm nay
                  </span>
                </span>
                <span className="font-bold text-ink-gold">
                  Tổng: {internalTeamStanding.dayEffectiveSteps.toLocaleString('en-US')} bước QĐ
                </span>
              </div>

              <div className="overflow-x-auto pb-1">
                <div className="min-w-[320px] h-40 flex items-end gap-2.5 pt-6 px-1">
                  {(() => {
                    const maxSteps = Math.max(
                      3000,
                      ...internalTeamStanding.membersDescending.map((m) => m.effectiveSteps)
                    );
                    return internalTeamStanding.membersDescending.map((m) => {
                      const pctH =
                        m.effectiveSteps > 0
                          ? Math.max(10, Math.round((m.effectiveSteps / maxSteps) * 100))
                          : 4;
                      const isMe = m.memberId === activeMember.id;
                      return (
                        <div
                          key={m.memberId}
                          title={`${m.name}: ${m.effectiveSteps.toLocaleString('en-US')} bước QĐ (${m.contributionPct}% · gốc ${m.rawSteps.toLocaleString('en-US')} ×${m.multiplier})`}
                          className="flex-1 min-w-[48px] h-full flex flex-col items-center justify-end"
                        >
                          <span className="text-[10px] font-mono font-bold tabular-nums text-ink mb-1">
                            {formatCompactBattleSteps(m.effectiveSteps)}
                          </span>
                          <div
                            style={{
                              height: `${pctH}%`,
                              backgroundColor: m.effectiveSteps > 0 ? m.segmentColor : '#374151',
                            }}
                            className={`w-full max-w-[44px] rounded-t-lg transition-all duration-300 ${
                              isMe ? 'ring-2 ring-brand-amber' : ''
                            }`}
                          />
                        </div>
                      );
                    });
                  })()}
                </div>
                <div className="mt-2 min-w-[320px] flex items-start gap-2.5 px-1">
                  {internalTeamStanding.membersDescending.map((m) => (
                    <div key={`${m.memberId}-n`} className="flex-1 min-w-[48px] text-center">
                      <UserAvatar
                        user={
                          memberById.get(m.memberId) ?? {
                            id: m.memberId,
                            name: m.name,
                            avatarUrl: m.avatarUrl,
                            segmentColor: m.segmentColor,
                          }
                        }
                        size="xs"
                        showRing={m.memberId === activeMember.id}
                        ringColor={m.segmentColor}
                        className="mx-auto mb-1"
                      />
                      <div className="text-[11px] font-semibold text-ink truncate">{m.name}</div>
                      <div className="text-[10px] font-mono text-ink-muted">
                        {m.contributionPct}%{m.multiplier > 1 ? ` · ×${m.multiplier}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
});
